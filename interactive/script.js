/*
  Only what the interactive site adds: ticking days, finishing courses, saving,
  export and import. ../shared/script.js is loaded first and has the rest.
  Here "newestDay" is always today.
*/

const STORAGE_KEY = "study-checklist-progress";
const EXPORT_VERSION = 4;
// Relative, so it works wherever the site's folder is served from.
const SERVER_URL = "../api/progress";
const ONE_MINUTE = 60 * 1000; // milliseconds

/* -------------------------------- State --------------------------------
  "isOnServer" is true when server.py serves the page and keeps the progress,
  which is otherwise in localStorage. Both keep it in the format of the
  exported file.
  "isProgressUnreadable" is true when the saved progress is damaged. Nothing can
  be changed then, because saving would overwrite what is left of it.
*/

let isOnServer = false;
let isProgressUnreadable = false;

/* ------------------------- Progress queries ------------------------- */

function lastDayStudied(courseIndex) {
  const daysWithThisCourse = Object.keys(progress.days).filter((day) =>
    coursesStudiedOn(day).includes(courseIndex),
  );
  const lastDay = daysWithThisCourse.sort().at(-1);

  return lastDay ?? null;
}

/*
  Only the last finished course can be reopened, and only while the next
  course has no ticked days, so that the courses are still studied in order.
*/
function canUndoFinish(courseIndex) {
  const nextCourseIndex = courseIndex + 1;
  const isFinished = progress.finished[courseIndex] !== null;
  const isNextFinished = (progress.finished[nextCourseIndex] ?? null) !== null;
  const isLastFinished = isFinished && !isNextFinished;

  return isLastFinished && countDaysStudied(nextCourseIndex) === 0;
}

/* ----------------- Parts that shared/script.js calls ---------------- */

function newestDayLabel() {
  return "Today";
}

function studyStatusHtml(courseIndex, wasStudied) {
  const studiedClass = wasStudied ? "study-status--studied" : "";
  const checkedAttribute = wasStudied ? "checked" : "";
  const disabledAttribute = isProgressUnreadable ? "disabled" : "";
  const labelText =
    selectedDay === newestDay ? "Studied today" : "Studied on this day";

  return `
    <label class="study-status ${studiedClass}">
      <input
        class="study-status__input"
        type="checkbox"
        id="tick-${courseIndex}"
        data-course="${courseIndex}"
        ${checkedAttribute}
        ${disabledAttribute}
      />
      <span class="study-status__checkbox">${icon("check", 16)}</span>
      ${labelText}
    </label>`;
}

/*
  The finish and undo buttons share an id, so the keyboard focus stays on
  the button when one replaces the other.
*/
function finishActionHtml(courseIndex, isFinished, isOpen) {
  if (isProgressUnreadable) {
    return "";
  }

  if (isFinished && canUndoFinish(courseIndex)) {
    return `
      <button
        class="button course__action"
        id="finish-${courseIndex}"
        data-undo-finish="${courseIndex}"
      >
        Undo finish
      </button>`;
  }

  const canBeFinished = isOpen && progress.finished[courseIndex] === null;
  if (!canBeFinished) {
    return "";
  }

  // A course cannot be finished before a day it was studied on.
  const lastStudiedDay = lastDayStudied(courseIndex);
  const wasStudiedLater =
    lastStudiedDay !== null && lastStudiedDay > selectedDay;
  if (wasStudiedLater) {
    return `
      <p class="course__note course__action">
        It was studied on a later day, so it cannot be finished on this one.
      </p>`;
  }

  const buttonText =
    selectedDay === newestDay
      ? "Mark as finished"
      : "Mark as finished on this day";

  return `
    <button
      class="button course__action"
      id="finish-${courseIndex}"
      data-finish="${courseIndex}"
    >
      ${buttonText}
    </button>`;
}

function courseControlsHtml(courseIndex, { isFinished, isOpen, wasStudied }) {
  const studyStatus = isOpen ? studyStatusHtml(courseIndex, wasStudied) : "";
  const finishAction = finishActionHtml(courseIndex, isFinished, isOpen);

  return studyStatus + finishAction;
}

