import * as Notifications from "expo-notifications";

import { postJson } from "../../api/client";
import { forgetProfile, setProfile } from "../../profile/profileStore";
import { updateSetting } from "../../settings/settingsStore";
import { clearToastSilently, getToast } from "../../feedback/toastStore";
import { speak } from "../voice/voiceService";
import { doseIdsOf, onAlarmCall } from "./alarmCall";
import {
  ACTION_SNOOZE,
  ACTION_TAKE,
  CHANNEL_ID,
  announceDose,
  handleDoseResponse,
  openDose,
  scheduleTestAlert,
  snoozeAlarm,
  snoozeDoses,
  startDoseNotifications,
  syncDoseNotifications
} from "./doseNotifications";
import { DAYS_AHEAD, planDoseNotifications } from "./dosePlan";

jest.unmock("./doseNotifications");

jest.mock("../voice/voiceService", () => ({ speak: jest.fn() }));

jest.mock("expo-notifications", () => ({
  AndroidImportance: { MAX: 5 },
  AndroidAudioUsage: { ALARM: 4 },
  AndroidAudioContentType: { SONIFICATION: 4 },
  deleteNotificationChannelAsync: jest.fn(() => Promise.resolve()),
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
  SchedulableTriggerInputTypes: { DATE: "date" },
  setNotificationChannelAsync: jest.fn(() => Promise.resolve()),
  setNotificationCategoryAsync: jest.fn(() => Promise.resolve()),
  getPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  getAllScheduledNotificationsAsync: jest.fn(() => Promise.resolve([])),
  cancelScheduledNotificationAsync: jest.fn(() => Promise.resolve()),
  cancelAllScheduledNotificationsAsync: jest.fn(() => Promise.resolve()),
  scheduleNotificationAsync: jest.fn(() => Promise.resolve("id")),
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn()
}));

jest.mock("../../api/client", () => ({
  ...jest.requireActual("../../api/client"),
  getJson: jest.fn(),
  postJson: jest.fn(() => Promise.resolve({}))
}));

const { getJson } = require("../../api/client");

// Thursday 2026-12-17, 09:00 local time.
const NOW = new Date(2026, 11, 17, 9, 0);

function reminder(overrides) {
  return {
    id: 1,
    time_of_day: "08:00",
    days_of_week: [1, 2, 3, 4, 5, 6, 7],
    dose_quantity: 1,
    instructions: null,
    is_active: true,
    start_date: null,
    end_date: null,
    interval_days: null,
    medication: { name: "Losartán" },
    ...overrides
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  Notifications.getAllScheduledNotificationsAsync.mockImplementation(() => Promise.resolve([]));
  setProfile("patient", { id: 1, name: "Diego", role: "patient" });
});

test("plans one alert per dose for the next days, skipping times already past", () => {
  const plan = planDoseNotifications([reminder({ time_of_day: "08:00" }), reminder({ id: 2, time_of_day: "20:00" })], new Set(), NOW, 2);

  expect(plan.map((item) => [item.reminderId, item.date.getDate(), item.date.getHours()])).toEqual([
    [2, 17, 20],
    [1, 18, 8],
    [2, 18, 20]
  ]);
  expect(plan[0]).toMatchObject({ title: "Hora de tu Losartán", body: "Toma 1 unidad." });
});

test("medicines of the same hour share one alarm", async () => {
  const same = [
    reminder({ id: 1, time_of_day: "20:00" }),
    reminder({ id: 2, time_of_day: "20:00", medication: { name: "Metformina" }, instructions: "Con comida" }),
    reminder({ id: 3, time_of_day: "21:00", medication: { name: "Omeprazol" } })
  ];

  expect(planDoseNotifications(same, new Set(), NOW, 1)).toEqual([
    expect.objectContaining({ reminderId: 1, reminderIds: [1, 2], title: "Hora de tus 2 medicinas", body: "Losartán: 1 unidad.\nMetformina: 1 unidad. Con comida" }),
    expect.objectContaining({ reminderId: 3, title: "Hora de tu Omeprazol" })
  ]);
  // One already taken: the alarm only names what is left.
  expect(planDoseNotifications(same, new Set([1]), NOW, 1)[0]).toMatchObject({ reminderId: 2, title: "Hora de tu Metformina" });
  expect(planDoseNotifications(same, new Set(), NOW, 1, "José")[0].title).toBe("Hora de 2 medicinas de José");
});

