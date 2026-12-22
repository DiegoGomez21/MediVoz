import { getAdherence, getReminders, markReminderSkipped, undoReminderDose } from "./remindersService";

describe("remindersService: doses and adherence", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("retrieves every reminder, including the paused ones", async () => {
    const reminders = [{ id: 1, is_active: false }];
    global.fetch.mockResolvedValue({ ok: true, json: async () => reminders });

    await expect(getReminders()).resolves.toEqual(reminders);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders", expect.anything());
  });

  it("records a skipped dose", async () => {
    const doseLog = { id: 3, reminder_id: 2, status: "skipped" };
    global.fetch.mockResolvedValue({ ok: true, json: async () => doseLog });

    await expect(markReminderSkipped(2)).resolves.toEqual(doseLog);
    expect(global.fetch.mock.calls[0][0]).toBe("http://10.0.2.2:8000/reminders/2/skipped");
    expect(global.fetch.mock.calls[0][1].method).toBe("POST");
  });

  it("undoes today's dose", async () => {
    global.fetch.mockResolvedValue({ ok: true });

    await undoReminderDose(2);

    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders/2/today", expect.objectContaining({ method: "DELETE" }));
  });

  it("asks for the adherence of the last days", async () => {
    const report = { days: [], scheduled: 0, taken: 0, rate: null };
    global.fetch.mockResolvedValue({ ok: true, json: async () => report });

    await expect(getAdherence(7)).resolves.toEqual(report);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/reminders/adherence?days=7", expect.anything());
  });
});
