import AsyncStorage from "@react-native-async-storage/async-storage";

import { getOffline, markOnline, setOfflineEnabled } from "../../api/offline";
import * as toasts from "../../feedback/toastStore";
import { forgetProfile, setProfile } from "../../profile/profileStore";
import { restoreDefaultsSilently } from "../../settings/settingsStore";
import { getMedications } from "../medications/medicationsService";
import { getProfiles } from "../profiles/profilesService";
import { keepPendingOf } from "./pendingDoses";
import { getAdherence, getReminders, getTodayReminders, markReminderSkipped, markReminderTaken, undoReminderDose } from "./remindersService";

const NOON = new Date(2026, 11, 24, 12).getTime();
const HOUR = 3600 * 1000;
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const reminder = { id: 2, medication_id: 1, time_of_day: "08:00", days_of_week: EVERY_DAY, is_active: true, medication: { id: 1, name: "Losartán" } };
const evening = { ...reminder, id: 3, time_of_day: "07:00", days_of_week: [5] };
const paused = { ...reminder, id: 4, is_active: false };
const today = [{ ...reminder, today_status: "pending", today_logged_at: null }];

const settle = async () => {
  for (let turn = 0; turn < 60; turn += 1) {
    await Promise.resolve();
  }
};

describe("doses without internet", () => {
  let isOnline;
  let answers;
  const sent = () => global.fetch.mock.calls.filter(([, options]) => options.method).map(([url, options]) => `${options.method} ${url.replace("http://10.0.2.2:8000", "")}`);

  beforeEach(async () => {
    jest.useFakeTimers({ now: NOON });
    restoreDefaultsSilently();
    setProfile("patient", { id: 1, name: "Carmen", role: "patient" });
    isOnline = true;
    answers = { "/reminders/today": today, "/reminders": [reminder, evening, paused], "/medications": [reminder.medication], "/profiles": [{ id: 1, name: "Carmen", role: "patient" }] };
    global.fetch = jest.fn(async (url, options) => {
      if (!isOnline) {
        throw new TypeError("Network request failed");
      }
      const path = url.replace("http://10.0.2.2:8000", "");
      const answer = answers[path] ?? (options.method ? {} : []);
      return answer.status ? { ok: false, json: async () => ({}), ...answer } : { ok: true, status: 200, json: async () => answer };
    });
    jest.spyOn(toasts, "showToast").mockImplementation(() => {});
    await getTodayReminders();
    await settle();
  });

  afterEach(async () => {
    await keepPendingOf([]);
    markOnline();
    forgetProfile();
    await settle();
    await AsyncStorage.clear();
    restoreDefaultsSilently();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("shows the saved day and says when it was saved", async () => {
    isOnline = false;

    await expect(getTodayReminders()).resolves.toEqual(today);
    await expect(getAdherence()).resolves.toBeNull();
    expect(getOffline()).toEqual({ savedAt: NOON, pending: 0 });
  });

  it("builds the next day from the saved schedules", async () => {
    isOnline = false;
    // 25 de diciembre de 2026: viernes.
    jest.setSystemTime(NOON + 24 * HOUR);

    const nextDay = await getTodayReminders();

    expect(nextDay.map((item) => [item.id, item.today_status])).toEqual([[3, "pending"], [2, "pending"]]);
  });

  it("records a dose, shows it and sends it later with how long ago it was", async () => {
    isOnline = false;
    await markReminderTaken(2);
    expect((await getTodayReminders())[0]).toMatchObject({ today_status: "taken", today_logged_at: new Date(NOON).toISOString() });
    expect(getOffline().pending).toBe(1);

    isOnline = true;
    global.fetch.mockClear();
    jest.setSystemTime(NOON + HOUR);
    await getTodayReminders();

    expect(sent()).toEqual(["POST /reminders/2/taken?ago=3600"]);
    expect(getOffline()).toEqual({ savedAt: null, pending: 0 });
  });

  it("sends taken and undone in order", async () => {
    isOnline = false;
    await markReminderTaken(2);
    jest.setSystemTime(NOON + 5000);
    await undoReminderDose(2);
    expect((await getTodayReminders())[0].today_status).toBe("pending");

    isOnline = true;
    global.fetch.mockClear();
    jest.setSystemTime(NOON + 60000);
    await Promise.all([getTodayReminders(), getTodayReminders()]);

    expect(sent()).toEqual(["POST /reminders/2/taken?ago=60", "DELETE /reminders/2/today?ago=55"]);
  });

  it("keeps a sent dose in the saved day when the connection drops right after", async () => {
    await markReminderTaken(2);
    isOnline = false;

    expect((await getTodayReminders())[0].today_status).toBe("taken");
  });

  it("keeps the dose on the phone after closing the app", async () => {
    isOnline = false;
    await markReminderSkipped(2);

    const stored = JSON.parse(await AsyncStorage.getItem("medivoz.pendingDoses.v1"));
    expect(stored).toEqual([expect.objectContaining({ action: "skipped", reminderId: 2, profileId: 1, at: NOON })]);
  });

  it("tells the person when the server rejects the dose, and stops sending it", async () => {
    answers["/reminders/2/taken"] = { status: 404 };

    await expect(markReminderTaken(2)).rejects.toThrow("Eso ya no está guardado");
    expect(getOffline().pending).toBe(0);
  });

  it("explains a dose that could not be sent later", async () => {
    isOnline = false;
    await markReminderTaken(2);
    isOnline = true;
    jest.setSystemTime(NOON + HOUR);
    answers["/reminders/2/taken?ago=3600"] = { status: 404 };

    await getTodayReminders();

    expect(toasts.showToast).toHaveBeenCalledWith({ message: "Una toma no se pudo enviar: esa medicina ya no está guardada.", tone: "danger" });
    expect(getOffline().pending).toBe(0);
  });

  it("keeps trying when the server fails, without stopping the other doses", async () => {
    answers["/reminders/2/taken"] = { status: 500 };

    await markReminderTaken(2);
    await markReminderTaken(3);

    expect(sent()).toContain("POST /reminders/3/taken");
    expect(getOffline().pending).toBe(1);
  });

  it("keeps nothing when the person turns it off, and says a dose was not saved", async () => {
    setOfflineEnabled(false);
    await settle();
    expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith("medivoz.saved"))).toEqual([]);

    await getMedications();
    await getReminders();
    expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith("medivoz.saved"))).toEqual([]);

    isOnline = false;
    await expect(getTodayReminders()).rejects.toThrow("no tiene conexión");
    await expect(markReminderTaken(2)).rejects.toThrow("no tiene conexión");
    expect(getOffline().pending).toBe(0);
  });

  it("deletes the copy and the pending doses of a person this phone no longer sees", async () => {
    isOnline = false;
    await markReminderTaken(2);
    isOnline = true;
    answers["/profiles"] = [{ id: 9, name: "José", role: "caregiver" }];

    await getProfiles();

    expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith("medivoz.saved.v1/1/"))).toEqual([]);
    expect(getOffline().pending).toBe(0);
  });

  it("deletes every copy when the phone is disconnected", async () => {
    forgetProfile();
    await settle();

    expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith("medivoz.saved"))).toEqual([]);
  });
});
