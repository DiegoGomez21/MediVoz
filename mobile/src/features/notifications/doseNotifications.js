import { AppState, Platform } from "react-native";
import * as Notifications from "expo-notifications";

import { onDataChanged } from "../../api/client";
import { getProfile, otherPersonOf, subscribeProfile } from "../../profile/profileStore";
import { getSettings } from "../../settings/settingsStore";
import { formatUnits, unitOf } from "../../utils/format";
import { isScheduledOn } from "../../utils/schedule";
import { getPeople } from "../profiles/profilesService";
import { speak } from "../voice/voiceService";
import { showToast } from "../../feedback/toastStore";
import { doseIdsOf, requestAlarmCall } from "./alarmCall";
import { getReminders, getTodayReminders, markReminderSnoozed, markReminderTaken } from "../reminders/remindersService";

// Android never changes the sound of a channel that exists: a new sound needs a new id.
export const CHANNEL_ID = "dose-alarm";
const OLD_CHANNEL_ID = "doses";
// Seven rounds of the alarm (17 s): the phone may be in another room.
const ALARM_SOUND = "dose_alarm.wav";
export const CATEGORY_ID = "dose";
const SHARED_CATEGORY_ID = "doses";
export const ACTION_TAKE = "take";
export const ACTION_SNOOZE = "snooze";
export const SNOOZE_MINUTES = 10;
// Alerts keep sounding this long without opening MediVoz.
export const DAYS_AHEAD = 14;
// iOS keeps at most 64 pending notifications and Android 500 alarms per app.
export const MAX_SCHEDULED = Platform.OS === "android" ? 200 : 60;
export const TEST_ALERT_SECONDS = 15;
const RESYNC_DELAY_MS = 1000;

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function doseBody(reminder, other) {
  const amount = formatUnits(reminder.dose_quantity, unitOf(reminder.medication));
  const dose = other ? `Le toca ${amount}.` : `Toma ${amount}.`;
  return reminder.instructions ? `${dose} ${reminder.instructions}` : dose;
}

function alertOf(reminders, other) {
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

// La llamada pregunta "¿ya la tomaste?": solo tiene sentido en el celular de quien toma el medicamento.
// Un cuidador también puede tener sus propias medicinas: la llamada es con quien está elegido en la app.
function callsOnAlarm({ profileId } = {}) {
  const profile = getProfile();
  return getSettings().alarmCallEnabled && !otherPersonOf(profile) && (!profileId || profileId === profile.profileId);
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

function isSupported() {
  return Platform.OS !== "web";
}

async function ensureSetup() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Alarma de medicinas",
      // The enum comes through a re-export the import plugin cannot follow; it exists at runtime.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 250, 400, 800, 400, 250, 400],
      sound: ALARM_SOUND,
      // Sounds with the alarm volume, also when the phone is on silent (with modules/dose-alarm, in the installed app).
      // eslint-disable-next-line import/namespace
      audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM, contentType: Notifications.AndroidAudioContentType.SONIFICATION }
    });
    await Notifications.deleteNotificationChannelAsync(OLD_CHANNEL_ID);
  }
  // Both actions open the app so they also work when Android has stopped it.
  await Promise.all([[CATEGORY_ID, "Ya la tomé"], [SHARED_CATEGORY_ID, "Ya las tomé"]].map(([category, buttonTitle]) => Notifications.setNotificationCategoryAsync(category, [
    { identifier: ACTION_TAKE, buttonTitle, options: { opensAppToForeground: true } },
    { identifier: ACTION_SNOOZE, buttonTitle: `Posponer ${SNOOZE_MINUTES} min`, options: { opensAppToForeground: true } }
  ])));
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

