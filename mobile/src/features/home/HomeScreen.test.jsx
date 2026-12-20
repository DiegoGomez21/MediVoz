import React from "react";
import { act, create } from "react-test-renderer";

import { forgetProfile, setProfile } from "../../profile/profileStore";
import { findButton, press, visibleText } from "../../testUtils";

import { getMedications } from "../medications/medicationsService";
import { getAdherence, getReminders, getTodayReminders, markReminderTaken } from "../reminders/remindersService";
import { HomeScreen } from "./HomeScreen";

jest.mock("../medications/medicationsService", () => ({ getMedications: jest.fn() }));
jest.mock("../reminders/remindersService", () => ({
  getAdherence: jest.fn(),
  getReminders: jest.fn(),
  getTodayReminders: jest.fn(),
  markReminderTaken: jest.fn(),
  undoReminderDose: jest.fn()
}));

const medication = { id: 1, name: "Metformina", dose_label: "500 mg", is_stock_low: false };
const lowMedication = { id: 2, name: "Losartan", dose_label: "50 mg", is_stock_low: true };
const morning = { id: 2, medication_id: 1, time_of_day: "08:00", is_active: true, medication, today_status: "pending" };
const night = { id: 3, medication_id: 1, time_of_day: "20:00", is_active: true, medication, today_status: "pending", instructions: "Con la cena" };
const emptyAdherence = { days: [], scheduled: 0, taken: 0, skipped: 0, missed: 0, rate: null };

async function render(onNavigate = jest.fn()) {
  let screen;
  await act(async () => {
    screen = create(<HomeScreen onNavigate={onNavigate} />);
  });
  return screen;
}

describe("HomeScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    forgetProfile();
    getMedications.mockResolvedValue([medication]);
    getTodayReminders.mockResolvedValue([morning, night]);
    getReminders.mockResolvedValue([morning, night]);
    getAdherence.mockResolvedValue(emptyAdherence);
  });

  it("tells how many doses are left and shows the progress of the day", async () => {
    getTodayReminders.mockResolvedValue([{ ...morning, today_status: "taken" }, night]);

    const screen = await render();

    expect(visibleText(screen)).toContain("Te queda 1 toma hoy");
    expect(visibleText(screen)).toContain("1 de 2 tomas registradas");
  });

  it("confirms the next dose from the home screen", async () => {
    markReminderTaken.mockResolvedValue({ id: 9, reminder_id: 2, status: "taken" });
    const screen = await render();
    getTodayReminders.mockResolvedValue([{ ...morning, today_status: "taken" }, night]);

    await press(screen, "Confirmar toma de Metformina a las 08:00");

    expect(markReminderTaken).toHaveBeenCalledWith(2);
    // La siguiente toma pendiente pasa a ser la protagonista, con sus indicaciones.
    expect(findButton(screen, "Confirmar toma de Metformina a las 20:00")).toBeDefined();
    expect(visibleText(screen)).toContain("Con la cena");
  });

  it("celebrates when every dose of the day is registered", async () => {
    getTodayReminders.mockResolvedValue([{ ...morning, today_status: "taken" }, { ...night, today_status: "skipped" }]);

    const screen = await render();

    expect(visibleText(screen)).toContain("Completaste las tomas de hoy");
    expect(findButton(screen, "Confirmar toma de Metformina a las 20:00")).toBeUndefined();
  });

  it("summarizes the adherence of the week", async () => {
    getAdherence.mockResolvedValue({
      days: [
        { date: "2026-11-08", scheduled: 2, taken: 2, skipped: 0, missed: 0 },
        { date: "2026-11-09", scheduled: 2, taken: 1, skipped: 0, missed: 1 }
      ],
      scheduled: 4,
      taken: 3,
      skipped: 0,
      missed: 1,
      snoozed: 2,
      rate: 0.75
    });

    const screen = await render();

    expect(visibleText(screen)).toContain("Cumpliste 3 de 4 tomas (75 %). Pospusiste 2 alarmas.");
    expect(visibleText(screen)).toContain("1/2");
    expect(screen.root.findAll((node) => node.props.accessibilityLabel === "Domingo: 2 de 2 tomadas").length).toBeGreaterThan(0);
  });

  it("warns about medications that are running out and opens the inventory", async () => {
    getMedications.mockResolvedValue([medication, lowMedication]);
    const onNavigate = jest.fn();
    const screen = await render(onNavigate);

    await press(screen, "1 por agotarse. Ver lo que queda");

    expect(visibleText(screen)).toContain("1 medicamento por agotarse");
    expect(onNavigate).toHaveBeenCalledWith("inventory");
  });

  it("guides a new user to register the first medication", async () => {
    getMedications.mockResolvedValue([]);
    getTodayReminders.mockResolvedValue([]);
    getReminders.mockResolvedValue([]);
    const onNavigate = jest.fn();
    const screen = await render(onNavigate);

    expect(visibleText(screen)).toContain("Hoy no tienes tomas programadas");
    await press(screen, "Agregar un medicamento");

    expect(onNavigate).toHaveBeenCalledWith("medications");
  });

  it("hides the first steps once the user has medications and reminders", async () => {
    const screen = await render();

    expect(findButton(screen, "Agregar un medicamento")).toBeUndefined();
  });

  it("lets a family member follow the day without changing anything", async () => {
    setProfile("family", { id: 2, name: "María" });
    const onNavigate = jest.fn();
    const screen = await render(onNavigate);

    expect(visibleText(screen)).toContain("A María le quedan 2 tomas hoy");
    expect(findButton(screen, "Confirmar toma de Metformina a las 08:00")).toBeUndefined();
    expect(screen.root.findAll((node) => node.props.accessibilityLabel?.endsWith("Abrir medicamentos"))).toHaveLength(0);
    await press(screen, "Cambiar de persona");
    expect(onNavigate).toHaveBeenCalledWith("people");
  });

  it("lets a caregiver confirm the dose of the person in their care", async () => {
    setProfile("caregiver", { id: 2, name: "María" });
    markReminderTaken.mockResolvedValue({});
    const screen = await render();

    await press(screen, "Confirmar toma de Metformina a las 08:00");

    expect(markReminderTaken).toHaveBeenCalledWith(2);
  });
});