/* ----------------------------- Editing ------------------------------ */

function saveProgress() {
  if (isOnServer) {
    saveToServer();
    return;
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progressToFile()));
  } catch {
    showDataStatus(
      "Could not save in this browser. Export to keep your progress.",
    );
  }
}

function setStudied(courseIndex, isStudied) {
  const studiedCourses = coursesStudiedOn(selectedDay).filter(
    (studiedCourseIndex) => studiedCourseIndex !== courseIndex,
  );
  if (isStudied) {
    studiedCourses.push(courseIndex);
  }
  studiedCourses.sort((firstIndex, secondIndex) => firstIndex - secondIndex);

  // A day with nothing ticked has no entry in progress.days.
  if (studiedCourses.length > 0) {
    progress.days[selectedDay] = studiedCourses;
  } else {
    delete progress.days[selectedDay];
  }

  saveProgress();
  render();
}

// "finishedOn" is a day, or null to make the course unfinished again.
function setFinished(courseIndex, finishedOn) {
  progress.finished[courseIndex] = finishedOn;
  saveProgress();
  render();
}

byId("courses").addEventListener("change", (event) => {
  const checkbox = event.target;
  const courseIndex = checkbox.dataset.course;

  if (courseIndex) {
    setStudied(Number(courseIndex), checkbox.checked);
  }
});

byId("courses").addEventListener("click", (event) => {
  const courseToFinish = event.target.dataset.finish;
  const courseToReopen = event.target.dataset.undoFinish;

  if (courseToFinish) {
    setFinished(Number(courseToFinish), selectedDay);
  }
  if (courseToReopen) {
    setFinished(Number(courseToReopen), null);
  }
});

/* --------------------------- Saved format --------------------------- */

// The opposite of progressFromFile, which is in ../shared/script.js.
function progressToFile() {
  const finished = {};
  courses.forEach((course, courseIndex) => {
    const finishedOn = progress.finished[courseIndex];
    if (finishedOn !== null) {
      finished[course.id] = finishedOn;
    }
  });

  const days = {};
  for (const [day, studiedCourses] of Object.entries(progress.days)) {
    days[day] = studiedCourses.map((courseIndex) => courses[courseIndex].id);
  }

  return { version: EXPORT_VERSION, finished, days };
}

/* ------------------------- Export and import -------------------------
  The exported file is what the view-only site reads:
  study-checklist-YYYY-MM-DD.json.
*/

function showDataStatus(message) {
  byId("data-status").textContent = message;
}

