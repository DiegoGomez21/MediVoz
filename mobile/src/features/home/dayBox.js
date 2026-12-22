import { MOMENTS, momentOf } from "../../utils/moments";

export function isPending(reminder) {
  return (reminder.today_status ?? "pending") === "pending";
}

/**
 * El día como un pastillero: un compartimiento por momento con sus tomas.
 * Quedan abiertas (con botones) las tomas cuya hora ya llegó y la siguiente; las demás esperan.
 */
export function dayBox(reminders, now) {
  const pending = reminders.filter(isPending).sort((a, b) => a.time_of_day.localeCompare(b.time_of_day));
  const nextTime = pending[0]?.time_of_day;

  return MOMENTS.map((moment) => {
    const own = reminders.filter((reminder) => momentOf(reminder.time_of_day) === moment.key);
    const waiting = pending.filter((reminder) => momentOf(reminder.time_of_day) === moment.key);
    const times = [...new Set(waiting.map((reminder) => reminder.time_of_day))];
    const groups = times.map((time) => ({ time, reminders: waiting.filter((reminder) => reminder.time_of_day === time) }));
    const isOpen = (group) => group.time <= now || group.time === nextTime;
    return {
      ...moment,
      isEmpty: own.length === 0,
      done: own.filter((reminder) => !isPending(reminder)),
      open: groups.filter(isOpen),
      later: groups.filter((group) => !isOpen(group))
    };
  });
}
