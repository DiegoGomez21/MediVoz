import { AppState, Platform } from "react-native";
import * as Notifications from "expo-notifications";

import { onDataChanged } from "../../api/client";
import { getProfile, otherPersonOf, subscribeProfile } from "../../profile/profileStore";
import { getSettings } from "../../settings/settingsStore";
import { formatUnits } from "../../utils/format";
import { speak } from "../voice/voiceService";
import { requestAlarmCall } from "./alarmCall";
import { getReminders, getTodayReminders, markReminderSnoozed, markReminderTaken } from "../reminders/remindersService";

export const CHANNEL_ID = "doses";
export const CATEGORY_ID = "dose";
export const ACTION_TAKE = "take";
export const ACTION_SNOOZE = "snooze";
export const SNOOZE_MINUTES = 10;
export const DAYS_AHEAD = 7;
// iOS keeps at most 64 pending notifications; Android allows more, but a week is enough.
export const MAX_SCHEDULED = 60;
const RESYNC_DELAY_MS = 1000;

function parseIsoDate(text) {
  const [year, month, day] = text.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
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

function doseBody(reminder, other) {
  const amount = formatUnits(reminder.dose_quantity);
  const dose = other ? `Le toca ${amount}.` : `Toma ${amount}.`;
  return reminder.instructions ? `${dose} ${reminder.instructions}` : dose;
}

// La llamada pregunta "¿ya la tomaste?": solo tiene sentido en el celular de quien toma el medicamento.
function callsOnAlarm() {
  return getSettings().alarmCallEnabled && !otherPersonOf(getProfile());
}

/**
 * Upcoming dose alerts for the next days. Today's doses already taken or skipped are left out.
 * `handledToday` is a Set of reminder ids whose dose was already recorded today.
 */
export function planDoseNotifications(reminders, handledToday, now = new Date(), days = DAYS_AHEAD) {
  const today = startOfDay(now);
  const other = otherPersonOf(getProfile());
  const plan = [];
  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    reminders.forEach((reminder) => {
      if (!reminder.is_active || !isScheduledOn(reminder, day)) return;
      if (offset === 0 && handledToday.has(reminder.id)) return;
      const [hour, minute] = reminder.time_of_day.split(":").map(Number);
      const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
      if (date <= now) return;
      plan.push({
        date,
        reminderId: reminder.id,
        title: other ? `Hora del ${reminder.medication.name} de ${other}` : `Hora de tu ${reminder.medication.name}`,
        body: doseBody(reminder, other)
      });
    });
  }
  plan.sort((a, b) => a.date - b.date);
  return plan.slice(0, MAX_SCHEDULED);
}

function isSupported() {
  return Platform.OS !== "web";
}

async function ensureSetup() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Tomas de medicamentos",
      // The enum comes through a re-export the import plugin cannot follow; it exists at runtime.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 250, 400]
    });
  }
  // Both actions open the app so they also work when Android has stopped it.
  await Notifications.setNotificationCategoryAsync(CATEGORY_ID, [
    { identifier: ACTION_TAKE, buttonTitle: "Ya la tomé", options: { opensAppToForeground: true } },
    { identifier: ACTION_SNOOZE, buttonTitle: `Posponer ${SNOOZE_MINUTES} min`, options: { opensAppToForeground: true } }
  ]);
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

function schedule(item, date, snoozed = false) {
  return Notifications.scheduleNotificationAsync({
    content: {
      title: item.title,
      body: item.body,
      sound: true,
      categoryIdentifier: CATEGORY_ID,
      data: snoozed ? { reminderId: item.reminderId, snoozed } : { reminderId: item.reminderId }
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_ID }
  });
}

/**
 * Replaces the planned dose alerts with the current plan. Postponed alerts are kept until
 * their dose is recorded. Returns how many were scheduled.
 */
