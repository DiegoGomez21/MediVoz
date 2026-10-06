import { deleteRequest, getJson, patchJson, postJson } from "../../api/client";

export function getTodayReminders() {
  return getJson("/reminders/today");
}

export function createReminder(reminder) {
  return postJson("/reminders", reminder);
}

export function markReminderTaken(reminderId) {
  return postJson(`/reminders/${reminderId}/taken`);
}

export function updateReminder(reminderId, reminder) {
  return patchJson(`/reminders/${reminderId}`, reminder);
}

export function deleteReminder(reminderId) {
  return deleteRequest(`/reminders/${reminderId}`);
}
