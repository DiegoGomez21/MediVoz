import React from "react";
import { act, create } from "react-test-renderer";

import { findButton, findInput, press, typeInto, visibleText } from "../../testUtils";

import { getMedications } from "../medications/medicationsService";
import {
  createReminder,
  deleteReminder,
  getAdherence,
  getReminders,
  getTodayReminders,
  markReminderSkipped,
  markReminderTaken,
  undoReminderDose,
  updateReminder
} from "./remindersService";
import { RemindersScreen } from "./RemindersScreen";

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

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const medication = { id: 1, name: "Metformina", dose_label: "500 mg" };
const losartan = { id: 5, name: "Losartan", dose_label: "50 mg" };
const reminder = { id: 2, medication_id: 1, time_of_day: "08:00", days_of_week: EVERY_DAY, dose_quantity: 1, instructions: null, is_active: true, medication };

function mockReminders(reminders, todayStatus = "pending", loggedAt = null) {
  getReminders.mockResolvedValue(reminders);
  getTodayReminders.mockResolvedValue(reminders.filter((item) => item.is_active).map((item) => ({ ...item, today_status: todayStatus, today_logged_at: loggedAt })));
}

async function render() {
  let screen;
  await act(async () => {
    screen = create(<RemindersScreen />);
  });
  return screen;
}