export async function syncDoseNotifications(now = new Date()) {
  if (!isSupported()) return 0;
  // El familiar solo consulta: su celular no suena con las tomas de otra persona.
  if (getProfile().role === "family") {
    await Notifications.cancelAllScheduledNotificationsAsync();
    return 0;
  }
  if (!(await ensureSetup())) return 0;
  const [reminders, today] = await Promise.all([getReminders(), getTodayReminders()]);
  const handledToday = new Set(today.filter((item) => item.today_status !== "pending").map((item) => item.id));
  const plan = planDoseNotifications(reminders, handledToday, now);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const stale = scheduled.filter(({ content }) => !content.data?.snoozed || handledToday.has(content.data.reminderId));
  await Promise.all(stale.map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  await Promise.all(plan.map((item) => schedule(item, item.date)));
  return plan.length;
}

/**
 * Reads a dose alert aloud, as the original design asks. Only possible while MediVoz is open:
 * with the app closed Android plays the alert sound (a spoken alarm then needs a native build).
 */
export function announceDose(content) {
  if (getSettings().speechEnabled && content.data?.reminderId) {
    speak(`${content.title}. ${content.body}`);
  }
}

/**
 * A dose alert opens the call: the alarm sounds, MediVoz says the dose and the microphone opens
 * so the person can answer "ya me la tomé". With that setting off it only reads the alert aloud.
 */
export function openDose(content) {
  if (!content.data?.reminderId) return;
  if (callsOnAlarm()) {
    requestAlarmCall({ reminderId: content.data.reminderId, text: `${content.title}. ${content.body} ¿Ya la tomaste?` });
  } else {
    announceDose(content);
  }
}

/** Handles a tap on a dose alert and its "Ya la tomé" and "Posponer" buttons. */
export async function handleDoseResponse(response, now = new Date()) {
  const { content } = response.notification.request;
  const reminderId = content.data?.reminderId;
  if (!reminderId) return;
  if (response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
    openDose(content);
  } else if (response.actionIdentifier === ACTION_TAKE) {
    await markReminderTaken(reminderId);
  } else if (response.actionIdentifier === ACTION_SNOOZE) {
    const later = new Date(now.getTime() + SNOOZE_MINUTES * 60000);
    await schedule({ title: content.title, body: content.body, reminderId }, later, true);
    try {
      await markReminderSnoozed(reminderId);
    } catch {
      // The alert is already repeated; losing the adherence count offline is acceptable.
    }
  }
}

/** Starts dose alerts for the app's lifetime; returns a cleanup function. */
export function startDoseNotifications() {
  if (!isSupported()) return () => {};
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => ({
      shouldShowBanner: true,
      shouldShowList: true,
      // With the app open the call plays its own alarm; two sounds at once would cover the voice.
      shouldPlaySound: !(callsOnAlarm() && notification.request.content.data?.reminderId),
      shouldSetBadge: false
    })
  });

  let timer = null;
  // Alerts are a convenience: if the server or the permission fails, the app keeps working.
  const resync = () => {
    clearTimeout(timer);
    timer = setTimeout(() => syncDoseNotifications().catch(() => {}), RESYNC_DELAY_MS);
  };

  const responses = Notifications.addNotificationResponseReceivedListener((response) => {
    handleDoseResponse(response).catch(() => {});
  });
  const arrivals = Notifications.addNotificationReceivedListener((notification) => openDose(notification.request.content));
  const stopListeningData = onDataChanged(resync);
  // Otra persona elegida: sus alarmas reemplazan a las anteriores.
  const stopListeningProfile = subscribeProfile(resync);
  // Coming back to the app refills the week ahead.
  const appState = AppState.addEventListener("change", (state) => state === "active" && resync());
  syncDoseNotifications().catch(() => {});

  return () => {
    clearTimeout(timer);
    responses.remove();
    arrivals.remove();
    stopListeningData();
    stopListeningProfile();
    appState.remove();
  };
}
