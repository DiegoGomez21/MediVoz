import React from "react";
import { act, create } from "react-test-renderer";

import { findButton, press, visibleText } from "../../testUtils";
import { getProfiles } from "../profiles/profilesService";
import { getTodayReminders, markReminderTaken } from "../reminders/remindersService";
import { CaregiverScreen } from "./CaregiverScreen";

jest.mock("../profiles/profilesService", () => ({ getProfiles: jest.fn() }));
jest.mock("../reminders/remindersService", () => ({ getTodayReminders: jest.fn(), markReminderTaken: jest.fn(), undoReminderDose: jest.fn() }));

const dose = (id, time_of_day, name, today_status = "pending") => ({ id, time_of_day, today_status, medication: { name } });

describe("CaregiverScreen", () => {
  let screen;
  let days;

  async function render(props) {
    await act(async () => {
      screen = create(<CaregiverScreen onAddPerson={jest.fn()} onOpenPerson={jest.fn()} {...props} />);
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 22, 9, 0));
    days = { 1: [dose(10, "08:00", "Losartán"), dose(11, "20:00", "Metformina")], 2: [dose(20, "14:00", "Omeprazol")] };
    getProfiles.mockResolvedValue([{ id: 1, name: "Carmen" }, { id: 2, name: "José" }]);
    getTodayReminders.mockImplementation((id) => Promise.resolve(days[id]));
    markReminderTaken.mockResolvedValue({});
  });

  afterEach(() => {
    act(() => screen.unmount());
    jest.useRealTimers();
  });

  it("says first who has a late dose", async () => {
    await render();

    expect(visibleText(screen)).toContain("Carmen tiene una toma atrasada");
    expect(findButton(screen, "Registrar la toma de José: Omeprazol")).toBeUndefined();
  });

  it("registers the late dose for that person", async () => {
    await render();
    days[1] = [dose(10, "08:00", "Losartán", "taken"), days[1][1]];

    await press(screen, "Registrar la toma de Carmen: Losartán");

    expect(markReminderTaken.mock.calls).toEqual([[10, 1]]);
    expect(visibleText(screen)).toContain("Todo va bien por ahora");
  });

  it("opens the day of a person and adds another one", async () => {
    const onOpenPerson = jest.fn();
    const onAddPerson = jest.fn();
    await render({ onAddPerson, onOpenPerson });

    await press(screen, "Ver el día de José");
    await press(screen, "Agregar otra persona");

    expect(onOpenPerson).toHaveBeenCalledWith(expect.objectContaining({ id: 2, name: "José" }));
    expect(onAddPerson).toHaveBeenCalled();
  });

  it("explains when the day could not be loaded", async () => {
    getProfiles.mockRejectedValue(new Error("No hay conexión con MediVoz."));

    await render();

    expect(visibleText(screen)).toEqual(expect.arrayContaining(["No pudimos cargar las tomas de hoy", "No hay conexión con MediVoz."]));
  });
});
