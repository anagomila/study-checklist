#!/usr/bin/env python3
"""Serves both sites and keeps the progress on this computer.

Start it with "python3 server.py". It serves the repository's files, like
"python3 -m http.server", and adds one address for the interactive site:

    GET /api/progress   returns the saved progress
    PUT /api/progress   saves new progress

The progress is saved in view-only/progress-files/ under the same file name as
an export, study-checklist-YYYY-MM-DD.json, so the view-only site shows it too.
Only the newest file counts.

Every saved state has a "revision": a fingerprint of the file's content. A
device sends the revision it last received together with its changes. If the
saved revision is a different one by then, another device has saved in
between, and the save is refused so that it does not undo that device's work.

There is no password: anyone who can reach this server can change the progress.
"""

import argparse
import hashlib
import json
import os
import re
import threading
from datetime import date, timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

REPOSITORY_FOLDER = Path(__file__).resolve().parent
PROGRESS_FOLDER = REPOSITORY_FOLDER / "view-only" / "progress-files"
PROGRESS_URL = "/api/progress"
MAX_REQUEST_SIZE = 1_000_000  # bytes

DAY_PATTERN = r"\d{4}-\d{2}-\d{2}"
PROGRESS_FILE_PATTERN = rf"study-checklist-{DAY_PATTERN}\.json"

# Requests are handled at the same time, each in its own thread. The lock lets
# only one of them at a time check the revision and write the file.
save_lock = threading.Lock()


# ------------------------------ Progress files ------------------------------


def progress_file_name(day):
    return f"study-checklist-{day}.json"


def find_newest_file_name():
    if not PROGRESS_FOLDER.is_dir():
        return None

    progress_file_names = [
        file_name
        for file_name in os.listdir(PROGRESS_FOLDER)
        if re.fullmatch(PROGRESS_FILE_PATTERN, file_name)
    ]

    # The names only differ in the day, so the highest name is the newest day.
    return max(progress_file_names, default=None)


def delete_files_newer_than(kept_file_name):
    for file_name in os.listdir(PROGRESS_FOLDER):
        is_progress_file = re.fullmatch(PROGRESS_FILE_PATTERN, file_name)

        if is_progress_file and file_name > kept_file_name:
            (PROGRESS_FOLDER / file_name).unlink()


def revision_of(file_content):
    return hashlib.sha256(file_content).hexdigest()


def read_saved_progress():
    """Returns what the interactive site needs to know about the newest file."""
    file_name = find_newest_file_name()
    if file_name is None:
        return {"fileName": None, "revision": "", "progress": None}

    file_content = (PROGRESS_FOLDER / file_name).read_bytes()
    try:
        progress = json.loads(file_content)
    except ValueError:
        # The site shows a message when the file cannot be read.
        progress = None

    return {
        "fileName": file_name,
        "revision": revision_of(file_content),
        "progress": progress,
    }


def write_progress_file(file_name, progress):
    """Writes the file in the layout of an export and returns its revision."""
    file_text = json.dumps(progress, indent=2, ensure_ascii=False) + "\n"
    file_content = file_text.encode("utf-8")

    # The content goes to a temporary file that then takes the real name, so
    # the real file is never half written.
    PROGRESS_FOLDER.mkdir(parents=True, exist_ok=True)
    temporary_path = PROGRESS_FOLDER / "being-saved.tmp"
    temporary_path.write_bytes(file_content)
    temporary_path.replace(PROGRESS_FOLDER / file_name)

    return revision_of(file_content)


# ------------------------------- Save requests -------------------------------


def is_save_request(request):
    """Checks for { revision, day, progress } with a real day and progress.

    Only the outline of the progress is checked. The interactive site checks
    the rest when it reads the progress back.
    """
    if not isinstance(request, dict):
        return False

    day = request.get("day")
    progress = request.get("progress")

    is_day = isinstance(day, str) and re.fullmatch(DAY_PATTERN, day) is not None
    is_progress = (
        isinstance(progress, dict)
        and isinstance(progress.get("finished"), dict)
        and isinstance(progress.get("days"), dict)
    )

    return is_day and is_progress


