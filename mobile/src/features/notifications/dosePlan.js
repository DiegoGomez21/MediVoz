import { Platform } from "react-native";

import { getProfile, otherPersonOf } from "../../profile/profileStore";
import { formatUnits, unitOf } from "../../utils/format";
import { isScheduledOn } from "../../utils/schedule";

// Alerts keep sounding this long without opening MediVoz.
export const DAYS_AHEAD = 14;
// iOS keeps at most 64 pending notifications and Android 500 alarms per app.
export const MAX_SCHEDULED = Platform.OS === "android" ? 200 : 60;

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function doseBody(reminder, other) {
  const amount = formatUnits(reminder.dose_quantity, unitOf(reminder.medication));
  const dose = other ? `Le toca ${amount}.` : `Toma ${amount}.`;
  return reminder.instructions ? `${dose} ${reminder.instructions}` : dose;
}

/** The alert of one dose, or the one several medicines share. `other` is the person's name when it is not theirs. */
export function alertOf(reminders, other) {
  const [reminder] = reminders;
  if (reminders.length > 1) {
    return {
      reminderId: reminder.id,
      reminderIds: reminders.map((item) => item.id),
      title: other ? `Hora de ${reminders.length} medicinas de ${other}` : `Hora de tus ${reminders.length} medicinas`,
      body: reminders.map((item) => `${item.medication.name}: ${formatUnits(item.dose_quantity, unitOf(item.medication))}.${item.instructions ? ` ${item.instructions}` : ""}`).join("\n")
    };
  }
  return {
    reminderId: reminder.id,
    title: other ? `Hora del ${reminder.medication.name} de ${other}` : `Hora de tu ${reminder.medication.name}`,
    body: doseBody(reminder, other)
  };
}

/**
 * Upcoming dose alerts for the next days, one per hour: twenty medicines at 8:00 ring once. Today's doses already taken or skipped are left out.
 * `handledToday` is a Set of reminder ids whose dose was already recorded today.
 */
export function planDoseNotifications(reminders, handledToday, now = new Date(), days = DAYS_AHEAD, other = otherPersonOf(getProfile())) {
  const today = startOfDay(now);
  const plan = [];
  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const byHour = new Map();
    reminders.forEach((reminder) => {
      if (!reminder.is_active || !isScheduledOn(reminder, day)) return;
      if (offset === 0 && handledToday.has(reminder.id)) return;
      byHour.set(reminder.time_of_day, [...(byHour.get(reminder.time_of_day) ?? []), reminder]);
    });
    byHour.forEach((doses, time) => {
      const [hour, minute] = time.split(":").map(Number);
      const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
      if (date <= now) return;
      plan.push({ date, ...alertOf(doses, other) });
    });
  }
  plan.sort((a, b) => a.date - b.date);
  return plan.slice(0, MAX_SCHEDULED);
}
