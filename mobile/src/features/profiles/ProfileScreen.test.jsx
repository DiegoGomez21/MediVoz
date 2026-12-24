import React from "react";
import { act, create } from "react-test-renderer";

import { forgetProfile, getProfile, setProfile } from "../../profile/profileStore";
import { findButton, press, typeInto, visibleText } from "../../testUtils";
import { createProfile, getProfiles } from "./profilesService";
import { ProfileScreen } from "./ProfileScreen";

jest.mock("./ScanScreen", () => ({ ScanScreen: () => "Conectar celular" }));
jest.mock("./profilesService", () => ({ createProfile: jest.fn(), getProfiles: jest.fn() }));

async function render(props) {
  let screen;
  await act(async () => {
    screen = create(<ProfileScreen onDone={jest.fn()} {...props} />);
  });
  return screen;
}

describe("ProfileScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    forgetProfile();
    getProfiles.mockResolvedValue([{ id: 1, name: "Diego", role: "patient" }, { id: 2, name: "María", role: "caregiver" }, { id: 3, name: "José", role: "family" }]);
  });

  it("asks who uses the phone and lets a caregiver pick the person", async () => {
    const onDone = jest.fn();
    const screen = await render({ onDone });
    expect(visibleText(screen)).toContain("¿Quién usa este celular?");

    await press(screen, "Soy cuidador");
    expect(visibleText(screen)).toContain("¿A quién cuidas?");
    await press(screen, "Elegir a María");

    expect(getProfile()).toEqual({ role: "caregiver", profileId: 2, name: "María", access: "caregiver" });
    expect(onDone).toHaveBeenCalled();
  });

  it("adds a person by name", async () => {
    createProfile.mockResolvedValue({ id: 3, name: "Rosa", role: "caregiver" });
    const screen = await render();

    await press(screen, "Soy cuidador");
    expect(findButton(screen, "Elegir a José")).toBeUndefined();
    await typeInto(screen, "Nombre", " Rosa ");
    await press(screen, "Agregar");

    expect(createProfile).toHaveBeenCalledWith("Rosa", "caregiver");
    expect(getProfile()).toEqual({ role: "caregiver", profileId: 3, name: "Rosa", access: "caregiver" });
  });

  it("creates the person who takes the medicines", async () => {
    getProfiles.mockResolvedValue([]);
    createProfile.mockResolvedValue({ id: 1, name: "Diego", role: "patient" });
    const screen = await render();

    await press(screen, "Yo tomo las medicinas");
    await typeInto(screen, "Nombre", "Diego");
    await press(screen, "Continuar");

    expect(createProfile).toHaveBeenCalledWith("Diego", "patient");
    expect(getProfile()).toMatchObject({ role: "patient", profileId: 1 });
  });

  it("lets a family member in only with another phone's code", async () => {
    const screen = await render();

    await press(screen, "Soy familiar");
    expect(findButton(screen, "Agregar")).toBeUndefined();
    expect(findButton(screen, "Elegir a José")).toBeDefined();
    await press(screen, "Conectar con otro celular");

    expect(JSON.stringify(screen.toJSON())).toContain("Conectar celular");
  });

  it("opens on the list of people when only the person changes", async () => {
    setProfile("caregiver", { id: 1, name: "Diego" });
    const screen = await render({ startAtPeople: true });

    expect(visibleText(screen)).toContain("¿A quién cuidas?");
  });
});
