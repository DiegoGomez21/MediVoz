import { deleteRequest, getJson, patchJson, postJson } from "../../api/client";

export function getTodayReminders() {
  return getJson("/reminders/today");
}

export function getReminders() {
  return getJson("/reminders");
}

export function getAdherence(days = 7) {
  return getJson(`/reminders/adherence?days=${days}`);
}

export function createReminder(reminder) {
  return postJson("/reminders", reminder);
}

export function markReminderTaken(reminderId) {
  return postJson(`/reminders/${reminderId}/taken`);
}

export function markReminderSkipped(reminderId) {
  return postJson(`/reminders/${reminderId}/skipped`);
}

export function markReminderSnoozed(reminderId) {
  return postJson(`/reminders/${reminderId}/snoozed`);
}

export function undoReminderDose(reminderId) {
  return deleteRequest(`/reminders/${reminderId}/today`);
}

export function updateReminder(reminderId, reminder) {
  return patchJson(`/reminders/${reminderId}`, reminder);
}

export function deleteReminder(reminderId) {
  return deleteRequest(`/reminders/${reminderId}`);
}
