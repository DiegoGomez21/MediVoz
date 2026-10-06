import React from "react";
import { Pressable, TextInput } from "react-native";
import { act, create } from "react-test-renderer";

import { getMedications } from "../medications/medicationsService";
import { createReminder, getTodayReminders, markReminderTaken, updateReminder } from "./remindersService";
import { RemindersScreen } from "./RemindersScreen";

jest.mock("../medications/medicationsService", () => ({ getMedications: jest.fn() }));
jest.mock("./remindersService", () => ({
  createReminder: jest.fn(),
  getTodayReminders: jest.fn(),
  markReminderTaken: jest.fn(),
  updateReminder: jest.fn()
}));

describe("RemindersScreen", () => {
  const medication = { id: 1, name: "Metformina", dose_label: "500 mg" };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows today's medication and time", async () => {
    getMedications.mockResolvedValue([medication]);
    getTodayReminders.mockResolvedValue([{ id: 2, time_of_day: "08:00", medication }]);
    let screen;

    await act(async () => {
      screen = create(<RemindersScreen />);
    });

    const text = screen.root.findAllByType("Text").map((node) => node.props.children);
    expect(text).toContain("08:00");
    expect(text).toContain("Metformina");
  });

  it("creates a reminder for the selected medication", async () => {
    getMedications.mockResolvedValue([medication]);
    getTodayReminders.mockResolvedValue([]);
    createReminder.mockResolvedValue({ id: 3, medication_id: 1, time_of_day: "20:00", medication });
    let screen;

    await act(async () => {
      screen = create(<RemindersScreen />);
    });

    await act(async () => {
      screen.root.findByType(TextInput).props.onChangeText("20:00");
    });
    const saveButton = screen.root
      .findAllByType(Pressable)
      .find((button) => button.props.accessibilityLabel === "Guardar recordatorio");

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(createReminder).toHaveBeenCalledWith({ medication_id: 1, time_of_day: "20:00" });
  });

  it("marks a reminder as taken", async () => {
    getMedications.mockResolvedValue([medication]);
    getTodayReminders.mockResolvedValue([{ id: 6, time_of_day: "08:00", medication }]);
    markReminderTaken.mockResolvedValue({ id: 9, reminder_id: 6, status: "taken" });
    let screen;

    await act(async () => {
      screen = create(<RemindersScreen />);
    });

    const takenButton = screen.root
      .findAllByType(Pressable)
      .find((button) => button.props.accessibilityLabel === "Confirmar toma de Metformina a las 08:00");

    await act(async () => {
      await takenButton.props.onPress();
    });

    expect(markReminderTaken).toHaveBeenCalledWith(6);
    expect(screen.root.findAllByType("Text").map((node) => node.props.children)).toContain("Toma confirmada");
  });

  it("edits the time and medication of a reminder", async () => {
    const secondMedication = { id: 2, name: "Losartan", dose_label: "50 mg" };
    const reminder = { id: 8, medication_id: 1, time_of_day: "08:00", medication };
    getMedications.mockResolvedValue([medication, secondMedication]);
    getTodayReminders.mockResolvedValue([reminder]);
    updateReminder.mockResolvedValue({ ...reminder, medication_id: 2, time_of_day: "09:30", medication: secondMedication });
    let screen;

    await act(async () => { screen = create(<RemindersScreen />); });
    await act(async () => {
      screen.root.findAllByType(Pressable).find((button) => button.props.accessibilityLabel === "Editar recordatorio de Metformina a las 08:00").props.onPress();
      screen.root.findAllByType(Pressable).find((button) => button.props.accessibilityLabel === "Seleccionar Losartan").props.onPress();
      screen.root.findByType(TextInput).props.onChangeText("09:30");
    });
    await act(async () => {
      await screen.root.findAllByType(Pressable).find((button) => button.props.accessibilityLabel === "Guardar cambios del recordatorio").props.onPress();
    });

    expect(updateReminder).toHaveBeenCalledWith(8, { medication_id: 2, time_of_day: "09:30" });
  });
});
