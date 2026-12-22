/*
  The code that both sites use. Each page loads this file first and then its own
  script.js, which can use everything defined here.

  Two functions are called here but defined in each site's script.js, because
  the sites differ in them:
  - newestDayLabel() returns the text above the date for the newest day.
  - courseControlsHtml(courseIndex, { isFinished, isOpen, wasStudied }) returns
    what goes below a course's note.
*/

// In the order of getDay(), which counts from Sunday.
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const DEFAULT_SETTINGS = {
  name: "",
  title: "",
  goal: "",
  timezone: "",
  itemName: { singular: "course", plural: "courses" },
  weekStartsOn: "monday",
  dateLocale: "en-GB",
};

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
  return dayToDate(day).toLocaleDateString(settings.dateLocale, formatOptions);
}

// Returns the "YYYY-MM" part of a day.
function monthOf(day) {
  return day.slice(0, 7);
}

/* -------------------------------- State --------------------------------
  "settings" comes from settings.json, where each setting is optional: the ones
  that are missing have their value from DEFAULT_SETTINGS.
  settings.itemName is only the word shown on the page: in the code and in the
  files, an item is always called a course.
  "courses" comes from courses.json:
  [{ id, name, color, url, proofUrl, proofText }, ...]. The last three are optional.
  progress.finished[i] is the day course "i" was finished, or null.
  progress.days[day] lists the indexes of the courses studied that day.
  "newestDay" is the last day that can be selected: today in the interactive
  site, and the day of the newest progress file in the view-only site.
*/

let settings = DEFAULT_SETTINGS;
let courses = [];
let progress = { finished: [], days: {} };
let newestDay = dateToDay(new Date());
let selectedDay = newestDay;
let shownMonth = monthOf(newestDay);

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

  // Until the newest day is ticked, the streak up to the day before still counts.
  const lastStudiedDay = previousStudiedDay;
  const dayBeforeNewest = addDays(newestDay, -1);
  const isStillGoing =
    lastStudiedDay !== null && lastStudiedDay >= dayBeforeNewest;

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

// An address without "https://" would open as a page of this site.
function isWebAddress(address) {
  return typeof address === "string" && /^https?:\/\//i.test(address);
}

function courseColor(courseIndex) {
  return courses[courseIndex].color;
}

/* ----------------------- Header and progress ------------------------ */

function renderHeader() {
  const isNewestDay = selectedDay === newestDay;

  byId("day-label").textContent = isNewestDay ? newestDayLabel() : "Past day";
  byId("day-title").textContent = formatDay(selectedDay, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  byId("next-day").disabled = isNewestDay;
  byId("back-to-newest-day").hidden = isNewestDay;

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
    `${finishedCount} of ${courses.length} ${settings.itemName.plural} finished`;
  byId("progress-percent").textContent = `${percentFinished}%`;
  byId("current-course").innerHTML = isEverythingFinished
    ? "Well done!"
    : `<b class="progress__now">Now:</b> ${courseNameHtml(currentCourseIndex)}`;

  // For the gradient at the top of the page. After the last course is finished,
  // its colour stays.
  const lastCourseIndex = courses.length - 1;
  const gradientCourseIndex = isEverythingFinished
    ? lastCourseIndex
    : currentCourseIndex;
  document.documentElement.style.setProperty(
    "--current-course-color",
    courseColor(gradientCourseIndex),
  );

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
    if (selectedDay === newestDay) {
      return `In progress, ${tickedText}`;
    }
    return `In progress on this day, ${tickedText}`;
  }

  // The course is locked on the selected day, but it may be unlocked by now.
  if (isUnlocked(courseIndex, newestDay)) {
    return "Not unlocked yet on this day";
  }

  return `Locked until ${courseNameHtml(courseIndex - 1)} is finished`;
}

// The course's name, as a link when the course has a web address.
function courseTitleHtml(courseIndex) {
  const { url } = courses[courseIndex];
  const nameHtml = courseNameHtml(courseIndex);

  if (!isWebAddress(url)) {
    return nameHtml;
  }

  return `<a
    class="course__link"
    id="course-link-${courseIndex}"
    href="${escapeHtml(url)}"
  >${nameHtml}</a>`;
}

function hasProof(courseIndex) {
  return isWebAddress(courses[courseIndex].proofUrl);
}

// A link to what came out of a finished course, such as a certificate.
function proofLinkHtml(courseIndex) {
  const { proofUrl, proofText } = courses[courseIndex];

  return `
    <a
      class="proof-link"
      id="proof-link-${courseIndex}"
      href="${escapeHtml(proofUrl)}"
    >
      ${escapeHtml(proofText || "See the finished work")}
      ${icon("next", 20)}
    </a>`;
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
  const proofLink =
    isFinished && hasProof(courseIndex) ? proofLinkHtml(courseIndex) : "";
  const controls = courseControlsHtml(courseIndex, {
    isFinished,
    isOpen,
    wasStudied,
  });

  return `
    <li
      class="course ${lockedClass}"
      style="--course-color: ${courseColor(courseIndex)}"
    >
      <div class="course__heading">
        <span class="course__badge">${badgeContent}</span>
        <h2 class="course__title">${courseTitleHtml(courseIndex)}</h2>
      </div>
      <p class="course__note">${note}</p>
      ${proofLink}
      ${controls}
    </li>`;
}

function renderCourses() {
  byId("courses").innerHTML = courses.map(courseHtml).join("");
}