function schedule({ title, body, ...data }, date) {
  return Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: ALARM_SOUND,
      // iPhone: la hora de una medicina suena aunque esté puesto un modo de concentración.
      interruptionLevel: "timeSensitive",
      // The test alarm has no dose to record or postpone.
      ...(data.test ? {} : { categoryIdentifier: data.reminderIds ? SHARED_CATEGORY_ID : CATEGORY_ID }),
      // `at` tells one planned alert from another, so an update only touches what changed.
      data: { ...data, at: date.getTime() }
    },
    // "alarmClock": Android wakes the phone at that minute, as its own clock does; battery saving cannot delay it.
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_ID, delivery: "alarmClock" }
  });
}

/** Today's doses already recorded and the alerts of one person; without `person`, of whoever is chosen in the app. */
async function planFor(person, now) {
  const [reminders, today] = await Promise.all([getReminders(person?.id), getTodayReminders(person?.id)]);
  const handled = today.filter((item) => item.today_status !== "pending").map((item) => item.id);
  const plan = planDoseNotifications(reminders, new Set(handled), now, DAYS_AHEAD, person ? (person.role === "patient" ? "" : person.name) : undefined);
  // Recording the dose from the alert must reach the right person, whoever is open in the app.
  return { handled, plan: person ? plan.map(({ date, ...alert }) => ({ date, alert: { ...alert, profileId: person.id } })) : plan.map(({ date, ...alert }) => ({ date, alert })) };
}

let replacing = Promise.resolve();
let lastAnswer = null;

function keyOf({ title, body, profileId, ...alert }, at) {
  return JSON.stringify([title, body, doseIdsOf(alert), profileId ?? null, at]);
}

async function replaceAlerts(plan, handledToday) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const wanted = new Map(plan.map((item) => [keyOf(item.alert, item.date.getTime()), item]));
  const stale = scheduled.filter(({ content }) => {
    const data = content.data ?? {};
    if (data.test) return false;
    if (data.snoozed) return doseIdsOf(data).every((id) => handledToday.has(id));
    // Already planned and unchanged: it stays, and is not scheduled again.
    return !wanted.delete(keyOf({ title: content.title, body: content.body, ...data }, data.at));
  });
  await Promise.all(stale.map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  await Promise.all([...wanted.values()].map((item) => schedule(item.alert, item.date)));
}

/**
 * Replaces the planned dose alerts with the current plan. Postponed alerts are kept until
 * their dose is recorded. Returns how many were scheduled.
 */
export async function syncDoseNotifications(now = new Date()) {
  if (!isSupported()) return 0;
  const { role } = getProfile();
  // El familiar solo consulta: su celular no suena con las tomas de otra persona. Tampoco uno desconectado.
  if (!role || role === "family") {
    await Notifications.cancelAllScheduledNotificationsAsync();
    return 0;
  }
  if (!(await ensureSetup())) return 0;
  // El cuidador recibe las alarmas de todas las personas que cuida, no solo de la que abrió de último.
  const people = role === "caregiver" ? (await getPeople()).filter((person) => person.role !== "family") : [undefined];
  const plans = await Promise.all(people.map((person) => planFor(person, now)));
  const handledToday = new Set(plans.flatMap((item) => item.handled));
  const plan = plans.flatMap((item) => item.plan).sort((a, b) => a.date - b.date).slice(0, MAX_SCHEDULED);
  // Opening the app updates twice at once; taking turns keeps each dose from sounding twice.
  const turn = replacing.then(() => replaceAlerts(plan, handledToday));
  replacing = turn.catch(() => {});
  await turn;
  return plan.length;
}

/**
 * Reads a dose alert aloud, as the original design asks. Only possible while MediVoz is open:
 * with the app closed the phone plays the alarm sound of the alert.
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
  if (callsOnAlarm(content.data)) {
    requestAlarmCall({
      reminderId: content.data.reminderId,
      ...(content.data.reminderIds ? { reminderIds: content.data.reminderIds } : {}),
      title: content.title,
      body: content.body,
      text: `${content.title}. ${content.body} ¿Ya ${content.data.reminderIds ? "las" : "la"} tomaste?`
    });
  } else {
    announceDose(content);
  }
}

/** Repeats an alert ten minutes from now and records it. */
async function snoozeAlert(alert, now) {
  await schedule({ ...alert, snoozed: true }, new Date(now.getTime() + SNOOZE_MINUTES * 60000));
  try {
    await Promise.all(doseIdsOf(alert).map((id) => markReminderSnoozed(id, alert.profileId)));
  } catch {
    // The alert is already repeated; losing the adherence count offline is acceptable.
  }
}

