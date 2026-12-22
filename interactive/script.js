const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const STORAGE_KEY = "study-checklist-progress";
const EXPORT_VERSION = 4;
// Relative, so it works wherever the site's folder is served from.
const SERVER_URL = "../api/progress";
const ONE_MINUTE = 60 * 1000; // milliseconds

const byId = (id) => document.getElementById(id);

/* -------------------------------- Dates --------------------------------
  A day is a "YYYY-MM-DD" string, as in the progress file.
  Two days in that format can be compared with < and >.
  A date is a JavaScript Date object.
*/

function dateToDay(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const dayOfMonth = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${dayOfMonth}`;
}

function dayToDate(day) {
  const [year, month, dayOfMonth] = day.split("-").map(Number);

  return new Date(year, month - 1, dayOfMonth);
}

function addDays(day, numberOfDays) {
  const date = dayToDate(day);
  date.setDate(date.getDate() + numberOfDays);

  return dateToDay(date);
}

function formatDay(day, formatOptions) {
  return dayToDate(day).toLocaleDateString("en-GB", formatOptions);
}

// Returns the "YYYY-MM" part of a day.
function monthOf(day) {
  return day.slice(0, 7);
}

/* -------------------------------- State --------------------------------
  "settings" comes from settings.json: { name }, optional.
  "courses" comes from courses.json: [{ id, name, color }, ...].
  progress.finished[i] is the day course "i" was finished, or null.
  progress.days[day] lists the indexes of the courses studied that day.
  "progress" is kept in the format of the exported file: in localStorage,
  or on the server when server.py serves the page ("isOnServer").
  "isProgressUnreadable" is true when the saved progress is damaged. Nothing can
  be changed then, because saving would overwrite what is left of it.
*/

let settings = { name: "" };
let courses = [];
let progress = { finished: [], days: {} };
let today = dateToDay(new Date());
let selectedDay = today;
let shownMonth = monthOf(today);
let isOnServer = false;
let isProgressUnreadable = false;

/* ------------------------- Progress queries ------------------------- */

function coursesStudiedOn(day) {
  return progress.days[day] ?? [];
}

function countDaysStudied(courseIndex) {
  const daysWithThisCourse = Object.values(progress.days).filter(
    (studiedCourses) => studiedCourses.includes(courseIndex),
  );

  return daysWithThisCourse.length;
}

function lastDayStudied(courseIndex) {
  const daysWithThisCourse = Object.keys(progress.days).filter((day) =>
    coursesStudiedOn(day).includes(courseIndex),
  );
  const lastDay = daysWithThisCourse.sort().at(-1);

  return lastDay ?? null;
}

function wasStartedBy(courseIndex, day) {
  return Object.keys(progress.days).some(
    (studiedDay) =>
      studiedDay <= day && coursesStudiedOn(studiedDay).includes(courseIndex),
  );
}

function isUnlocked(courseIndex, day) {
  const isFirstCourse = courseIndex === 0;

  // A course that was already started stays open, even when a new course is
  // added before it in courses.json.
  if (isFirstCourse || wasStartedBy(courseIndex, day)) {
    return true;
  }

  const previousCourseFinishedOn = progress.finished[courseIndex - 1];

  return previousCourseFinishedOn !== null && previousCourseFinishedOn <= day;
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

function countStreaks() {
  const studiedDays = Object.keys(progress.days)
    .filter((day) => coursesStudiedOn(day).length > 0)
    .sort();

  let bestStreak = 0;
  let currentStreak = 0;
  let previousStudiedDay = null;

  for (const day of studiedDays) {
    const isDayAfterPrevious =
      previousStudiedDay !== null && addDays(previousStudiedDay, 1) === day;

    if (isDayAfterPrevious) {
      currentStreak += 1;
    } else {
      currentStreak = 1;
    }

    bestStreak = Math.max(bestStreak, currentStreak);
    previousStudiedDay = day;
  }

  // Until today is ticked, yesterday's streak still counts.
  const lastStudiedDay = previousStudiedDay;
  const yesterday = addDays(today, -1);
  const isStillGoing = lastStudiedDay !== null && lastStudiedDay >= yesterday;

  return {
    current: isStillGoing ? currentStreak : 0,
    best: bestStreak,
    total: studiedDays.length,
  };
}

/* ---------------------------- Rendering ----------------------------- */

function icon(name, size) {
  return (
    `<svg class="icon" width="${size}" height="${size}" aria-hidden="true">` +
    `<use href="#icon-${name}" />` +
    `</svg>`
  );
}

// Lets a text contain characters that have a meaning in HTML, such as < and ".
function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function courseNameHtml(courseIndex) {
  return escapeHtml(courses[courseIndex].name);
}

function courseColor(courseIndex) {
  return courses[courseIndex].color;
}

/* ----------------------- Header and progress ------------------------ */

function renderHeader() {
  const isToday = selectedDay === today;

  byId("day-label").textContent = isToday ? "Today" : "Past day";
  byId("day-title").textContent = formatDay(selectedDay, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  byId("next-day").disabled = isToday;
  byId("back-to-today").hidden = isToday;

  const streaks = countStreaks();
  byId("current-streak").textContent = streaks.current;
  byId("best-streak").textContent = streaks.best;
  byId("total-days").textContent = streaks.total;
}

function progressSegmentHtml(courseIndex, currentCourseIndex) {
  let stateClass = "";
  if (progress.finished[courseIndex]) {
    stateClass = "progress__segment--finished";
  } else if (courseIndex === currentCourseIndex) {
    stateClass = "progress__segment--current";
  }

  return `<span
    class="progress__segment ${stateClass}"
    style="--course-color: ${courseColor(courseIndex)}"
  ></span>`;
}

function renderProgress() {
  const finishedCount = progress.finished.filter(Boolean).length;
  // The current course is the first one that is not finished.
  const currentCourseIndex = progress.finished.indexOf(null);
  const isEverythingFinished = currentCourseIndex === -1;
  const percentFinished = Math.round((finishedCount / courses.length) * 100);

  byId("progress-summary").textContent =
    `${finishedCount} of ${courses.length} courses finished`;
  byId("progress-percent").textContent = `${percentFinished}%`;
  byId("current-course").textContent = isEverythingFinished
    ? "Well done!"
    : `Now: ${courses[currentCourseIndex].name}`;

  const progressBar = byId("progress-bar");
  progressBar.setAttribute("aria-valuemax", courses.length);
  progressBar.setAttribute("aria-valuenow", finishedCount);
  progressBar.innerHTML = courses
    .map((course, courseIndex) =>
      progressSegmentHtml(courseIndex, currentCourseIndex),
    )
    .join("");
}

/* --------------------------- Course list ---------------------------- */

function courseNote(courseIndex, isFinished, isOpen) {
  const daysStudied = countDaysStudied(courseIndex);
  const dayWord = daysStudied === 1 ? "day" : "days";
  const tickedText = `${daysStudied} ${dayWord} ticked`;

  if (isFinished) {
    const finishedOn = formatDay(progress.finished[courseIndex], {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return `Finished ${finishedOn}, ${tickedText}`;
  }

  if (isOpen) {
    if (selectedDay === today) {
      return `In progress, ${tickedText}`;
    }
    return `In progress on this day, ${tickedText}`;
  }

  // The course is locked on the selected day, but it may be unlocked by now.
  if (isUnlocked(courseIndex, today)) {
    return "Not unlocked yet on this day";
  }

  return `Locked until ${courseNameHtml(courseIndex - 1)} is finished`;
}

function studyStatusHtml(courseIndex, wasStudied) {
  const studiedClass = wasStudied ? "study-status--studied" : "";
  const checkedAttribute = wasStudied ? "checked" : "";
  const disabledAttribute = isProgressUnreadable ? "disabled" : "";
  const labelText =
    selectedDay === today ? "Studied today" : "Studied on this day";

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
        It was ticked on a later day, so it cannot be finished on this one.
      </p>`;
  }

  const buttonText =
    selectedDay === today ? "Mark as finished" : "Mark as finished on this day";

  return `
    <button
      class="button course__action"
      id="finish-${courseIndex}"
      data-finish="${courseIndex}"
    >
      ${buttonText}
    </button>`;
}

