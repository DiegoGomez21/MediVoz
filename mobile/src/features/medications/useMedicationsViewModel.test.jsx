import React from "react";
import { act, create } from "react-test-renderer";

import { createMedication, deleteMedication, getMedications, updateMedication } from "./medicationsService";
import { getReminders, updateReminder } from "../reminders/remindersService";
import { timesOf, useMedicationsViewModel } from "./useMedicationsViewModel";

jest.mock("./medicationsService", () => ({
  createMedication: jest.fn(),
  deleteMedication: jest.fn(),
  getMedications: jest.fn(),
  updateMedication: jest.fn()
}));

jest.mock("../reminders/remindersService", () => ({ getReminders: jest.fn(), updateReminder: jest.fn() }));

function ViewModelHarness({ onChange }) {
  onChange(useMedicationsViewModel());
  return null;
}

describe("useMedicationsViewModel", () => {
  let viewModel;

  beforeEach(() => {
    jest.clearAllMocks();
    getReminders.mockResolvedValue([]);
  });

  it("loads medications when the screen is opened", async () => {
    const medications = [{ id: 1, name: "Metformina", dose_label: "500 mg" }];
    getMedications.mockResolvedValue(medications);

    await act(async () => {
      create(<ViewModelHarness onChange={(nextViewModel) => { viewModel = nextViewModel; }} />);
    });

    expect(getMedications).toHaveBeenCalledTimes(1);
    expect(viewModel.medications).toEqual(medications);
    expect(viewModel.isLoading).toBe(false);
  });

  it("adds a saved medication to the visible list", async () => {
    getMedications.mockResolvedValue([]);
    const createdMedication = { id: 2, name: "Losartan", dose_label: "50 mg" };
    createMedication.mockResolvedValue(createdMedication);

    await act(async () => {
      create(<ViewModelHarness onChange={(nextViewModel) => { viewModel = nextViewModel; }} />);
    });

    await act(async () => {
      // La medicina quedó guardada aunque la lectura siguiente falle.
      getMedications.mockRejectedValue(new Error("sin conexión"));
      await viewModel.saveMedication({ name: "Losartan", dose_label: "50 mg" });
    });

    expect(createMedication).toHaveBeenCalledWith({ name: "Losartan", dose_label: "50 mg" });
    expect(viewModel.medications).toEqual([createdMedication]);
    expect(viewModel.errorMessage).toBeNull();
  });

  it("updates a medication in the visible list", async () => {
    const medication = { id: 2, name: "Losartan", dose_label: "50 mg" };
    const updatedMedication = { ...medication, dose_label: "100 mg" };
    getMedications.mockResolvedValue([medication]);
    updateMedication.mockResolvedValue(updatedMedication);

    await act(async () => {
      create(<ViewModelHarness onChange={(nextViewModel) => { viewModel = nextViewModel; }} />);
    });
    getMedications.mockResolvedValue([updatedMedication]);
    await act(async () => {
      await viewModel.updateMedication(2, { name: "Losartan", dose_label: "100 mg" });
    });

    expect(viewModel.medications).toEqual([updatedMedication]);
  });

  it("removes a deleted medication from the visible list", async () => {
    getMedications.mockResolvedValue([{ id: 2, name: "Losartan", dose_label: "50 mg" }]);
    deleteMedication.mockResolvedValue(undefined);

    await act(async () => {
      create(<ViewModelHarness onChange={(nextViewModel) => { viewModel = nextViewModel; }} />);
    });
    getMedications.mockResolvedValue([]);
    await act(async () => {
      await viewModel.removeMedication(2);
    });

    expect(viewModel.medications).toEqual([]);
  });

  it("pauses every hour of a medicine without touching the ones already removed", async () => {
    const medication = { id: 2, name: "Losartan", schedule: { times: ["08:00", "20:00"] } };
    const hour = (id, time_of_day, is_active) => ({ id, medication_id: 2, time_of_day, is_active });
    const reminders = [hour(6, "20:00", true), hour(5, "08:00", true), hour(4, "13:00", false), { ...hour(9, "08:00", true), medication_id: 3 }];
    getMedications.mockResolvedValue([medication]);
    getReminders.mockResolvedValue(reminders);
    await act(async () => {
      create(<ViewModelHarness onChange={(nextViewModel) => { viewModel = nextViewModel; }} />);
    });

    expect(timesOf(medication, reminders).map((reminder) => reminder.id)).toEqual([5, 6]);
    await act(async () => {
      await viewModel.setPaused(medication, true);
    });

    expect(updateReminder.mock.calls).toEqual([[5, { is_active: false }], [6, { is_active: false }]]);
  });
});