function isDayString(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isValidFinishedObject(finished) {
  return (
    typeof finished === "object" &&
    finished !== null &&
    !Array.isArray(finished) &&
    Object.values(finished).every((day) => isDayString(day))
  );
}

function isValidDaysObject(days) {
  if (typeof days !== "object" || days === null) {
    return false;
  }

  return Object.entries(days).every(
    ([day, studiedCourses]) =>
      isDayString(day) &&
      Array.isArray(studiedCourses) &&
      studiedCourses.every((courseId) => typeof courseId === "string"),
  );
}

// Returns the progress in "fileData", or throws if it is not a progress file.
function readProgress(fileData) {
  const fileProgress = withCourseIds(fileData);

  if (
    !isValidFinishedObject(fileProgress.finished) ||
    !isValidDaysObject(fileProgress.days)
  ) {
    throw new Error("Not a progress file for these courses");
  }

  return progressFromFile(fileProgress);
}

function emptyProgress() {
  return {
    finished: courses.map(() => null),
    days: {},
  };
}

function loadProgress() {
  isProgressUnreadable = false;

  try {
    const savedJson = localStorage.getItem(STORAGE_KEY);
    if (!savedJson) {
      return emptyProgress();
    }
    return readProgress(JSON.parse(savedJson));
  } catch {
    isProgressUnreadable = true;
    showDataStatus(
      "The saved progress could not be read. Nothing can be changed until you import a file.",
    );
    return emptyProgress();
  }
}

function exportProgress() {
  if (isProgressUnreadable) {
    showDataStatus(
      "There is nothing to export: the saved progress could not be read.",
    );
    return;
  }

  const fileName = `study-checklist-${dateToDay(new Date())}.json`;
  const fileContent = JSON.stringify(progressToFile(), null, 2) + "\n";

  const fileBlob = new Blob([fileContent], { type: "application/json" });
  const downloadUrl = URL.createObjectURL(fileBlob);

  // Clicking a link with a "download" attribute saves the file.
  const downloadLink = document.createElement("a");
  downloadLink.href = downloadUrl;
  downloadLink.download = fileName;
  downloadLink.click();
  URL.revokeObjectURL(downloadUrl);

  showDataStatus(`Exported ${fileName}`);
}

async function importProgress(file) {
  let importedProgress;
  try {
    const fileData = JSON.parse(await file.text());
    importedProgress = readProgress(fileData);
  } catch {
    showDataStatus(
      `${file.name} is not a progress file for these ${settings.itemName.plural}.`,
    );
    return;
  }

  const savedWhere = isOnServer ? "on the server" : "in this browser";
  const isConfirmed = confirm(
    `Replace the progress saved ${savedWhere} with ${file.name}?`,
  );
  if (!isConfirmed) {
    return;
  }

  progress = importedProgress;
  isProgressUnreadable = false;

  // Shown before saving, so that a message about a failed save replaces it.
  showDataStatus(`Imported ${file.name}`);
  saveProgress();
  selectDay(newestDay);
}

byId("export-progress").addEventListener("click", exportProgress);

byId("import-progress").addEventListener("click", () => {
  byId("import-file").click();
});

byId("import-file").addEventListener("change", (event) => {
  const fileInput = event.target;
  const [chosenFile] = fileInput.files;

  // Emptying the input lets the same file be chosen again.
  fileInput.value = "";

  if (chosenFile) {
    importProgress(chosenFile);
  }
});

/* ----------------------- Saving on the server -----------------------
  When server.py serves the page, the progress is kept on that computer
  instead of in this browser, so every device that opens the page shares it.

  The server gives each saved state a "revision". A save sends the revision
  it started from, and the server refuses it if another device has saved
  since then: this page then shows what that device saved.
*/

let serverRevision = "";
let isSaveFailing = false;

// True while this page has changes that have not been sent to the server.
let hasUnsavedChanges = false;

// Each request waits for the one before it, so a save always sends the
// revision that the previous save received.
let serverQueue = Promise.resolve();

function queueServerRequest(sendRequest) {
  serverQueue = serverQueue.then(sendRequest);
}

// Returns { fileName, revision, progress }, or null when the page is not
// served by server.py: other servers answer with a "not found" page.
// Throws if there is no answer or the server fails, since it may be server.py.
async function fetchServerProgress() {
  const response = await fetch(SERVER_URL, { cache: "no-store" });

  const isServerFailing = response.status >= 500;
  if (isServerFailing) {
    throw new Error("The server could not answer");
  }

  const contentType = response.headers.get("Content-Type") ?? "";

  if (!response.ok || !contentType.includes("application/json")) {
    return null;
  }

  return response.json();
}

function useServerProgress(serverData) {
  serverRevision = serverData.revision;
  isProgressUnreadable = false;

  // The server has no progress file yet.
  if (serverData.fileName === null) {
    progress = emptyProgress();
    return;
  }

  try {
    progress = readProgress(serverData.progress);
  } catch {
    progress = emptyProgress();
    isProgressUnreadable = true;
    showDataStatus(
      "The progress on the server could not be read. Nothing can be changed until you import a file.",
    );
  }
}

async function sendProgress() {
  // An earlier request already sent these changes, or they were dropped.
  if (!hasUnsavedChanges) {
    return;
  }

  // A change made while this request is on its way sets this to true again.
  hasUnsavedChanges = false;

  try {
    const response = await fetch(SERVER_URL, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        revision: serverRevision,
        day: newestDay,
        progress: progressToFile(),
      }),
    });

    const wasChangedElsewhere = response.status === 409;
    if (wasChangedElsewhere) {
      const serverData = await response.json();

      isSaveFailing = false;
      hasUnsavedChanges = false;
      showDataStatus(
        "The progress was changed on another device. This page now shows it, without the changes you made here since the last save.",
      );

      // Comes after the message above, to replace it if the progress is unreadable.
      useServerProgress(serverData);
      render();
      return;
    }

    if (!response.ok) {
      throw new Error("The server did not save the progress");
    }

    const { revision } = await response.json();
    serverRevision = revision;

    if (isSaveFailing) {
      isSaveFailing = false;
      showDataStatus("Saved on the server again.");
    }
  } catch {
    // The changes stay on the page and are sent again with the next save.
    isSaveFailing = true;
    hasUnsavedChanges = true;
    showDataStatus(
      "Could not save on the server. Check that it is running: your changes are only on this page.",
    );
  }
}

