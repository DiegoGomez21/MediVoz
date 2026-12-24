import React from "react";
import { act, create } from "react-test-renderer";

import { notifyDataChanged } from "../../api/client";
import { getToast } from "../../feedback/toastStore";
import { forgetProfile, setProfile } from "../../profile/profileStore";
import { findButton, isPressable, press, visibleText } from "../../testUtils";

import { getMedications } from "../medications/medicationsService";
import { getAdherence, getTodayReminders, markReminderSkipped, markReminderTaken, undoReminderDose } from "../reminders/remindersService";
import { snoozeDoses } from "../notifications/doseNotifications";
import { formatTime } from "../../utils/format";
import { HomeScreen } from "./HomeScreen";

jest.mock("../medications/medicationsService", () => ({ getMedications: jest.fn() }));
jest.mock("../reminders/remindersService", () => ({
  getAdherence: jest.fn(),
  getTodayReminders: jest.fn(),
  markReminderSkipped: jest.fn(),
  markReminderTaken: jest.fn(),
  undoReminderDose: jest.fn()
}));

const medication = { id: 1, name: "Metformina", dose_label: "500 mg", is_stock_low: false };
const lowMedication = { id: 2, name: "Losartan", dose_label: "50 mg", stock_quantity: 3, is_stock_low: true };
const morning = { id: 2, medication_id: 1, time_of_day: "08:00", is_active: true, medication, today_status: "pending" };
const night = { id: 3, medication_id: 1, time_of_day: "20:00", is_active: true, medication, today_status: "pending", instructions: "Con la cena" };
const emptyAdherence = { days: [], scheduled: 0, taken: 0, skipped: 0, missed: 0, rate: null };

// Etiqueta con la hora tal como la dice la app, sin que los espacios se partan.
const at = (label, time) => `${label}, ${formatTime(time)}`;

async function render(props) {
  let screen;
  await act(async () => {
    screen = create(<HomeScreen onNavigate={jest.fn()} onOpenMedication={jest.fn()} {...props} />);
  });
  mounted.push(screen);
  return screen;
}

let mounted = [];

