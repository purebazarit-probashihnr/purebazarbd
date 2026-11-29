function cutoffDateErrors(cycleCount, cutoffDates) {
  const count = Number(cycleCount);
  if (cutoffDates.length === 0) return [];

  const errors = Array.from({ length: count }, (_, index) => {
    const date = cutoffDates[index];
    if (!Number.isInteger(date) || date < 1 || date > 31) {
      return 'Enter a whole cut-off day from 1 to 31.';
    }
    if (index > 0 && date <= cutoffDates[index - 1]) {
      return 'Each cut-off date must be greater than the previous date.';
    }
    return '';
  });
  if (cutoffDates.length > count && count > 0) {
    errors[count - 1] = 'Enter exactly one cut-off date for each cycle.';
  }
  return errors;
}

function settlementPeriods(cycleCount, cutoffDates, monthDays = 31) {
  if (cutoffDateErrors(cycleCount, cutoffDates).some(Boolean)) return [];
  return cutoffDates.map((startDay, index) => ({
    cycle: index + 1,
    startDay,
    endDay: Math.min(cutoffDates[index + 1] - 1 || monthDays, monthDays),
  }));
}

module.exports = { cutoffDateErrors, settlementPeriods };
