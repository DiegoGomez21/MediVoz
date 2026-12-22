import { deleteRequest, getJson, patchJson, postJson } from "../../api/client";

// `profileId` nombra a otra persona que no es la elegida en la app: el cuidador ve y registra las tomas de varias.
const forPerson = (profileId) => (profileId ? [profileId] : []);
const postFor = (path, profileId) => (profileId ? postJson(path, undefined, profileId) : postJson(path));

export function getTodayReminders(profileId) {
  return getJson("/reminders/today", ...forPerson(profileId));
}

export function getReminders(profileId) {
  return getJson("/reminders", ...forPerson(profileId));
}

export function getAdherence(days = 7) {
  return getJson(`/reminders/adherence?days=${days}`);
}

export function markReminderTaken(reminderId, profileId) {
  return postFor(`/reminders/${reminderId}/taken`, profileId);
}

export function markReminderSkipped(reminderId, profileId) {
  return postFor(`/reminders/${reminderId}/skipped`, profileId);
}

export function markReminderSnoozed(reminderId, profileId) {
  return postFor(`/reminders/${reminderId}/snoozed`, profileId);
}

export function undoReminderDose(reminderId, profileId) {
  return deleteRequest(`/reminders/${reminderId}/today`, ...forPerson(profileId));
}

export function updateReminder(reminderId, reminder) {
  return patchJson(`/reminders/${reminderId}`, reminder);
}