/*
  On the day a course is finished it is both finished and open,
  so that day still shows whether it was studied.
*/
function courseHtml(course, courseIndex) {
  const finishedOn = progress.finished[courseIndex];
  const isFinished = finishedOn !== null && finishedOn <= selectedDay;
  const wasFinishedEarlier = finishedOn !== null && finishedOn < selectedDay;
  const isOpen = isUnlocked(courseIndex, selectedDay) && !wasFinishedEarlier;
  const wasStudied = coursesStudiedOn(selectedDay).includes(courseIndex);

  // Locked courses show a lock, open ones their number, finished ones a check.
  let badgeContent = icon("lock", 14);
  if (isOpen) {
    badgeContent = courseIndex + 1;
  }
  if (isFinished) {
    badgeContent = icon("check", 16);
  }

  const lockedClass = isOpen || isFinished ? "" : "course--locked";
  const note = courseNote(courseIndex, isFinished, isOpen);
  const studyStatus = isOpen ? studyStatusHtml(courseIndex, wasStudied) : "";
  const finishAction = finishActionHtml(courseIndex, isFinished, isOpen);

  return `
    <li
      class="course ${lockedClass}"
      style="--course-color: ${courseColor(courseIndex)}"
    >
      <div class="course__heading">
        <span class="course__badge">${badgeContent}</span>
        <h2 class="course__title">${courseNameHtml(courseIndex)}</h2>
      </div>
      <p class="course__note">${note}</p>
      ${studyStatus}
      ${finishAction}
    </li>`;
}

