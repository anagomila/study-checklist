# Daily study checklist

**A page that shows the world what you are studying.** Share one link, and anyone can see the courses you are working through, your streaks and the days you studied. You check off each day in a small app of your own, and upload its progress file when you want the page to catch up.

![The view-only page on a computer, with two of seven courses finished, a nine-day streak, links to certificates and a calendar colored by course](docs/screenshots/view-only-desktop.png)

*The page you share, with sample progress. [See mine live](https://anagomila.github.io/study-checklist/view-only/).*

Put the link in your GitHub profile, your portfolio or a chat with friends. Visitors can:

- see **how far you are**: the courses finished, the one you are on and the ones still to come;
- look through **the days you studied**, in a calendar colored by course;
- open **what you made**, if you add links to your certificates, repositories or projects;
- read **the goal** behind it all, in your own words.

They can look, but not change anything.

## Two pages: one for you, one to share

| `interactive/`: you check off your days | `view-only/`: everyone else sees them |
| :---: | :---: |
| <img src="docs/screenshots/interactive-phone.png" width="300" alt="The interactive app on a phone, with a checkbox for today and a button to finish the current course"> | <img src="docs/screenshots/view-only-phone.png" width="300" alt="The view-only page on a phone, showing the same course as studied, with nothing to check off"> |

- **`interactive/`** is the app you use yourself. Your progress is saved in your browser, or on your own computer if you run the [server](#from-your-computer-with-one-progress-for-all-your-devices) that comes with it.
- **`view-only/`** is the page you share. It shows the progress in a file exported by the interactive app: see [Share your progress with the view-only site](#share-your-progress-with-the-view-only-site).

What they have in common, such as your list of courses and your settings, is in **`shared/`**. Both need that folder next to them.

Both are plain HTML, CSS and JavaScript, with no build step and nothing to install. The optional server is one Python file that needs nothing but Python.

To make your own, start with [GitHub Pages](#with-github-pages), which is free and gives you the link to share.

## How it works

- **Courses go in order.** Only the first course is open at the start. Finishing a course opens the next one.
- **Check off the days you studied.** Each open course has a checkbox for the selected day. The streaks and the calendar are built from these days.
- **Past days can be changed.** Choose a day in the calendar, or with the arrows next to the date, to check it off or to finish a course on it. Days after today can't be selected.
- **Finishing can be undone**, but only for the last course you finished, and only until you check off a day on the next one.

## Use it on your phone

The app has to be served by a web server: downloading `index.html` and tapping it doesn't work. The simplest way is GitHub Pages, which is free and can be set up from your phone's browser.

### With GitHub Pages

1. **Fork this repository** to your own GitHub account.
2. **Add your courses and your name.** Edit `shared/courses.json` and `shared/settings.json` in GitHub's web editor (see [Make it yours](#make-it-yours)). Until you do, the page shows the original author's.
3. **Turn on Pages.** In your fork, go to Settings → Pages, choose "Deploy from a branch", pick the `main` branch and the `/ (root)` folder, and save.
4. **Open the app.** After a minute or two it is at:

   ```
   https://<your-username>.github.io/<repository-name>/interactive/
   ```

5. **Add it to your home screen** (optional), with "Add to Home Screen" in your browser's share or menu options, so it opens like an app.

On a free GitHub account, Pages needs a public repository, so your course list and the name in `shared/settings.json` are visible to anyone.

Pages also publishes the `view-only` folder, which in a new fork still shows the original author's progress. Make it your own, or delete the folder: see [Share your progress with the view-only site](#share-your-progress-with-the-view-only-site).

### From your computer, on the same Wi-Fi

This works without GitHub, but only while your computer is on and both devices are on the same network.

1. On the computer, from the repository's main folder (not `interactive`), start a server:

   ```
   python3 -m http.server 8000
   ```

   On Windows the command may be `python` or `py` instead of `python3`.

2. Find the computer's local IP address (for example `192.168.1.20`):

   - **Windows:** run `ipconfig` and look for "IPv4 Address".
   - **macOS:** System Settings → Wi-Fi → Details, next to your network.
   - **Linux:** run `hostname -I`.

3. On the phone, open `http://192.168.1.20:8000/interactive/`, with your own address.

If the page doesn't load:

- **Check the folder.** A page with no colors or progress means the server was started inside `interactive`. Start it from the main folder, which also contains `shared`.
- **Type `http://` in full.** Phone browsers often try `https://` first, which this server doesn't support. Lines of garbled characters printed by the server mean that is what happened.
- **Clear old files.** If only the title shows after an update, the browser is mixing old and new files. Clear its cached files, but not its site data: that is where your progress is.
- **Check the computer's firewall.** It has to allow incoming connections on port 8000.
- **Check your VPN.** A VPN on the computer may block local connections unless local network sharing is enabled in its settings.

### From your computer, with one progress for all your devices

Served as above, each browser keeps its own copy of your progress. With `server.py`, the progress is kept on the computer instead: your phone, your computer and the view-only page all show the same thing, with no exporting.

1. If you forked this repository, delete the files in `view-only/progress-files/` first. They are someone else's progress, and the server opens the newest one.
2. On the computer, from the repository's main folder (not `interactive`), start the server:

   ```
   python3 server.py
   ```

3. On the computer, the app is at `http://localhost:8000/interactive/`. On the phone, replace `localhost` with the computer's local IP address.

Add `--port 8080` to use another port, or `--bind 127.0.0.1` to close the server to other devices. The tips above for a page that doesn't load apply here too.

What is different with the server:

- **Progress is saved on the computer**, in `view-only/progress-files/`, as the same file that Export makes. There is one file for each day you change something. Only the newest counts, so older ones can be deleted.
- **The view-only page keeps up by itself**, at the same address ending in `/view-only/`. The copy on GitHub Pages doesn't: upload or commit the newest file to update it.
- **Progress you already had moves over.** If the folder is empty the first time, the progress saved in the browser you open the app with is sent to the server.
- **A device shows changes made on another** when you come back to it. If you change something on a device that had not caught up yet, it tells you, shows the newer progress and drops the changes that device had not saved yet.
- **The computer has to be on**, with the server running. If it stops, the app says it could not save, and saves again once the server is back.
- **There is no password.** Anyone on the same network who opens the address can change your progress, so use it on a network you trust.

## Your progress stays on your device

Unless you run `server.py`, progress is saved in the browser you use, for the address you opened the app at. It is not uploaded anywhere and does not sync between devices.

- **Back it up.** The Export button, under "Progress file", downloads all your progress as a file. Browsers can clear saved data, and on iPhone this can happen to sites left unused for a while, so export from time to time.
- **Move it to another device.** Export on one device and Import on the other. Importing replaces all the progress on that device, after asking you to confirm.
- **A new address starts empty.** Opening the app at a different address (another port, another host) shows no progress until you import a file.

## Make it yours

- **`shared/courses.json`** is the list of courses, in the order you will study them. Each has an `id`, a `name` and a `color`:

  ```json
  [
    { "id": "first-course", "name": "First course", "color": "#4361d8" },
    { "id": "second-course", "name": "Second course", "color": "#c4551f" }
  ]
  ```

  White text sits on these colors, so pick ones dark enough to read.

  These are optional:

  - `url`: the course's page. Its name becomes a link to it. Write the whole address, starting with `https://`.
  - `proofUrl`: something to show for the course, such as a certificate, a repository or a project. Once the course is finished, a link to it appears below its name. In the view-only site, it takes the place of "Studied on this day".
  - `proofText`: the text of that link, for example `"See the certificate"`. Without it, the link says "See the finished work".

  The `id` is a short label of your choice, different for each course. Your progress is saved under it, so you can rename, recolor, reorder and add courses at any time, as long as each course keeps its `id`. A course you have already started stays open, even if you add a new one before it. Changing a course's `id`, or removing the course, drops its progress the next time you save or export.

  If the app shows "courses.json could not be loaded", the file has a typing mistake, often a missing comma or quote. If it says each course needs an id of its own, an `id` is missing or used twice.

- **`shared/settings.json`** has the settings, which are all optional:

  | Setting | What it does |
  | --- | --- |
  | `name` | Turns the title into "[name]'s daily study checklist". Leave it empty to keep the plain title. |
  | `title` | Replaces the whole title, for example `"Ana's road to full stack"`. When it is set, `name` is not used. |
  | `goal` | The reason behind your list of courses, in a sentence or two, shown in a card above them. Leave it empty to hide the card. |
  | `timezone` | A label, for example `"CET"`, shown as written next to "Latest update" in the view-only site. It doesn't change any date. |
  | `itemName` | The word the page uses for a course, as `{ "singular": "curriculum", "plural": "curricula" }`. Both forms are needed. The files keep their names. |
  | `weekStartsOn` | The first day of the week in the calendar: `"monday"` or `"sunday"`. |
  | `dateLocale` | How dates are written, as a language and country code: `"en-GB"` for "22 December 2026", `"en-US"` for "December 22, 2026". The rest of the page stays in English. |

Both sites use these two files, so you only edit them once.

- **The link preview** is what chats and social networks show when you share the page. They can't read the settings, so edit it by hand, under "Link preview" at the top of `view-only/index.html` (and of `interactive/index.html`, if you share that one too). Put your name in `og:title`, and your own address in `og:image`: `https://<your-username>.github.io/<repository-name>/shared/preview.png`.

## Share your progress with the view-only site

1. If you forked this repository, delete the files already in `view-only/progress-files/`. They are someone else's progress.
2. Export from the interactive app and upload the file to `view-only/progress-files/`, keeping its name (`study-checklist-YYYY-MM-DD.json`). The page shows the newest file from the last 90 days.

With `server.py`, step 2 happens by itself on your computer. Only the copy on GitHub still has to be updated by hand.

With Pages on, the view-only site is at `https://<your-username>.github.io/<repository-name>/view-only/`.

## License and credits

The code is under the [MIT License](LICENSE). The font, Schibsted Grotesk, is under the SIL Open Font License instead (`shared/fonts/OFL.txt`).