describe("RemindersScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getMedications.mockResolvedValue([medication, losartan]);
    getAdherence.mockResolvedValue({ days: [], scheduled: 0, taken: 0, skipped: 0, missed: 0, rate: null });
    mockReminders([reminder]);
  });

  it("shows today's medication and time", async () => {
    const screen = await render();

    expect(visibleText(screen)).toContain("08:00");
    expect(visibleText(screen)).toContain("Metformina");
    expect(visibleText(screen)).toContain("Todos los días · 1 unidad");
  });

  it("opens the form right away when there are no reminders", async () => {
    mockReminders([]);

    const screen = await render();

    expect(findInput(screen, "Hora del recordatorio")).toBeDefined();
    expect(visibleText(screen)).toContain("No hay tomas programadas para hoy.");
  });

  it("creates a reminder for the selected medication", async () => {
    mockReminders([]);
    createReminder.mockResolvedValue({ ...reminder, id: 3, time_of_day: "20:00" });
    const screen = await render();

    await typeInto(screen, "Hora del recordatorio", "2000");
    await press(screen, "Guardar recordatorio");

    expect(createReminder).toHaveBeenCalledWith({ medication_id: 1, time_of_day: "20:00", days_of_week: EVERY_DAY, dose_quantity: 1, instructions: null });
  });

  it("creates a reminder with chosen days, dose and instructions", async () => {
    mockReminders([]);
    createReminder.mockResolvedValue({ ...reminder, id: 3 });
    const screen = await render();

    await press(screen, "Seleccionar Losartan");
    await press(screen, "Usar noche, 20:00");
    await press(screen, "Sábado");
    await press(screen, "Domingo");
    // La cantidad sube de media en media unidad: dos toques llevan de 1 a 2.
    await press(screen, "Aumentar cantidad por toma");
    await press(screen, "Aumentar cantidad por toma");
    await typeInto(screen, "Indicaciones del recordatorio", " Con la cena ");
    await press(screen, "Guardar recordatorio");

    expect(createReminder).toHaveBeenCalledWith({ medication_id: 5, time_of_day: "20:00", days_of_week: [1, 2, 3, 4, 5], dose_quantity: 2, instructions: "Con la cena" });
  });

  it("explains how to write the time when it is not valid", async () => {
    mockReminders([]);
    const screen = await render();

    await typeInto(screen, "Hora del recordatorio", "2590");
    await press(screen, "Guardar recordatorio");

    expect(createReminder).not.toHaveBeenCalled();
    expect(visibleText(screen)).toContain("Escribe una hora válida en formato HH:MM, por ejemplo 08:00.");
  });

  it("requires at least one day", async () => {
    mockReminders([]);
    const screen = await render();

    await typeInto(screen, "Hora del recordatorio", "0800");
    for (const day of ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]) {
      await press(screen, day);
    }
    await press(screen, "Guardar recordatorio");

    expect(createReminder).not.toHaveBeenCalled();
    expect(visibleText(screen)).toContain("Elige al menos un día de la semana.");
  });

  it("marks a reminder as taken and shows when it was confirmed", async () => {
    markReminderTaken.mockResolvedValue({ id: 9, reminder_id: 2, status: "taken" });
    const screen = await render();
    mockReminders([reminder], "taken", "2026-11-09T13:05:00Z");

    await press(screen, "Confirmar toma de Metformina a las 08:00");

    expect(markReminderTaken).toHaveBeenCalledWith(2);
    expect(visibleText(screen).some((text) => typeof text === "string" && text.startsWith("Tomada a las "))).toBe(true);
    expect(findButton(screen, "Confirmar toma de Metformina a las 08:00")).toBeUndefined();
    expect(findButton(screen, "Deshacer el registro de Metformina a las 08:00")).toBeDefined();
  });

  it("skips a dose and lets the user undo it", async () => {
    markReminderSkipped.mockResolvedValue({ id: 9, reminder_id: 2, status: "skipped" });
    undoReminderDose.mockResolvedValue(undefined);
    const screen = await render();
    mockReminders([reminder], "skipped");

    await press(screen, "Omitir la toma de Metformina a las 08:00");

    expect(markReminderSkipped).toHaveBeenCalledWith(2);
    expect(visibleText(screen)).toContain("Omitida hoy");

    mockReminders([reminder]);
    await press(screen, "Deshacer el registro de Metformina a las 08:00");

    expect(undoReminderDose).toHaveBeenCalledWith(2);
    expect(findButton(screen, "Confirmar toma de Metformina a las 08:00")).toBeDefined();
  });

  it("edits the time and medication of a reminder", async () => {
    updateReminder.mockResolvedValue({ ...reminder, medication_id: 5, time_of_day: "09:30", medication: losartan });
    const screen = await render();

    await press(screen, "Editar recordatorio de Metformina a las 08:00");
    await press(screen, "Seleccionar Losartan");
    await typeInto(screen, "Hora del recordatorio", "09:30");
    await press(screen, "Guardar cambios del recordatorio");

    expect(updateReminder).toHaveBeenCalledWith(2, { medication_id: 5, time_of_day: "09:30", days_of_week: EVERY_DAY, dose_quantity: 1, instructions: null });
  });

  it("pauses a reminder and offers to resume it", async () => {
    updateReminder.mockResolvedValue({ ...reminder, is_active: false });
    const screen = await render();
    mockReminders([{ ...reminder, is_active: false }]);

    await press(screen, "Pausar Metformina a las 08:00");

    expect(updateReminder).toHaveBeenCalledWith(2, { is_active: false });
    expect(visibleText(screen)).toContain("En pausa");
    expect(visibleText(screen)).toContain("No hay tomas programadas para hoy.");
    expect(findButton(screen, "Reanudar Metformina a las 08:00")).toBeDefined();
  });

  it("deletes a reminder only after the user confirms", async () => {
    deleteReminder.mockResolvedValue(undefined);
    const screen = await render();

    await press(screen, "Eliminar recordatorio de Metformina a las 08:00");

    expect(deleteReminder).not.toHaveBeenCalled();

    await press(screen, "Confirmar: Eliminar recordatorio de Metformina a las 08:00");

    expect(deleteReminder).toHaveBeenCalledWith(2);
  });

  it("shows the API error and keeps the dose pending when confirming fails", async () => {
    markReminderTaken.mockRejectedValue(new Error("No hay conexión con MediVoz."));
    const screen = await render();

    await press(screen, "Confirmar toma de Metformina a las 08:00");

    expect(visibleText(screen)).toContain("No hay conexión con MediVoz.");
    expect(findButton(screen, "Confirmar toma de Metformina a las 08:00")).toBeDefined();
  });
});