/* ----------------------------- Calendar ----------------------------- */

// Returns a diagonal stripe for each colour, or a plain colour for just one.
// styles.css shows them softened, in the background and the border of the day.
function calendarDayStyle(colors) {
  if (colors.length === 0) {
    return "";
  }

  const stripeWidth = 100 / colors.length;
  const stripes = colors.map((color, stripeIndex) => {
    const start = stripeWidth * stripeIndex;
    const end = start + stripeWidth;

    return `${color} ${start}% ${end}%`;
  });

  return `--day-colors: linear-gradient(135deg, ${stripes.join(", ")})`;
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
  const dayStyle = calendarDayStyle(studiedCourses.map(courseColor));

  const classNames = ["button", "calendar__day"];
  if (wasStudied) {
    classNames.push("calendar__day--studied");
  }
  if (day === newestDay) {
    classNames.push("calendar__day--newest");
  }
  if (isSelected) {
    classNames.push("calendar__day--selected");
  }

  const isToday = day === dateToDay(new Date());
  const currentAttribute = isToday ? 'aria-current="date"' : "";
  const disabledAttribute = day > newestDay ? "disabled" : "";

  return `
    <button
      id="day-${day}"
      data-day="${day}"
      class="${classNames.join(" ")}"
      style="${dayStyle}"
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

  // Weekdays are numbers from 0 (Sunday) to 6 (Saturday), as in getDay().
  const firstWeekday = settings.weekStartsOn === "sunday" ? 0 : 1;
  const emptyCellsBeforeFirstDay = (firstDate.getDay() - firstWeekday + 7) % 7;

  byId("month-title").textContent = formatDay(firstDay, {
    month: "long",
    year: "numeric",
  });
  byId("next-month").disabled = shownMonth >= monthOf(newestDay);

  const orderedWeekdays = [
    ...WEEKDAYS.slice(firstWeekday),
    ...WEEKDAYS.slice(0, firstWeekday),
  ];
  const weekdaysHtml = orderedWeekdays
    .map(
      (weekday) =>
        `<span class="calendar__weekday" aria-hidden="true">${weekday}</span>`,
    )
    .join("");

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

byId("back-to-newest-day").addEventListener("click", () => {
  selectDay(newestDay);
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

/* ----------------------------- Loading ------------------------------ */

async function loadCourses() {
  const response = await fetch("../shared/courses.json", { cache: "no-store" });

  return response.json();
}

// Formatting a date throws an error when the locale is not written correctly.
function isValidLocale(locale) {
  try {
    return Intl.getCanonicalLocales(locale).length === 1;
  } catch {
    return false;
  }
}

async function loadSettings() {
  const response = await fetch("../shared/settings.json", {
    cache: "no-store",
  });
  const { name, title, goal, timezone, itemName, weekStartsOn, dateLocale } =
    await response.json();

  // With only one of the two words, the page would mix it with "course".
  const hasBothItemNames = Boolean(itemName?.singular && itemName?.plural);

  return {
    name: String(name ?? "").trim(),
    title: String(title ?? "").trim(),
    goal: String(goal ?? "").trim(),
    timezone: String(timezone ?? "").trim(),
    itemName: hasBothItemNames ? itemName : DEFAULT_SETTINGS.itemName,
    weekStartsOn: String(weekStartsOn ?? DEFAULT_SETTINGS.weekStartsOn)
      .trim()
      .toLowerCase(),
    dateLocale: isValidLocale(dateLocale)
      ? dateLocale
      : DEFAULT_SETTINGS.dateLocale,
  };
}

// Without a title or a name, the title in index.html stays as it is.
function showTitle() {
  let title = settings.title;
  if (!title && settings.name) {
    title = `${settings.name}'s daily study checklist`;
  }

  if (!title) {
    return;
  }

  byId("page-title").textContent = title;
  document.title = title;
}

// The card is hidden in index.html, and stays hidden without a goal.
function showGoal() {
  byId("goal-text").textContent = settings.goal;
  byId("goal-card").hidden = settings.goal === "";
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Replaces "course" in the texts that are written in index.html.
function showItemName() {
  const { singular, plural } = settings.itemName;

  byId("progress-card").setAttribute(
    "aria-label",
    `${capitalize(singular)} progress`,
  );
  byId("progress-bar").setAttribute(
    "aria-label",
    `${capitalize(plural)} finished`,
  );
  byId("course-section").setAttribute("aria-label", capitalize(plural));
  byId("calendar-hint-items").textContent = plural;
}

function showLoadingMessage(message) {
  byId("day-label").textContent = message;
}

// Fills "settings" and "courses". Returns whether the page can go on: without
// usable courses it shows a message instead.
async function loadSettingsAndCourses() {
  // If settings.json cannot be loaded, the default settings stay.
  settings = await loadSettings().catch(() => settings);
  showTitle();
  showGoal();
  showItemName();

  courses = await loadCourses().catch(() => []);
  if (courses.length === 0) {
    showLoadingMessage("courses.json could not be loaded");
    return false;
  }

  if (!haveUniqueIds(courses)) {
    showLoadingMessage("Each course in courses.json needs an id of its own");
    return false;
  }

  return true;
}

// index.html starts with this class, which hides everything but the title and
// the message below it. If loading fails, the class stays, so that the page does
// not show empty cards or let anyone change or replace the progress.
function showLoadedPage() {
  document.body.classList.remove("page--not-loaded");
}