def save_progress(request):
    """Returns the HTTP status and the answer for a save request."""
    with save_lock:
        saved = read_saved_progress()

        was_saved_by_another_device = request["revision"] != saved["revision"]
        if was_saved_by_another_device:
            return 409, saved

        # The file must become the newest one, even when this device's clock
        # is behind the clock of the device that saved last.
        file_name = progress_file_name(request["day"])
        if saved["fileName"] is not None:
            file_name = max(file_name, saved["fileName"])

        # A device whose clock is ahead must not date the file too far in the
        # future: the view-only site only looks for files up to tomorrow.
        tomorrow = date.today() + timedelta(days=1)
        file_name = min(file_name, progress_file_name(tomorrow.isoformat()))

        revision = write_progress_file(file_name, request["progress"])

        # Any file dated later is older progress, which this save replaces.
        delete_files_newer_than(file_name)

        return 200, {"fileName": file_name, "revision": revision}


# ------------------------------ Request handler ------------------------------


class StudyChecklistHandler(SimpleHTTPRequestHandler):
    """Serves the files of the current folder, and the progress."""

    def url_path(self):
        """The requested path, without "?..." and with "%20" and such decoded."""
        return unquote(urlsplit(self.path).path)

    def is_hidden_file(self):
        """Names that start with a dot, such as .git, are not for visitors."""
        names_in_path = self.url_path().split("/")

        return any(name.startswith(".") for name in names_in_path)

    def end_headers(self):
        """Adds a header to every answer, just before its headers are sent.

        Without it, a browser may keep using its saved copy of a file for hours
        after an update. A page with some old and some new files does not work.
        "no-cache" lets it save a copy, but it has to ask if there is a new one.
        """
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_json(self, status, answer):
        answer_content = json.dumps(answer).encode("utf-8")

        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(answer_content)))
        self.end_headers()
        self.wfile.write(answer_content)

    def read_json_request(self):
        """Returns the JSON that was sent, or None if it cannot be used."""
        try:
            request_size = int(self.headers.get("Content-Length", ""))
            if not 0 <= request_size <= MAX_REQUEST_SIZE:
                return None

            return json.loads(self.rfile.read(request_size))
        except ValueError:
            return None

    def do_GET(self):
        if self.url_path() == PROGRESS_URL:
            self.send_json(200, read_saved_progress())
        elif self.is_hidden_file():
            self.send_error(404)
        else:
            super().do_GET()

    def do_HEAD(self):
        if self.is_hidden_file():
            self.send_error(404)
        else:
            super().do_HEAD()

    def do_PUT(self):
        if self.url_path() != PROGRESS_URL:
            self.send_error(404)
            return

        request = self.read_json_request()
        if not is_save_request(request):
            self.send_json(400, {"error": "Expected { revision, day, progress }"})
            return

        status, answer = save_progress(request)
        self.send_json(status, answer)


# --------------------------------- Starting ---------------------------------


def print_welcome(address, port):
    is_open_to_the_network = address == "0.0.0.0"
    shown_address = "localhost" if is_open_to_the_network else address

    print("Study checklist server. Press Ctrl+C to stop it.")
    print()
    print(f"  http://{shown_address}:{port}/interactive/")
    print(f"  http://{shown_address}:{port}/view-only/")
    print()
    if is_open_to_the_network:
        print('On another device, replace "localhost" with the IP address')
        print("of this computer.")
    print(f"Progress is saved in {PROGRESS_FOLDER}")
    print("There is no password: anyone who can open it can change it.")
    print(flush=True)


def main():
    parser = argparse.ArgumentParser(
        description="Serves both sites and keeps the progress on this computer."
    )
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument(
        "--bind",
        default="0.0.0.0",
        help="the address to listen on; the default listens on all of them",
    )
    options = parser.parse_args()

    # The handler serves the files of the current folder.
    os.chdir(REPOSITORY_FOLDER)

    server = ThreadingHTTPServer((options.bind, options.port), StudyChecklistHandler)
    print_welcome(options.bind, options.port)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Stopped.")


if __name__ == "__main__":
    main()
