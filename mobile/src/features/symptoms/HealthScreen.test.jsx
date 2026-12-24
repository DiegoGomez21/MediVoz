import React from "react";
import { act, create } from "react-test-renderer";

import { deleteRequest, getJson, postJson, putJson } from "../../api/client";
import { forgetProfile, setProfile } from "../../profile/profileStore";
import { findButton, press, typeInto, visibleText } from "../../testUtils";
import { HealthScreen } from "./HealthScreen";
import { formatBirthDate, parseBirthDate } from "./symptomsService";

jest.mock("../../api/client", () => ({ deleteRequest: jest.fn(), getJson: jest.fn(), onDataChanged: () => () => {}, postJson: jest.fn(), putJson: jest.fn() }));

const MEDICAL = { birth_date: "1948-05-02", blood_type: "O+", allergies: "penicilina", conditions: null, emergency_name: null, emergency_phone: null };

let screen;

async function render() {
  await act(async () => {
    screen = create(<HealthScreen onBack={jest.fn()} />);
  });
  return screen;
}

describe("HealthScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getJson.mockImplementation(async (path) => (path.startsWith("/symptoms") ? [{ id: 1, name: "Mareo", intensity: 2, note: null, occurred_at: "2026-12-24T10:00:00" }] : MEDICAL));
    setProfile("caregiver", { id: 4, name: "Ana", role: "patient" });
  });
  afterEach(() => {
    act(() => screen.unmount());
    forgetProfile();
  });

  it("lets caregivers record their own symptom", async () => {
    postJson.mockResolvedValue({});
    const screen = await render();
    expect(visibleText(screen)).toContain("Tu salud");
    expect(visibleText(screen)).toContain("Mareo, moderado");

    await press(screen, "Falta de aire");
    expect(visibleText(screen)).toContain("Si empezó de repente o es muy fuerte, no esperes: llama al 123.");
    await press(screen, "Anotar síntoma");

    expect(postJson).toHaveBeenCalledWith("/symptoms", { name: "Falta de aire", intensity: null, note: null });
  });

  it("shows the latest symptoms and the rest on request", async () => {
    const many = Array.from({ length: 25 }, (_, index) => ({ id: index + 1, name: `Dolor ${index + 1}`, intensity: null, note: null, occurred_at: "2026-12-24T10:00:00" }));
    getJson.mockImplementation(async (path) => (path.startsWith("/symptoms") ? many : MEDICAL));
    const screen = await render();
    expect(visibleText(screen)).toContain("Dolor 10");
    expect(visibleText(screen)).not.toContain("Dolor 11");

    await press(screen, "Ver más síntomas");

    expect(visibleText(screen)).toContain("Dolor 25");
    expect(findButton(screen, "Ver más síntomas")).toBeUndefined();
  });

  it("saves the medical data and rejects an impossible date", async () => {
    putJson.mockResolvedValue({});
    const screen = await render();
    await press(screen, "Editar datos médicos");

    await typeInto(screen, "Fecha de nacimiento", "31/2/1948");
    await press(screen, "Guardar datos médicos");
    expect(putJson).not.toHaveBeenCalled();

    await typeInto(screen, "Fecha de nacimiento", "3/5/1948");
    await press(screen, "Guardar datos médicos");
    expect(putJson).toHaveBeenCalledWith("/profiles/4/medical", { ...MEDICAL, birth_date: "1948-05-03" });
  });

  it("shows a family member the same without changing anything", async () => {
    setProfile("family", { id: 4, name: "Ana", role: "family" });
    const screen = await render();

    expect(visibleText(screen)).toEqual(expect.arrayContaining(["Salud de Ana", "Mareo, moderado", "penicilina"]));
    expect(findButton(screen, "Anotar síntoma")).toBeUndefined();
    expect(findButton(screen, "Borrar Mareo")).toBeUndefined();
    expect(findButton(screen, "Editar datos médicos")).toBeUndefined();
    expect(deleteRequest).not.toHaveBeenCalled();
  });

  it("reads and writes birth dates the way people say them", () => {
    expect(parseBirthDate("2/5/1948")).toBe("1948-05-02");
    expect(parseBirthDate(" ")).toBeNull();
    expect(parseBirthDate("1948")).toBeUndefined();
    expect(parseBirthDate("2/5/2999")).toBeUndefined();
    expect(formatBirthDate("1948-05-02")).toBe("2/5/1948");
  });
});
