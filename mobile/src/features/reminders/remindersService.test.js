import { createReminder, deleteReminder, getTodayReminders, markReminderTaken, updateReminder } from "./remindersService";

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
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders/today");
  });

  it("creates a reminder for a medication", async () => {
    const createdReminder = { id: 2, medication_id: 4, time_of_day: "20:00" };
    global.fetch.mockResolvedValue({ ok: true, json: async () => createdReminder });

    await expect(createReminder({ medication_id: 4, time_of_day: "20:00" })).resolves.toEqual(createdReminder);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ medication_id: 4, time_of_day: "20:00" })
    });
  });

  it("records a completed dose", async () => {
    const doseLog = { id: 3, reminder_id: 2, status: "taken" };
    global.fetch.mockResolvedValue({ ok: true, json: async () => doseLog });

    await expect(markReminderTaken(2)).resolves.toEqual(doseLog);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders/2/taken", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: undefined
    });
  });

  it("updates or deactivates a reminder", async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ id: 2, is_active: false }) });

    await updateReminder(2, { is_active: false });

    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders/2", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: false })
    });
  });

  it("deletes a reminder", async () => {
    global.fetch.mockResolvedValue({ ok: true });

    await deleteReminder(2);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders/2", { method: "DELETE" });
  });
});
