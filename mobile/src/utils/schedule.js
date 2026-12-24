function parseIsoDate(text) {
  const [year, month, day] = text.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// Same rule as Reminder.is_scheduled_on in the backend.
export function isScheduledOn(reminder, day) {
  const start = reminder.start_date ? parseIsoDate(reminder.start_date) : null;
  if (start && day < start) return false;
  if (reminder.end_date && day > parseIsoDate(reminder.end_date)) return false;
  if (reminder.interval_days) {
    const elapsed = Math.round((day - (start ?? day)) / 86400000);
    return elapsed % reminder.interval_days === 0;
  }
  const isoWeekday = day.getDay() || 7;
  return reminder.days_of_week.includes(isoWeekday);
}