describe("HomeScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 22, 9, 0));
    forgetProfile();
    getMedications.mockResolvedValue([medication]);
    getTodayReminders.mockResolvedValue([morning, night]);
    getAdherence.mockResolvedValue(emptyAdherence);
    markReminderTaken.mockResolvedValue({});
  });

  afterEach(() => {
    act(() => mounted.forEach((screen) => screen.unmount()));
    mounted = [];
    jest.useRealTimers();
  });

  it("tells how many doses are left and marks the late one", async () => {
    const screen = await render();

    expect(visibleText(screen)).toEqual(expect.arrayContaining(["Te quedan 2 tomas hoy", "Toma atrasada"]));
    // La toma de la noche espera su hora: todavía no se puede registrar por error.
    expect(findButton(screen, at("Registrar la toma de Metformina", "20:00"))).toBeUndefined();
  });

  it("confirms the dose and opens the next one", async () => {
    const screen = await render();
    getTodayReminders.mockResolvedValue([{ ...morning, today_status: "taken" }, night]);

    await press(screen, at("Registrar la toma de Metformina", "08:00"));

    expect(markReminderTaken).toHaveBeenCalledWith(2);
    expect(findButton(screen, at("Registrar la toma de Metformina", "20:00"))).toBeDefined();
    expect(visibleText(screen)).toEqual(expect.arrayContaining(["Te queda 1 toma hoy", "Tomada", "Con la cena", "La tomé antes de la hora"]));
    // La siguiente aún no llega: posponerla no tiene sentido.
    expect(findButton(screen, "Avisar en 10 minutos: Metformina")).toBeUndefined();
  });

  it("registers together the medicines of the same hour", async () => {
    getTodayReminders.mockResolvedValue([morning, { ...morning, id: 7, medication_id: 2, medication: lowMedication }]);
    const screen = await render();

    await press(screen, at("Registrar la toma de Metformina y Losartan", "08:00"));

    expect(markReminderTaken.mock.calls).toEqual([[2], [7]]);
  });

  it("asks for the alarm again, skips and corrects a dose", async () => {
    getTodayReminders.mockResolvedValue([{ ...night, today_status: "taken" }, morning]);
    const screen = await render();

    await press(screen, "Avisar en 10 minutos: Metformina");
    expect(snoozeDoses).toHaveBeenCalledWith([morning]);

    await press(screen, "Hoy no se toma: Metformina");
    expect(markReminderSkipped).toHaveBeenCalledWith(2);

    await press(screen, "Corregir la toma de Metformina");
    expect(undoReminderDose).toHaveBeenCalledWith(3);
  });

  it("celebrates when every dose of the day is registered", async () => {
    getTodayReminders.mockResolvedValue([{ ...morning, today_status: "taken" }, { ...night, today_status: "skipped" }]);

    const screen = await render();

    expect(visibleText(screen)).toEqual(expect.arrayContaining(["Ya terminaste las tomas de hoy", "Hoy no se toma"]));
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

    expect(visibleText(screen)).toContain("En estos 7 días: 3 de 4 tomas. Pospusiste 2 alarmas.");
    expect(visibleText(screen)).toContain("1/2");
    expect(screen.root.findAll((node) => node.props.accessibilityLabel === "Domingo: 2 de 2 tomadas").length).toBeGreaterThan(0);
  });

  it("warns about the medicine that is running out and opens it", async () => {
    getMedications.mockResolvedValue([medication, lowMedication]);
    const onOpenMedication = jest.fn();
    const screen = await render({ onOpenMedication });

    await press(screen, "Quedan 3 unidades de Losartan. Ver");

    expect(onOpenMedication).toHaveBeenCalledWith(2);
  });

  it("counts the medicines running out when naming them all would fill the screen", async () => {
    getMedications.mockResolvedValue(["Losartan", "Metformina", "Atorvastatina"].map((name, id) => ({ ...lowMedication, id, name })));
    const text = visibleText(await render());

    expect(text).toContain("Queda poco de 3 medicinas");
  });

  it("does not draw the day again when nothing changed", async () => {
    await render();
    const drawn = jest.spyOn(require("./HomeParts"), "DayBox");
    getMedications.mockResolvedValue([{ ...medication }]);
    getTodayReminders.mockResolvedValue([{ ...morning }, { ...night }]);

    await act(async () => notifyDataChanged());
    expect(getTodayReminders).toHaveBeenCalledTimes(2);
    expect(drawn).not.toHaveBeenCalled();

    getTodayReminders.mockResolvedValue([{ ...morning, today_status: "taken" }, night]);
    await act(async () => notifyDataChanged());
    expect(drawn).toHaveBeenCalled();
    drawn.mockRestore();
  });

  it("recovers by itself when the connection comes back", async () => {
    getTodayReminders.mockRejectedValue(new Error("MediVoz no tiene conexión."));
    const screen = await render();
    expect(visibleText(screen)).toContain("MediVoz no tiene conexión.");

    getTodayReminders.mockResolvedValue([morning, night]);
    await act(async () => jest.advanceTimersByTime(15000));

    expect(visibleText(screen)).toContain("Te quedan 2 tomas hoy");
    expect(visibleText(screen)).not.toContain("MediVoz no tiene conexión.");
  });

  it("says where the person is looking that the dose was not saved", async () => {
    markReminderTaken.mockRejectedValue(new Error("MediVoz no tiene conexión."));
    const screen = await render();

    await press(screen, at("Registrar la toma de Metformina", "08:00"));

    expect(getToast()).toMatchObject({ message: "No se guardó. MediVoz no tiene conexión.", tone: "danger" });
  });

  it("guides a new user to register the first medication", async () => {
    getMedications.mockResolvedValue([]);
    getTodayReminders.mockResolvedValue([]);
    const onNavigate = jest.fn();
    const onOpenMedication = jest.fn();
    const screen = await render({ onNavigate, onOpenMedication });

    expect(visibleText(screen)).toContain("Empecemos con tus medicinas");
    await press(screen, "Agregar una medicina");
    await press(screen, "Prefiero decirlo hablando");

    expect(onOpenMedication).toHaveBeenCalledWith("new");
    expect(onNavigate).toHaveBeenCalledWith("voice");
  });

  it("does not say the day is free when it could not be loaded", async () => {
    getTodayReminders.mockRejectedValue(new Error("No hay conexión con MediVoz."));

    const screen = await render();

    expect(visibleText(screen)).toEqual(expect.arrayContaining(["No pudimos cargar las tomas de hoy", "No hay conexión con MediVoz."]));
    expect(findButton(screen, "Reintentar")).toBeDefined();
  });

  it("lets a family member follow the day without changing anything", async () => {
    setProfile("family", { id: 2, name: "María" });
    getMedications.mockResolvedValue([medication, lowMedication]);
    const onNavigate = jest.fn();
    const screen = await render({ onNavigate });

    expect(visibleText(screen)).toContain("A María le quedan 2 tomas hoy");
    const labels = screen.root.findAll(isPressable).map((button) => button.props.accessibilityLabel);
    expect(new Set(labels)).toEqual(new Set(["Cambiar de persona", "Salud de María"]));
    await press(screen, "Cambiar de persona");
    expect(onNavigate).toHaveBeenCalledWith("people");
  });

  it("lets a caregiver confirm the dose of the person in their care", async () => {
    setProfile("caregiver", { id: 2, name: "María" });
    const screen = await render({ onBack: jest.fn() });

    await press(screen, at("Registrar la toma de Metformina", "08:00"));

    expect(markReminderTaken).toHaveBeenCalledWith(2);
    expect(visibleText(screen)).toContain("Todas las personas");
  });
});