test("the buttons of a shared alarm answer for all its medicines", async () => {
  const shared = (actionIdentifier) => ({
    actionIdentifier,
    notification: { request: { content: { title: "Hora de tus 2 medicinas", body: "Losartán: 1 unidad.\nMetformina: 1 unidad.", data: { reminderId: 4, reminderIds: [4, 5] } } } }
  });

  await handleDoseResponse(shared(ACTION_TAKE), NOW);
  expect(postJson.mock.calls.map(([path]) => path)).toEqual(["/reminders/4/taken", "/reminders/5/taken"]);

  postJson.mockClear();
  await handleDoseResponse(shared(ACTION_SNOOZE), NOW);
  expect(postJson.mock.calls.map(([path]) => path)).toEqual(["/reminders/4/snoozed", "/reminders/5/snoozed"]);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.scheduleNotificationAsync.mock.calls[0][0].content.data).toMatchObject({ reminderIds: [4, 5], snoozed: true });
});

test("postponing a shared alarm repeats only the medicines still to take", async () => {
  const names = { 4: "Losartán", 5: "Metformina", 6: "Omeprazol" };
  const today = (...statuses) => getJson.mockImplementation(async () => statuses.map((today_status, index) => ({ ...reminder({ id: index + 4, medication: { name: names[index + 4] } }), today_status })));
  const alarm = { reminderId: 4, reminderIds: [4, 5, 6], title: "Hora de 3 medicinas de José", body: "...", profileId: 2 };
  const repeated = () => Notifications.scheduleNotificationAsync.mock.calls.at(-1)[0].content;

  today("taken", "pending", "pending");
  expect(await snoozeAlarm(alarm, NOW)).toBe(true);
  expect(repeated()).toMatchObject({ title: "Hora de 2 medicinas de José", data: { reminderIds: [5, 6], profileId: 2, snoozed: true } });
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("id");
  expect(postJson.mock.calls.map(([path]) => path)).toEqual(["/reminders/5/snoozed", "/reminders/6/snoozed"]);

  today("taken", "skipped", "pending");
  await snoozeAlarm(alarm, NOW);
  expect(repeated()).toMatchObject({ title: "Hora del Omeprazol de José", data: { reminderId: 6, profileId: 2 } });

  // Nothing left: the repeated alarm is withdrawn and no other takes its place.
  jest.clearAllMocks();
  today("taken", "taken", "taken");
  await snoozeAlarm(alarm, NOW);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
  expect(postJson).not.toHaveBeenCalled();

  // Without the day's doses, all of them ring again.
  jest.clearAllMocks();
  getJson.mockRejectedValue(new Error("offline"));
  await snoozeAlarm(alarm, NOW);
  expect(repeated().data.reminderIds).toEqual([4, 5, 6]);
  expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
});

test("respects end date, weekdays, every-N-days and paused reminders", () => {
  const plan = planDoseNotifications(
    [
      reminder({ id: 1, time_of_day: "21:00", end_date: "2026-12-18" }),
      reminder({ id: 2, time_of_day: "21:00", days_of_week: [6] }),
      reminder({ id: 3, time_of_day: "21:00", interval_days: 3, start_date: "2026-12-17" }),
      reminder({ id: 4, time_of_day: "21:00", is_active: false })
    ],
    new Set(),
    NOW,
    7
  );

  const days = (id) => plan.filter((item) => doseIdsOf(item).includes(id)).map((item) => item.date.getDate());
  expect(days(1)).toEqual([17, 18]);
  expect(days(2)).toEqual([19]);
  expect(days(3)).toEqual([17, 20, 23]);
  expect(days(4)).toEqual([]);
});

test("leaves out today's dose already taken but keeps tomorrow's", () => {
  const plan = planDoseNotifications([reminder({ time_of_day: "21:00", instructions: "Con comida" })], new Set([1]), NOW, 2);

  expect(plan).toHaveLength(1);
  expect(plan[0].date.getDate()).toBe(18);
  expect(plan[0].body).toBe("Toma 1 unidad. Con comida");
});

