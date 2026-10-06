import React from "react";
import { act, create } from "react-test-renderer";

import { getMedications } from "../medications/medicationsService";
import { createReminder, getTodayReminders, markReminderTaken } from "./remindersService";
import { useRemindersViewModel } from "./useRemindersViewModel";

jest.mock("../medications/medicationsService", () => ({ getMedications: jest.fn() }));
jest.mock("./remindersService", () => ({
  createReminder: jest.fn(),
  getTodayReminders: jest.fn(),
  markReminderTaken: jest.fn()
}));

function ViewModelHarness({ onChange }) {
  onChange(useRemindersViewModel());
  return null;
}

describe("useRemindersViewModel", () => {
  let viewModel;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("loads medications and today's reminders when opened", async () => {
    const medications = [{ id: 1, name: "Metformina", dose_label: "500 mg" }];
    const reminders = [{ id: 2, medication_id: 1, time_of_day: "08:00", medication: medications[0] }];
    getMedications.mockResolvedValue(medications);
    getTodayReminders.mockResolvedValue(reminders);

    await act(async () => {
      create(<ViewModelHarness onChange={(nextViewModel) => { viewModel = nextViewModel; }} />);
    });

    expect(viewModel.medications).toEqual(medications);
    expect(viewModel.reminders).toEqual(reminders);
    expect(viewModel.isLoading).toBe(false);
  });

  it("adds a new reminder ordered by time", async () => {
    getMedications.mockResolvedValue([{ id: 1, name: "Metformina", dose_label: "500 mg" }]);
    getTodayReminders.mockResolvedValue([{ id: 3, time_of_day: "18:00", medication: { name: "Metformina" } }]);
    const createdReminder = { id: 4, time_of_day: "08:00", medication: { name: "Metformina" } };
    createReminder.mockResolvedValue(createdReminder);

    await act(async () => {
      create(<ViewModelHarness onChange={(nextViewModel) => { viewModel = nextViewModel; }} />);
    });

    await act(async () => {
      await viewModel.saveReminder({ medication_id: 1, time_of_day: "08:00" });
    });

    expect(createReminder).toHaveBeenCalledWith({ medication_id: 1, time_of_day: "08:00" });
    expect(viewModel.reminders.map((reminder) => reminder.time_of_day)).toEqual(["08:00", "18:00"]);
  });

  it("marks a reminder as taken after the API confirms it", async () => {
    getMedications.mockResolvedValue([]);
    getTodayReminders.mockResolvedValue([{ id: 7, time_of_day: "08:00", medication: { name: "Losartan" } }]);
    markReminderTaken.mockResolvedValue({ id: 9, reminder_id: 7, status: "taken" });

    await act(async () => {
      create(<ViewModelHarness onChange={(nextViewModel) => { viewModel = nextViewModel; }} />);
    });

    await act(async () => {
      await viewModel.confirmTaken(7);
    });

    expect(markReminderTaken).toHaveBeenCalledWith(7);
    expect(viewModel.takenReminderIds).toEqual([7]);
  });
});