function renderCourses() {
  byId("courses").innerHTML = courses.map(courseHtml).join("");
}

/* ----------------------------- Calendar ----------------------------- */

// Returns a diagonal stripe for each colour, or a plain colour for just one.
function calendarDayBackground(colors) {
  if (colors.length === 0) {
    return "";
  }

  const stripeWidth = 100 / colors.length;
  const stripes = colors.map((color, stripeIndex) => {
    const start = stripeWidth * stripeIndex;
    const end = start + stripeWidth;

    return `${color} ${start}% ${end}%`;
  });

  return `background: linear-gradient(135deg, ${stripes.join(", ")})`;
}

function calendarDayHtml(day) {
  const studiedCourses = coursesStudiedOn(day);
  const wasStudied = studiedCourses.length > 0;
  const isSelected = day === selectedDay;
  const dayOfMonth = Number(day.slice(8));

  // Text for screen readers, such as "Monday 14 December, Algebra".
  const dateText = formatDay(day, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const studiedText = wasStudied
    ? studiedCourses.map(courseNameHtml).join(" and ")
    : "not ticked";

  // Courses share a day when one is finished and the next one started.
  const backgroundStyle = calendarDayBackground(
    studiedCourses.map(courseColor),
  );

  const classNames = ["button", "calendar__day"];
  if (wasStudied) {
    classNames.push("calendar__day--studied");
  }
  if (day === today) {
    classNames.push("calendar__day--newest");
  }
  if (isSelected) {
    classNames.push("calendar__day--selected");
  }

  const currentAttribute = day === today ? 'aria-current="date"' : "";
  const disabledAttribute = day > today ? "disabled" : "";

  return `
    <button
      id="day-${day}"
      data-day="${day}"
      class="${classNames.join(" ")}"
      style="${backgroundStyle}"
      aria-pressed="${isSelected}"
      aria-label="${dateText}, ${studiedText}"
      ${currentAttribute}
      ${disabledAttribute}
    >${dayOfMonth}</button>`;
}

function renderCalendar() {
  const firstDay = `${shownMonth}-01`;
  const firstDate = dayToDate(firstDay);

  // Day 0 of the next month is the last day of this month.
  const lastDate = new Date(
    firstDate.getFullYear(),
    firstDate.getMonth() + 1,
    0,
  );
  const daysInMonth = lastDate.getDate();

  // getDay() counts from Sunday, but the calendar's weeks start on Monday.
  const emptyCellsBeforeFirstDay = (firstDate.getDay() + 6) % 7;

  byId("month-title").textContent = formatDay(firstDay, {
    month: "long",
    year: "numeric",
  });
  byId("next-month").disabled = shownMonth >= monthOf(today);

  const weekdaysHtml = WEEKDAYS.map(
    (weekday) =>
      `<span class="calendar__weekday" aria-hidden="true">${weekday}</span>`,
  ).join("");

  const emptyCellsHtml = "<span></span>".repeat(emptyCellsBeforeFirstDay);

  let daysHtml = "";
  for (let dayOffset = 0; dayOffset < daysInMonth; dayOffset++) {
    daysHtml += calendarDayHtml(addDays(firstDay, dayOffset));
  }

  byId("calendar-days").innerHTML = weekdaysHtml + emptyCellsHtml + daysHtml;
}

/* --------------------------- Full render ---------------------------- */

function render() {
  const focusedElementId = document.activeElement?.id;

  renderHeader();
  renderProgress();
  renderCourses();
  renderCalendar();

  // Rendering replaces the courses and the calendar, which drops the keyboard focus.
  if (focusedElementId) {
    byId(focusedElementId)?.focus({ preventScroll: true });
  }
}

/* ---------------------------- Navigation ---------------------------- */

function selectDay(day) {
  selectedDay = day;
  shownMonth = monthOf(day);
  render();
}

function changeMonth(numberOfMonths) {
  const date = dayToDate(`${shownMonth}-01`);
  date.setMonth(date.getMonth() + numberOfMonths);
  shownMonth = monthOf(dateToDay(date));
  render();
}

/* ------------------------- Event listeners -------------------------- */

byId("previous-day").addEventListener("click", () => {
  selectDay(addDays(selectedDay, -1));
});

byId("next-day").addEventListener("click", () => {
  selectDay(addDays(selectedDay, 1));
});

byId("back-to-today").addEventListener("click", () => {
  selectDay(today);
  // This button is hidden now, so move the focus to one that is still there.
  byId("previous-day").focus({ preventScroll: true });
});

byId("previous-month").addEventListener("click", () => {
  changeMonth(-1);
});

byId("next-month").addEventListener("click", () => {
  changeMonth(1);
});

byId("calendar-days").addEventListener("click", (event) => {
  const clickedDay = event.target.dataset.day;
  if (clickedDay) {
    selectDay(clickedDay);
  }
});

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

/* ----------------------- Progress file format -----------------------
  A progress file names each course by its "id" from courses.json, so the
  courses can be renamed, reordered, added or removed without the progress
  pointing at other courses:
  { version, finished: { courseId: day }, days: { day: [courseId, ...] } }.
  "progress" uses indexes instead, worked out when a file is read.
*/

function courseIndexOf(courseId) {
  return courses.findIndex((course) => course.id === courseId);
}

function haveUniqueIds(courseList) {
  const courseIds = courseList.map((course) => course.id);
  const areAllIds = courseIds.every(
    (courseId) => typeof courseId === "string" && courseId !== "",
  );

  return areAllIds && new Set(courseIds).size === courseIds.length;
}

// Files up to version 3 named each course by its position in courses.json.
function withCourseIds(fileData) {
  const { finished, days } = fileData;
  if (!Array.isArray(finished)) {
    return fileData;
  }

  const idAt = (courseIndex) => courses[courseIndex]?.id;
  const finishedEntries = finished
    .map((day, courseIndex) => [idAt(courseIndex), day])
    .filter(([courseId, day]) => day !== null);
  const dayEntries = Object.entries(days).map(([day, studiedCourses]) => [
    day,
    studiedCourses.map(idAt),
  ]);

  return {
    finished: Object.fromEntries(finishedEntries),
    days: Object.fromEntries(dayEntries),
  };
}

// Courses that are not in the file are not finished, and ids that are not
// in courses.json are left out.
function progressFromFile({ finished, days }) {
  const studiedDays = {};

  for (const [day, courseIds] of Object.entries(days)) {
    const studiedCourses = courseIds
      .map((courseId) => courseIndexOf(courseId))
      .filter((courseIndex) => courseIndex !== -1)
      .sort((firstIndex, secondIndex) => firstIndex - secondIndex);

    if (studiedCourses.length > 0) {
      studiedDays[day] = studiedCourses;
    }
  }

  return {
    finished: courses.map((course) => finished[course.id] ?? null),
    days: studiedDays,
  };
}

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
    showDataStatus(`${file.name} is not a progress file for these courses.`);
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
  selectDay(today);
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
        day: today,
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

/* ------------------------------- Loading ---------------------------- */

async function loadCourses() {
  const response = await fetch("../shared/courses.json", { cache: "no-store" });

  return response.json();
}

async function loadSettings() {
  const response = await fetch("../shared/settings.json", { cache: "no-store" });
  const { name } = await response.json();

  return { name: String(name ?? "").trim() };
}

// Without a name, the title in index.html stays as it is.
function showName() {
  if (!settings.name) {
    return;
  }

  const title = `${settings.name}'s daily study checklist`;
  byId("page-title").textContent = title;
  document.title = title;
}

// The page may stay open past midnight.
function followToday() {
  const actualToday = dateToDay(new Date());
  if (actualToday === today) {
    return;
  }

  const wasTodaySelected = selectedDay === today;
  today = actualToday;

  if (wasTodaySelected) {
    selectDay(today);
  } else {
    render();
  }
}

// index.html starts with this class, which hides everything but the title and
// the message below it. If loading fails, the class stays, so that the page does
// not show empty cards or let anyone change or replace the progress.
function showLoadedPage() {
  document.body.classList.remove("page--not-loaded");
}

async function start() {
  byId("day-label").textContent = "Loading…";

  // If settings.json cannot be loaded, the default settings stay.
  settings = await loadSettings().catch(() => settings);
  showName();

  courses = await loadCourses().catch(() => []);
  if (courses.length === 0) {
    byId("day-label").textContent = "courses.json could not be loaded";
    return;
  }

  if (!haveUniqueIds(courses)) {
    byId("day-label").textContent =
      "Each course in courses.json needs an id of its own";
    return;
  }

  let serverData;
  try {
    serverData = await fetchServerProgress();
  } catch {
    // Using this browser's progress instead could hide the server's progress.
    byId("day-label").textContent =
      "The progress could not be loaded. Reload the page to try again.";
    return;
  }

  // Without server.py, the progress is kept in this browser.
  if (serverData) {
    startOnServer(serverData);
  } else {
    progress = loadProgress();
  }

  selectDay(today);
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