test("sync replaces the scheduled alerts with the plan from the server", async () => {
  getJson.mockImplementation((path) =>
    Promise.resolve(path === "/reminders" ? [reminder({ time_of_day: "21:00" })] : [{ id: 1, today_status: "pending" }])
  );

  Notifications.getAllScheduledNotificationsAsync.mockResolvedValueOnce([
    { identifier: "old", content: { data: { reminderId: 1 } } },
    { identifier: "snoozed", content: { data: { reminderId: 1, snoozed: true } } }
  ]);

  const count = await syncDoseNotifications(NOW);

  expect(count).toBe(DAYS_AHEAD);
  // The postponed alert survives: "Posponer" opens the app, which triggers a sync.
  expect(Notifications.cancelScheduledNotificationAsync.mock.calls).toEqual([["old"]]);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(DAYS_AHEAD);
  expect(Notifications.scheduleNotificationAsync.mock.calls[0][0]).toMatchObject({
    content: { categoryIdentifier: "dose", sound: "dose_alarm.wav", data: { reminderId: 1 } },
    // Only this delivery wakes a phone with the screen off at the exact minute.
    trigger: { type: "date", channelId: CHANNEL_ID, delivery: "alarmClock" }
  });
});

test("sync leaves alone the alerts that did not change", async () => {
  const stored = new Map();
  Notifications.getAllScheduledNotificationsAsync.mockImplementation(async () => [...stored].map(([identifier, content]) => ({ identifier, content })));
  Notifications.cancelScheduledNotificationAsync.mockImplementation(async (identifier) => stored.delete(identifier));
  Notifications.scheduleNotificationAsync.mockImplementation(async ({ content }) => stored.set(`alert-${Notifications.scheduleNotificationAsync.mock.calls.length}`, content));
  const serve = (...times) => getJson.mockImplementation(async (path) => (path === "/reminders" ? times.map((time, index) => reminder({ id: index + 1, time_of_day: time })) : []));
  serve("20:00", "21:00");
  await scheduleTestAlert(NOW);
  await syncDoseNotifications(NOW);
  Notifications.scheduleNotificationAsync.mockClear();
  Notifications.cancelScheduledNotificationAsync.mockClear();

  await syncDoseNotifications(NOW);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();

  serve("20:00", "22:00");
  await syncDoseNotifications(NOW);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(DAYS_AHEAD);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(DAYS_AHEAD);
});

test("the test alarm rings in a few seconds, or says no without permission", async () => {
  expect(await scheduleTestAlert(NOW)).toBe(true);
  expect(Notifications.scheduleNotificationAsync.mock.calls[0][0].trigger).toMatchObject({ date: new Date(2026, 11, 17, 9, 0, 15), delivery: "alarmClock" });
  // It is no dose: "Ya la tomé" would have nothing to record.
  expect(Notifications.scheduleNotificationAsync.mock.calls[0][0].content).not.toHaveProperty("categoryIdentifier");

  Notifications.getPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: false });
  expect(await scheduleTestAlert(NOW)).toBe(false);
});

test("sync drops a postponed alert once that dose was recorded", async () => {
  getJson.mockImplementation((path) =>
    Promise.resolve(path === "/reminders" ? [reminder({ time_of_day: "21:00" })] : [{ id: 1, today_status: "taken" }])
  );
  Notifications.getAllScheduledNotificationsAsync.mockResolvedValueOnce([
    { identifier: "snoozed", content: { data: { reminderId: 1, snoozed: true } } }
  ]);

  await syncDoseNotifications(NOW);

  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("snoozed");
});

test("sync schedules nothing when the person denies the permission", async () => {
  Notifications.getPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: true });
  Notifications.requestPermissionsAsync.mockResolvedValueOnce({ granted: false });

  expect(await syncDoseNotifications(NOW)).toBe(0);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

function response(actionIdentifier) {
  return {
    actionIdentifier,
    notification: { request: { content: { title: "Hora de tu Losartán", body: "Toma 1 unidad.", data: { reminderId: 4 } } } }
  };
}

test("'Ya la tomé' records the dose", async () => {
  await handleDoseResponse(response(ACTION_TAKE), NOW);

  expect(postJson.mock.calls.map(([path]) => path)).toEqual(["/reminders/4/taken"]);
});

test("'Posponer' repeats the alert ten minutes later and records it", async () => {
  await handleDoseResponse(response(ACTION_SNOOZE), NOW);

  const [{ content, trigger }] = Notifications.scheduleNotificationAsync.mock.calls[0];
  expect(content).toMatchObject({ title: "Hora de tu Losartán", data: { reminderId: 4, snoozed: true } });
  expect(trigger.date).toEqual(new Date(2026, 11, 17, 9, 10));
  expect(postJson.mock.calls.map(([path]) => path)).toEqual(["/reminders/4/snoozed"]);
});

