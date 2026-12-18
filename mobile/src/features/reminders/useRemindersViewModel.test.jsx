import React from "react";
import { act, create } from "react-test-renderer";

import { getMedications } from "../medications/medicationsService";
import { createReminder, getAdherence, getReminders, getTodayReminders, markReminderTaken, undoReminderDose, updateReminder } from "./remindersService";
import { useRemindersViewModel } from "./useRemindersViewModel";

jest.mock("../medications/medicationsService", () => ({ getMedications: jest.fn() }));
jest.mock("./remindersService", () => ({
  createReminder: jest.fn(),
  deleteReminder: jest.fn(),
  getAdherence: jest.fn(),
  getReminders: jest.fn(),
  getTodayReminders: jest.fn(),
  markReminderSkipped: jest.fn(),
  markReminderTaken: jest.fn(),
  undoReminderDose: jest.fn(),
  updateReminder: jest.fn()
}));

function ViewModelHarness({ onChange }) {
  onChange(useRemindersViewModel());
  return null;
}

describe("useRemindersViewModel", () => {
  const medications = [{ id: 1, name: "Metformina", dose_label: "500 mg" }];
  const reminder = { id: 2, medication_id: 1, time_of_day: "08:00", is_active: true, medication: medications[0] };
  const adherence = { days: [], scheduled: 1, taken: 0, skipped: 0, missed: 1, rate: 0 };
  let viewModel;

  async function open() {
    await act(async () => {
      create(<ViewModelHarness onChange={(nextViewModel) => { viewModel = nextViewModel; }} />);
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    getMedications.mockResolvedValue(medications);
    getTodayReminders.mockResolvedValue([{ ...reminder, today_status: "pending" }]);
    getReminders.mockResolvedValue([reminder]);
    getAdherence.mockResolvedValue(adherence);
  });

  it("loads medications, today's doses, every reminder and the adherence when opened", async () => {
    await open();

    expect(viewModel.medications).toEqual(medications);
    expect(viewModel.reminders).toEqual([{ ...reminder, today_status: "pending" }]);
    expect(viewModel.allReminders).toEqual([reminder]);
    expect(viewModel.adherence).toEqual(adherence);
    expect(getAdherence).toHaveBeenCalledWith(7);
    expect(viewModel.isLoading).toBe(false);
  });

  it("reloads the lists after saving a reminder", async () => {
    const created = { ...reminder, id: 4, time_of_day: "20:00" };
    createReminder.mockResolvedValue(created);
    await open();
    getReminders.mockResolvedValue([reminder, created]);

    await act(async () => {
      await viewModel.saveReminder({ medication_id: 1, time_of_day: "20:00" });
    });

    expect(createReminder).toHaveBeenCalledWith({ medication_id: 1, time_of_day: "20:00" });
    expect(viewModel.allReminders).toEqual([reminder, created]);
    expect(viewModel.isSaving).toBe(false);
  });

  it("takes the dose status from the API after confirming", async () => {
    markReminderTaken.mockResolvedValue({ id: 9, reminder_id: 2, status: "taken" });
    await open();
    getTodayReminders.mockResolvedValue([{ ...reminder, today_status: "taken" }]);

    await act(async () => {
      await viewModel.confirmTaken(2);
    });

    expect(markReminderTaken).toHaveBeenCalledWith(2);
    expect(viewModel.reminders[0].today_status).toBe("taken");
    expect(viewModel.busyReminderIds).toEqual([]);
  });

  it("undoes a dose and pauses a reminder through the API", async () => {
    undoReminderDose.mockResolvedValue(undefined);
    updateReminder.mockResolvedValue({ ...reminder, is_active: false });
    await open();

    await act(async () => {
      await viewModel.undoDose(2);
      await viewModel.setReminderActive(2, false);
    });

    expect(undoReminderDose).toHaveBeenCalledWith(2);
    expect(updateReminder).toHaveBeenCalledWith(2, { is_active: false });
  });

  it("keeps the API message when an action fails", async () => {
    markReminderTaken.mockRejectedValue(new Error("No hay conexión con MediVoz."));
    await open();

    await act(async () => {
      await expect(viewModel.confirmTaken(2)).rejects.toThrow("No hay conexión con MediVoz.");
    });

    expect(viewModel.errorMessage).toBe("No hay conexión con MediVoz.");
    expect(viewModel.busyReminderIds).toEqual([]);
  });

  it("explains that the reminders could not be loaded", async () => {
    getTodayReminders.mockRejectedValue("fallo");

    await open();

    expect(viewModel.errorMessage).toBe("No fue posible cargar los recordatorios.");
    expect(viewModel.isLoading).toBe(false);
  });
});
