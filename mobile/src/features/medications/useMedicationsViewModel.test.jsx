import React from "react";
import { act, create } from "react-test-renderer";

import { createMedication, deleteMedication, getMedications, updateMedication } from "./medicationsService";
import { useMedicationsViewModel } from "./useMedicationsViewModel";

jest.mock("./medicationsService", () => ({
  createMedication: jest.fn(),
  deleteMedication: jest.fn(),
  getMedications: jest.fn(),
  updateMedication: jest.fn()
}));

function ViewModelHarness({ onChange }) {
  onChange(useMedicationsViewModel());
  return null;
}

describe("useMedicationsViewModel", () => {
  let viewModel;

  beforeEach(() => {
    jest.clearAllMocks();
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
    await act(async () => {
      await viewModel.removeMedication(2);
    });

    expect(viewModel.medications).toEqual([]);
  });
});