/** Only a phone can alert again later; the web version has no alarms. */
export function canSnooze() {
  return isSupported();
}

/** A real alarm in a few seconds, to hear it with the phone locked. False when the person denied the alerts. */
export async function scheduleTestAlert(now = new Date()) {
  if (!(await ensureSetup())) return false;
  await schedule({ title: "Prueba de la alarma", body: "Así te avisará MediVoz cuando te toque una medicina.", test: true }, new Date(now.getTime() + TEST_ALERT_SECONDS * 1000));
  return true;
}

/** "En 10 minutos" from the app. Returns false when the person denied the alerts, so nobody waits for one in vain. */
export async function snoozeDoses(reminders, now = new Date()) {
  const other = otherPersonOf(getProfile());
  return snoozeAlarm({ ...alertOf(reminders, other), ...(other ? { profileId: getProfile().profileId } : {}) }, now);
}

/** The same for an alarm already on screen: { reminderId, reminderIds, title, body }. */
export async function snoozeAlarm({ reminderId, reminderIds, title, body, profileId }, now = new Date()) {
  if (!(await ensureSetup())) return false;
  await snoozeAlert({ title, body, reminderId, ...(reminderIds ? { reminderIds } : {}), ...(profileId ? { profileId } : {}) }, now);
  return true;
}

/** Handles a tap on a dose alert and its "Ya la tomé" and "Posponer" buttons. */
export async function handleDoseResponse(response, now = new Date()) {
  const { content } = response.notification.request;
  const { reminderId, reminderIds, profileId } = content.data ?? {};
  if (!reminderId) return;
  if (response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
    openDose(content);
  } else if (response.actionIdentifier === ACTION_TAKE) {
    await Promise.all(doseIdsOf(content.data).map((id) => markReminderTaken(id, profileId)));
  } else if (response.actionIdentifier === ACTION_SNOOZE) {
    await snoozeAlert({ title: content.title, body: content.body, reminderId, ...(reminderIds ? { reminderIds } : {}), ...(profileId ? { profileId } : {}) }, now);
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
      shouldPlaySound: !(notification.request.content.data?.reminderId && callsOnAlarm(notification.request.content.data)),
      shouldSetBadge: false
    })
  });

  let timer = null;
  // Alerts are a convenience: if the server or the permission fails, the app keeps working.
  const resync = () => {
    clearTimeout(timer);
    timer = setTimeout(() => syncDoseNotifications().catch(() => {}), RESYNC_DELAY_MS);
  };

  const respond = (response) => {
    // Forgotten at once: opening the app again must not answer the same alert again.
    Notifications.clearLastNotificationResponse();
    const answer = `${response.notification.request.identifier}/${response.actionIdentifier}`;
    if (answer === lastAnswer) return;
    lastAnswer = answer;
    const isTake = response.actionIdentifier === ACTION_TAKE;
    handleDoseResponse(response)
      .then(() => isTake && showToast({ message: "Toma registrada", tone: "success" }))
      .catch(() => isTake && showToast({ message: "No pudimos guardar la toma. Regístrala en Hoy.", tone: "danger" }));
  };
  const responses = Notifications.addNotificationResponseReceivedListener(respond);
  // With the app closed by Android the listener arrives late: the answer that opened it is read here.
  const opening = Notifications.getLastNotificationResponse();
  if (opening) respond(opening);
  const arrivals = Notifications.addNotificationReceivedListener((notification) => openDose(notification.request.content));
  const stopListeningData = onDataChanged(resync);
  // Otra persona elegida: sus alarmas reemplazan a las anteriores.
  const stopListeningProfile = subscribeProfile(resync);
  // Coming back to the app refills the days ahead.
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