test("'Posponer' still repeats the alert without connection", async () => {
  postJson.mockRejectedValueOnce(new Error("No hay conexión con MediVoz."));

  await handleDoseResponse(response(ACTION_SNOOZE), NOW);

  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
});

describe("spoken dose alerts", () => {
  const content = { title: "Hora de tu Losartán", body: "Toma 1 tableta.", data: { reminderId: 4 } };

  afterEach(() => updateSetting("speechEnabled", true));

  it("reads the alert aloud when it arrives with the app open", () => {
    announceDose(content);

    expect(speak).toHaveBeenCalledWith("Hora de tu Losartán. Toma 1 tableta.");
  });

  it("stays quiet when the person silenced the voice", () => {
    speak.mockClear();
    updateSetting("speechEnabled", false);

    announceDose(content);

    expect(speak).not.toHaveBeenCalled();
  });

  it("opens the call with the dose when the alarm arrives or the person taps it", async () => {
    const calls = [];
    const stop = onAlarmCall((alarm) => calls.push(alarm));
    speak.mockClear();

    openDose(content);
    await handleDoseResponse({ actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER, notification: { request: { content } } }, NOW);
    stop();

    const alarm = { reminderId: 4, title: "Hora de tu Losartán", body: "Toma 1 tableta.", text: "Hora de tu Losartán. Toma 1 tableta. ¿Ya la tomaste?" };
    expect(calls).toEqual([alarm, alarm]);
    expect(speak).not.toHaveBeenCalled();
  });

  it("keeps an alarm that arrives before the screen is ready", () => {
    openDose(content);
    const calls = [];
    onAlarmCall((alarm) => calls.push(alarm))();

    expect(calls).toHaveLength(1);
  });

  it("only reads the alert when talking after the alarm is turned off", async () => {
    speak.mockClear();
    updateSetting("alarmCallEnabled", false);

    await handleDoseResponse({ actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER, notification: { request: { content } } }, NOW);

    updateSetting("alarmCallEnabled", true);

    expect(speak).toHaveBeenCalledWith("Hora de tu Losartán. Toma 1 tableta.");
    expect(postJson).not.toHaveBeenCalledWith("/reminders/4/taken");
  });
});

