import { getJson, patchJson } from "../../api/client";
import { isConnectionError, readSaved, readThrough, SHORT_TIMEOUT_MS } from "../../api/offline";
import { getProfile } from "../../profile/profileStore";
import { getSettings } from "../../settings/settingsStore";
import { isScheduledOn } from "../../utils/schedule";
import { recordDose, sendPendingDoses, withPendingDoses } from "./pendingDoses";

// `profileId` nombra a otra persona que no es la elegida en la app: el cuidador ve y registra las tomas de varias.
const chosen = () => getProfile().profileId;
const isFromToday = (entry) => new Date(entry.savedAt).toDateString() === new Date().toDateString();

/** El día guardado; si es de ayer, el de hoy se arma con los horarios guardados. */
async function savedToday(profileId) {
  const [today, all] = await Promise.all([readSaved("/reminders/today", profileId), readSaved("/reminders", profileId)]);
  if (today && isFromToday(today)) {
    return today;
  }
  return all && {
    savedAt: all.savedAt,
    data: all.data
      .filter((reminder) => reminder.is_active && isScheduledOn(reminder, new Date(new Date().setHours(0, 0, 0, 0))))
      .sort((first, second) => first.time_of_day.localeCompare(second.time_of_day))
      .map((reminder) => ({ ...reminder, today_status: "pending", today_logged_at: null }))
  };
}

/** Los horarios quedan guardados una vez al día aunque ninguna pantalla los pida: sin ellos no hay "mañana" sin internet. */
async function keepSchedules(profileId) {
  const all = await readSaved("/reminders", profileId);
  if (getSettings().offlineEnabled && !(all && isFromToday(all))) {
    await getReminders(profileId);
  }
}

export async function getTodayReminders(profileId = chosen()) {
  await sendPendingDoses();
  const today = await readThrough("/reminders/today", profileId, (timeoutMs) => getJson("/reminders/today", profileId, timeoutMs), () => savedToday(profileId));
  void keepSchedules(profileId).catch(() => {});
  return withPendingDoses(today, profileId);
}

export function getReminders(profileId = chosen()) {
  return readThrough("/reminders", profileId, (timeoutMs) => getJson("/reminders", profileId, timeoutMs));
}

/** Null sin internet: la semana cambia con cada toma y una copia vieja engañaría. */
export async function getAdherence(days = 7) {
  const { offlineEnabled } = getSettings();
  try {
    return await getJson(`/reminders/adherence?days=${days}`, undefined, offlineEnabled ? SHORT_TIMEOUT_MS : undefined);
  } catch (error) {
    if (offlineEnabled && isConnectionError(error)) {
      return null;
    }
    throw error;
  }
}

export function markReminderTaken(reminderId, profileId = chosen()) {
  return recordDose("taken", reminderId, profileId);
}

export function markReminderSkipped(reminderId, profileId = chosen()) {
  return recordDose("skipped", reminderId, profileId);
}

export function markReminderSnoozed(reminderId, profileId = chosen()) {
  return recordDose("snoozed", reminderId, profileId);
}

export function undoReminderDose(reminderId, profileId = chosen()) {
  return recordDose("undo", reminderId, profileId);
}

export function updateReminder(reminderId, reminder) {
  return patchJson(`/reminders/${reminderId}`, reminder);
}
