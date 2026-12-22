/*
  Only what the view-only site adds: finding the newest progress file and showing
  it without controls. ../shared/script.js is loaded first and has the rest.
  Here "newestDay" is the day in the name of the newest progress file.
*/

const MAX_DAYS_BACK = 90;

/* ----------------- Parts that shared/script.js calls ---------------- */

function newestDayLabel() {
  if (settings.timezone) {
    return `Latest update · ${settings.timezone} timezone`;
  }

  return "Latest update";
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

function courseControlsHtml(courseIndex, { isFinished, isOpen, wasStudied }) {
  // The link to the proof takes the place of the status. The calendar still
  // shows whether the day was studied.
  if (isFinished && hasProof(courseIndex)) {
    return "";
  }

  return isOpen ? studyStatusHtml(wasStudied) : "";
}

/* ------------------------------- Loading -------------------------------
  A static site cannot list its files, so this asks for one file name per
  day, newest first, until a file exists. It starts at tomorrow because the
  file may have been exported in a time zone that is ahead of the visitor's.
*/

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

async function start() {
  showLoadingMessage("Loading progress…");

  const canGoOn = await loadSettingsAndCourses();
  if (!canGoOn) {
    return;
  }

  const latestFile = await findLatestProgress().catch(() => null);
  if (!latestFile) {
    showLoadingMessage("No progress file found");
    return;
  }

  try {
    progress = progressFromFile(withCourseIds(latestFile.progress));
  } catch {
    showLoadingMessage("The newest progress file could not be read");
    return;
  }

  newestDay = latestFile.day;

  selectDay(newestDay);
  showLoadedPage();
}

start();