describe("alerts for someone else's medication", () => {
  const content = { title: "Hora del Losartán de María", body: "Le toca 1 tableta.", data: { reminderId: 4 } };

  it("names the person in a caregiver's alerts and only reads them aloud", () => {
    setProfile("caregiver", { id: 2, name: "María" });
    const calls = [];
    const stop = onAlarmCall((alarm) => calls.push(alarm));

    const plan = planDoseNotifications([reminder({ time_of_day: "21:00" })], new Set(), NOW, 1);
    openDose(content);
    stop();

    expect(plan[0]).toMatchObject({ title: "Hora del Losartán de María", body: "Le toca 1 unidad." });
    expect(calls).toEqual([]);
    expect(speak).toHaveBeenCalledWith("Hora del Losartán de María. Le toca 1 tableta.");
  });

  it("schedules a caregiver's alerts for everyone in their care", async () => {
    setProfile("caregiver", { id: 2, name: "María" });
    getJson.mockImplementation((path, profileId) => Promise.resolve({
      "/profiles": [{ id: 2, name: "María" }, { id: 3, name: "José" }],
      "/reminders": [reminder({ id: profileId * 10, time_of_day: "21:00" })],
      "/reminders/today": []
    }[path]));

    expect(await syncDoseNotifications(NOW)).toBe(2 * DAYS_AHEAD);

    const alerts = Notifications.scheduleNotificationAsync.mock.calls.slice(0, 2).map(([{ content: alert }]) => [alert.title, alert.data]);
    expect(alerts).toEqual([
      ["Hora del Losartán de María", expect.objectContaining({ reminderId: 20, profileId: 2 })],
      ["Hora del Losartán de José", expect.objectContaining({ reminderId: 30, profileId: 3 })]
    ]);
  });

  it("two updates at the same time leave one alert per dose, not two", async () => {
    const stored = new Map();
    Notifications.getAllScheduledNotificationsAsync.mockImplementation(async () => [...stored].map(([identifier, content]) => ({ identifier, content })));
    Notifications.cancelScheduledNotificationAsync.mockImplementation(async (identifier) => stored.delete(identifier));
    Notifications.scheduleNotificationAsync.mockImplementation(async ({ content }) => stored.set(`alert-${Notifications.scheduleNotificationAsync.mock.calls.length}`, content));
    getJson.mockImplementation(async (path) => (path === "/reminders" ? [reminder({ time_of_day: "21:00" })] : []));

    await Promise.all([syncDoseNotifications(NOW), syncDoseNotifications(NOW)]);

    expect(stored.size).toBe(DAYS_AHEAD);
  });

  it("alerts caregivers about their own doses as theirs, and skips whoever they only follow", async () => {
    setProfile("caregiver", { id: 2, name: "María", role: "caregiver" });
    getJson.mockImplementation((path, profileId) => Promise.resolve({
      "/profiles": [{ id: 2, name: "Ana", role: "patient" }, { id: 3, name: "José", role: "family" }],
      "/reminders": [reminder({ id: profileId * 10, time_of_day: "21:00" })],
      "/reminders/today": []
    }[path]));

    expect(await syncDoseNotifications(NOW)).toBe(DAYS_AHEAD);

    expect(Notifications.scheduleNotificationAsync.mock.calls[0][0].content).toMatchObject({ title: "Hora de tu Losartán", data: { reminderId: 20, profileId: 2 } });
  });

  it("silences a phone that was disconnected", async () => {
    forgetProfile();

    expect(await syncDoseNotifications(NOW)).toBe(0);

    expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
  });

  it("schedules nothing on a family member's phone", async () => {
    setProfile("family", { id: 2, name: "María" });

    expect(await syncDoseNotifications(NOW)).toBe(0);

    expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

describe("asking for ten more minutes inside the app", () => {
  it("repeats the alert and records it", async () => {
    expect(await snoozeDoses([reminder({ id: 4 })], NOW)).toBe(true);

    const [{ content, trigger }] = Notifications.scheduleNotificationAsync.mock.calls[0];
    expect(content).toMatchObject({ title: "Hora de tu Losartán", data: { reminderId: 4, snoozed: true } });
    expect(trigger.date).toEqual(new Date(2026, 11, 17, 9, 10));
    expect(postJson.mock.calls[0][0]).toBe("/reminders/4/snoozed");
  });

  it("says no instead of promising an alert the phone will not show", async () => {
    Notifications.getPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: false });

    expect(await snoozeAlarm({ reminderId: 4, title: "Hora de tu Losartán", body: "Toma 1 tableta." }, NOW)).toBe(false);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

describe("answering an alert when Android had closed the app", () => {
  const answer = (actionIdentifier) => ({
    actionIdentifier,
    notification: { request: { identifier: "alert-1", content: { title: "Hora de tu Losartán", body: "Toma 1 tableta.", data: { reminderId: 4 } } } }
  });

  beforeEach(() => {
    clearToastSilently();
    getJson.mockResolvedValue([]);
  });

  async function start(response) {
    Notifications.getLastNotificationResponse.mockReturnValueOnce(response);
    const stop = startDoseNotifications();
    await new Promise((resolve) => setTimeout(resolve, 0));
    stop();
  }

  it("records the dose once, even if the answer also arrives by the listener", async () => {
    Notifications.addNotificationResponseReceivedListener.mockImplementationOnce((listener) => {
      setTimeout(() => listener(answer(ACTION_TAKE)), 0);
      return { remove: jest.fn() };
    });

    await start(answer(ACTION_TAKE));

    expect(postJson.mock.calls.map(([path]) => path)).toEqual(["/reminders/4/taken"]);
    expect(getToast().message).toBe("Toma registrada");
    // Without this, opening the app again would answer the same alert again.
    expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it("opens the alarm when the alert was tapped", async () => {
    const calls = [];
    await start({ ...answer(Notifications.DEFAULT_ACTION_IDENTIFIER), notification: { request: { ...answer().notification.request, identifier: "alert-2" } } });

    onAlarmCall((alarm) => calls.push(alarm))();

    expect(calls).toEqual([expect.objectContaining({ reminderId: 4 })]);
  });

  it("says so when the dose could not be saved", async () => {
    postJson.mockRejectedValueOnce(Object.assign(new Error("Eso ya no está guardado"), { status: 404 }));

    await start({ ...answer(ACTION_TAKE), notification: { request: { ...answer().notification.request, identifier: "alert-3" } } });

    expect(getToast().message).toBe("No pudimos guardar la toma. Regístrala en Hoy.");
  });
});
