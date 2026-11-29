const DAY_MS = 24 * 60 * 60 * 1000;

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function utcDate(value) {
  if (value instanceof Date) {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  }
  return new Date(`${value}T00:00:00.000Z`);
}

function cutoffInMonth(year, month, day) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay)));
}

function normalizeScheduleHistory(history, fallbackSchedule) {
  if (Array.isArray(history) && history.length) {
    return history
      .map((entry) => ({
        cyclePerMonth: Number(entry.cyclePerMonth || entry.vendorSettlementCyclePerMonth || entry.cutoffDates?.length || 1),
        cutoffDates: [...(entry.cutoffDates || entry.vendorPayoutCutoffDates || [])].map(Number),
        effectiveFrom: entry.effectiveFrom ? utcDate(entry.effectiveFrom) : null,
      }))
      .sort((left, right) => (
        (left.effectiveFrom?.getTime() ?? -Infinity) - (right.effectiveFrom?.getTime() ?? -Infinity)
      ));
  }
  return [{
    cyclePerMonth: Number(fallbackSchedule.cyclePerMonth || fallbackSchedule.vendorSettlementCyclePerMonth || fallbackSchedule.cutoffDates?.length || 1),
    cutoffDates: [...(fallbackSchedule.cutoffDates || fallbackSchedule.vendorPayoutCutoffDates || [])].map(Number),
    effectiveFrom: null,
  }];
}

function scheduleForDate(history, date) {
  const key = utcDate(date).getTime();
  let schedule = null;
  history.forEach((entry) => {
    if (!entry.effectiveFrom || entry.effectiveFrom.getTime() <= key) schedule = entry;
  });
  return schedule;
}

function boundaryDatesBetween(startDate, endDate, history, fallbackSchedule = {}) {
  const schedules = normalizeScheduleHistory(history, fallbackSchedule);
  const transitions = new Set(schedules
    .filter((entry) => entry.effectiveFrom)
    .map((entry) => isoDate(entry.effectiveFrom)));
  const boundaries = [];
  for (let date = utcDate(startDate); date <= utcDate(endDate); date = new Date(date.getTime() + DAY_MS)) {
    const key = isoDate(date);
    if (transitions.has(key)) {
      boundaries.push(date);
      continue;
    }
    const schedule = scheduleForDate(schedules, date);
    if (schedule?.cutoffDates.some((day) => cutoffInMonth(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      day,
    ).getTime() === date.getTime())) {
      boundaries.push(date);
    }
  }
  return boundaries;
}

function nextCutoffAfter(history, fallbackSchedule, afterDate) {
  const start = utcDate(afterDate);
  const end = new Date(start.getTime() + 62 * DAY_MS);
  const schedules = normalizeScheduleHistory(history, fallbackSchedule);
  for (let date = new Date(start.getTime() + DAY_MS); date <= end; date = new Date(date.getTime() + DAY_MS)) {
    const schedule = scheduleForDate(schedules, date);
    if (schedule?.cutoffDates.some((day) => cutoffInMonth(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      day,
    ).getTime() === date.getTime())) {
      return date;
    }
  }
  return null;
}

function scheduleHistoryWithChange(history, oldSchedule, newSchedule, today) {
  const schedules = normalizeScheduleHistory(history, oldSchedule);
  const currentDay = utcDate(today);
  const activeHistory = schedules.filter((entry) => (
    !entry.effectiveFrom || entry.effectiveFrom.getTime() <= currentDay.getTime()
  ));
  const activeSchedule = scheduleForDate(activeHistory, currentDay) || normalizeScheduleHistory([], oldSchedule)[0];
  const effectiveFrom = nextCutoffAfter(activeHistory, activeSchedule, currentDay);

  if (!effectiveFrom) {
    return [{
      cyclePerMonth: newSchedule.cyclePerMonth,
      cutoffDates: [...newSchedule.cutoffDates],
    }];
  }

  return [
    ...activeHistory.map((entry) => ({
      cyclePerMonth: entry.cyclePerMonth,
      cutoffDates: [...entry.cutoffDates],
      ...(entry.effectiveFrom ? { effectiveFrom: entry.effectiveFrom } : {}),
    })),
    {
      cyclePerMonth: newSchedule.cyclePerMonth,
      cutoffDates: [...newSchedule.cutoffDates],
      effectiveFrom,
    },
  ];
}

module.exports = {
  boundaryDatesBetween,
  cutoffInMonth,
  nextCutoffAfter,
  normalizeScheduleHistory,
  scheduleForDate,
  scheduleHistoryWithChange,
};
