import React from "react";
import { Pressable, TextInput } from "react-native";
import { act, create } from "react-test-renderer";

import { createMedication, deleteMedication, getMedications, updateMedication } from "./medicationsService";
import { MedicationsScreen } from "./MedicationsScreen";

jest.mock("./medicationsService", () => ({
  createMedication: jest.fn(),
  deleteMedication: jest.fn(),
  getMedications: jest.fn(),
  updateMedication: jest.fn()
}));

describe("MedicationsScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows medications loaded from the API", async () => {
    getMedications.mockResolvedValue([{ id: 1, name: "Metformina", dose_label: "500 mg" }]);
    let screen;

    await act(async () => {
      screen = create(<MedicationsScreen />);
    });

    expect(screen.root.findAllByType("Text").map((node) => node.props.children)).toContain("Metformina");
    expect(screen.root.findAllByType("Text").map((node) => node.props.children)).toContain("500 mg");
  });

  it("creates a medication with the form values", async () => {
    getMedications.mockResolvedValue([]);
    createMedication.mockResolvedValue({ id: 2, name: "Losartan", dose_label: "50 mg" });
    let screen;

    await act(async () => {
      screen = create(<MedicationsScreen />);
    });

    const inputs = screen.root.findAllByType(TextInput);
    await act(async () => {
      inputs[0].props.onChangeText("Losartan");
      inputs[1].props.onChangeText("50 mg");
      inputs[2].props.onChangeText("20");
      inputs[3].props.onChangeText("5");
    });

    const saveButton = screen.root
      .findAllByType(Pressable)
      .find((button) => button.props.accessibilityLabel === "Guardar medicamento");

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(createMedication).toHaveBeenCalledWith({ name: "Losartan", dose_label: "50 mg", stock_quantity: 20, critical_stock_quantity: 5 });
    expect(screen.root.findAllByType("Text").map((node) => node.props.children)).toContain("Losartan");
  });

  it("edits a medication from its card", async () => {
    const medication = { id: 4, name: "Losartan", dose_label: "50 mg" };
    getMedications.mockResolvedValue([medication]);
    updateMedication.mockResolvedValue({ ...medication, dose_label: "100 mg" });
    let screen;
    await act(async () => { screen = create(<MedicationsScreen />); });

    await act(async () => {
      screen.root.findAllByType(Pressable).find((button) => button.props.accessibilityLabel === "Editar Losartan").props.onPress();
      screen.root.findAllByType(TextInput)[1].props.onChangeText("100 mg");
    });
    await act(async () => {
      await screen.root.findAllByType(Pressable).find((button) => button.props.accessibilityLabel === "Guardar cambios del medicamento").props.onPress();
    });

    expect(updateMedication).toHaveBeenCalledWith(4, { name: "Losartan", dose_label: "100 mg", stock_quantity: 0, critical_stock_quantity: 0 });
  });

  it("deletes a medication from its card", async () => {
    getMedications.mockResolvedValue([{ id: 4, name: "Losartan", dose_label: "50 mg" }]);
    deleteMedication.mockResolvedValue(undefined);
    let screen;
    await act(async () => { screen = create(<MedicationsScreen />); });

    await act(async () => {
      await screen.root.findAllByType(Pressable).find((button) => button.props.accessibilityLabel === "Eliminar Losartan").props.onPress();
    });

    expect(deleteMedication).toHaveBeenCalledWith(4);
  });
});
