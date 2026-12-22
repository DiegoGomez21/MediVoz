import React from "react";
import { act, create } from "react-test-renderer";

import { getMedications } from "../medications/medicationsService";
import { getAdherence, getTodayReminders, markReminderTaken, undoReminderDose } from "./remindersService";
import { useRemindersViewModel } from "./useRemindersViewModel";

jest.mock("../medications/medicationsService", () => ({ getMedications: jest.fn() }));
jest.mock("./remindersService", () => ({
  getAdherence: jest.fn(),
  getTodayReminders: jest.fn(),
  markReminderSkipped: jest.fn(),
  markReminderTaken: jest.fn(),
  undoReminderDose: jest.fn()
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
    getAdherence.mockResolvedValue(adherence);
  });

  it("loads medications, today's doses and the adherence when opened", async () => {
    await open();

    expect(viewModel.medications).toEqual(medications);
    expect(viewModel.reminders).toEqual([{ ...reminder, today_status: "pending" }]);
    expect(viewModel.adherence).toEqual(adherence);
    expect(getAdherence).toHaveBeenCalledWith(7);
    expect(viewModel.isLoading).toBe(false);
  });

  it("shows the last day seen at once when it opens again, while the new one loads", async () => {
    await open();
    let answer;
    getTodayReminders.mockReturnValue(new Promise((resolve) => { answer = resolve; }));

    await open();
    expect(viewModel.isLoading).toBe(false);
    expect(viewModel.reminders).toEqual([{ ...reminder, today_status: "pending" }]);

    await act(async () => answer([{ ...reminder, today_status: "taken" }]));
    expect(viewModel.reminders[0].today_status).toBe("taken");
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

  it("records several doses at once and shows the ones saved when one fails", async () => {
    markReminderTaken.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("No hay conexión con MediVoz."));
    await open();
    getTodayReminders.mockResolvedValue([{ ...reminder, today_status: "taken" }]);

    await act(async () => {
      await expect(viewModel.confirmTaken(2, 3)).rejects.toThrow();
    });

    expect(markReminderTaken.mock.calls).toEqual([[2], [3]]);
    expect(viewModel.reminders[0].today_status).toBe("taken");
    expect(viewModel.errorMessage).toBe("No hay conexión con MediVoz.");
  });

  it("undoes a dose through the API", async () => {
    undoReminderDose.mockResolvedValue(undefined);
    await open();

    await act(async () => {
      await viewModel.undoDose(2);
    });

    expect(undoReminderDose).toHaveBeenCalledWith(2);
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

    expect(viewModel.errorMessage).toBe("No fue posible cargar las tomas.");
    expect(viewModel.isLoading).toBe(false);
  });
});