function saveToServer() {
  hasUnsavedChanges = true;
  queueServerRequest(sendProgress);
}

// Shows what another device has saved since this page last asked.
async function loadServerChanges() {
  // Changes that are only on this page go first, so they are not lost.
  if (hasUnsavedChanges) {
    await sendProgress();
    return;
  }

  try {
    const serverData = await fetchServerProgress();

    // A change made while waiting for the answer has its own save in the queue.
    // Replacing the progress now would drop that change without a message.
    if (hasUnsavedChanges) {
      return;
    }

    if (serverData && serverData.revision !== serverRevision) {
      useServerProgress(serverData);
      render();
    }
  } catch {
    // The server cannot be reached: the page keeps what it shows.
  }
}

function refreshFromServer() {
  if (isOnServer) {
    queueServerRequest(loadServerChanges);
  }
}

function hasAnyProgress() {
  const hasFinishedCourses = progress.finished.some((day) => day !== null);
  const hasStudiedDays = Object.keys(progress.days).length > 0;

  return hasFinishedCourses || hasStudiedDays;
}

function startOnServer(serverData) {
  isOnServer = true;
  byId("data-text").textContent =
    "Progress is saved on the computer that serves this page, for all your " +
    "devices and the view-only site. Export it to keep a copy, or import " +
    "a file to replace it.";

  if (serverData.fileName !== null) {
    useServerProgress(serverData);
    return;
  }

  // The first time, the progress saved in this browser moves to the server.
  progress = loadProgress();
  if (hasAnyProgress()) {
    saveToServer();
    showDataStatus("The progress saved in this browser is now on the server.");
  }
}

/* ----------------------------- Loading ------------------------------ */

// The page may stay open past midnight.
function followToday() {
  const actualToday = dateToDay(new Date());
  if (actualToday === newestDay) {
    return;
  }

  const wasTodaySelected = selectedDay === newestDay;
  newestDay = actualToday;

  if (wasTodaySelected) {
    selectDay(newestDay);
  } else {
    render();
  }
}

async function start() {
  showLoadingMessage("Loading…");

  const canGoOn = await loadSettingsAndCourses();
  if (!canGoOn) {
    return;
  }

  let serverData;
  try {
    serverData = await fetchServerProgress();
  } catch {
    // Using this browser's progress instead could hide the server's progress.
    showLoadingMessage(
      "The progress could not be loaded. Reload the page to try again.",
    );
    return;
  }

  // Without server.py, the progress is kept in this browser.
  if (serverData) {
    startOnServer(serverData);
  } else {
    progress = loadProgress();
  }

  selectDay(newestDay);
  showLoadedPage();

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      followToday();
      refreshFromServer();
    }
  });

  // Coming back to this window does not always change its visibility.
  window.addEventListener("focus", () => {
    followToday();
    refreshFromServer();
  });

  // The page may also stay visible past midnight, without any of these events.
  setInterval(followToday, ONE_MINUTE);

  // Keeps this tab up to date when another tab changes the progress.
  window.addEventListener("storage", (event) => {
    if (isOnServer || event.key !== STORAGE_KEY) {
      return;
    }

    progress = loadProgress();
    render();
  });
}

start();
