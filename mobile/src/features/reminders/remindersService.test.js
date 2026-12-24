import { getTodayReminders, markReminderTaken, undoReminderDose, updateReminder } from "./remindersService";

describe("remindersService", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("retrieves today's reminders in the API order", async () => {
    const reminders = [{ id: 1, time_of_day: "08:00", medication: { name: "Metformina" } }];
    global.fetch.mockResolvedValue({ ok: true, json: async () => reminders });

    await expect(getTodayReminders()).resolves.toEqual(reminders);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders/today", expect.anything());
  });

  it("records a completed dose", async () => {
    const doseLog = { id: 3, reminder_id: 2, status: "taken" };
    global.fetch.mockResolvedValue({ ok: true, json: async () => doseLog });

    await expect(markReminderTaken(2)).resolves.toEqual(doseLog);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders/2/taken", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "Content-Type": "application/json" }),
      body: undefined
    }));
  });

  it("updates or deactivates a reminder", async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ id: 2, is_active: false }) });

    await updateReminder(2, { is_active: false });

    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders/2", expect.objectContaining({
      method: "PATCH",
      headers: expect.objectContaining({ "Content-Type": "application/json" }),
      body: JSON.stringify({ is_active: false })
    }));
  });

  it("asks for the doses of another person in the care of the caregiver", async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });

    await markReminderTaken(2, 7);
    await undoReminderDose(2, 7);

    expect(global.fetch.mock.calls.map(([, options]) => options.headers["X-Profile-Id"])).toEqual(["7", "7"]);
  });
});
