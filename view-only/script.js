const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MAX_DAYS_BACK = 90;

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
  "settings" comes from settings.json: { name, timezone }, both optional.
  "courses" comes from courses.json: [{ id, name, color }, ...].
  progress.finished[i] is the day course "i" was finished, or null.
  progress.days[day] lists the indexes of the courses studied that day.
  "latestDay" is the day in the name of the newest progress file.
*/

let settings = { name: "", timezone: "" };
let courses = [];
let progress = { finished: [], days: {} };
let latestDay = dateToDay(new Date());
let selectedDay = latestDay;
let shownMonth = monthOf(latestDay);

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

  // The streak still counts when the last studied day is the day before the latest file.
  const lastStudiedDay = previousStudiedDay;
  const dayBeforeLatest = addDays(latestDay, -1);
  const isStillGoing = lastStudiedDay !== null && lastStudiedDay >= dayBeforeLatest;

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
  const isLatestDay = selectedDay === latestDay;

  let latestDayLabel = "Latest update";
  if (settings.timezone) {
    latestDayLabel = `Latest update · ${settings.timezone} timezone`;
  }

  byId("day-label").textContent = isLatestDay ? latestDayLabel : "Past day";
  byId("day-title").textContent = formatDay(selectedDay, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  byId("next-day").disabled = isLatestDay;
  byId("latest-day").hidden = isLatestDay;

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
    if (selectedDay === latestDay) {
      return `In progress, ${tickedText}`;
    }
    return `In progress on this day, ${tickedText}`;
  }

  // The course is locked on the selected day, but it may be unlocked by now.
  if (isUnlocked(courseIndex, latestDay)) {
    return "Not unlocked yet on this day";
  }

  return `Locked until ${courseNameHtml(courseIndex - 1)} is finished`;
}

function studyStatusHtml(wasStudied) {
  if (wasStudied) {
    return `
      <p class="study-status study-status--studied">
        <span class="study-status__checkbox">${icon("check", 16)}</span>
        Studied on this day
      </p>`;
  }

  return `
    <p class="study-status">
      <span class="study-status__checkbox"></span>
      Not studied on this day
    </p>`;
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
  const studyStatus = isOpen ? studyStatusHtml(wasStudied) : "";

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
  if (day === latestDay) {
    classNames.push("calendar__day--newest");
  }
  if (isSelected) {
    classNames.push("calendar__day--selected");
  }

  const disabledAttribute = day > latestDay ? "disabled" : "";

  return `
    <button
      id="day-${day}"
      data-day="${day}"
      class="${classNames.join(" ")}"
      style="${backgroundStyle}"
      aria-pressed="${isSelected}"
      aria-label="${dateText}, ${studiedText}"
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
  byId("next-month").disabled = shownMonth >= monthOf(latestDay);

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

  // Rendering replaces the calendar's buttons, which drops the keyboard focus.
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

byId("latest-day").addEventListener("click", () => {
  selectDay(latestDay);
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

/* ------------------------------- Loading -------------------------------
  A static site cannot list its files, so this asks for one file name per
  day, newest first, until a file exists. It starts at tomorrow because the
  file may have been exported in a time zone that is ahead of the visitor's.
*/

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

async function findLatestProgress() {
  const tomorrow = addDays(dateToDay(new Date()), 1);

  for (let daysBack = 0; daysBack <= MAX_DAYS_BACK; daysBack++) {
    const fileDay = addDays(tomorrow, -daysBack);
    const fileUrl = `progress-files/study-checklist-${fileDay}.json`;
    const response = await fetch(fileUrl, { cache: "no-store" });

    if (response.ok) {
      return {
        day: fileDay,
        progress: await response.json(),
      };
    }
  }

  return null;
}

async function loadCourses() {
  const response = await fetch("../shared/courses.json", { cache: "no-store" });

  return response.json();
}

async function loadSettings() {
  const response = await fetch("../shared/settings.json", { cache: "no-store" });
  const { name, timezone } = await response.json();

  return {
    name: String(name ?? "").trim(),
    timezone: String(timezone ?? "").trim(),
  };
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

// index.html starts with this class, which hides everything but the title and
// the message below it. If loading fails, the class stays, so that the page does
// not show empty cards.
function showLoadedPage() {
  document.body.classList.remove("page--not-loaded");
}

async function start() {
  byId("day-label").textContent = "Loading progress…";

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

  const latestFile = await findLatestProgress().catch(() => null);
  if (!latestFile) {
    byId("day-label").textContent = "No progress file found";
    return;
  }

  try {
    progress = progressFromFile(withCourseIds(latestFile.progress));
  } catch {
    byId("day-label").textContent = "The newest progress file could not be read";
    return;
  }

  latestDay = latestFile.day;

  selectDay(latestDay);
  showLoadedPage();
}

start();
