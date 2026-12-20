import React from "react";
import { act, create } from "react-test-renderer";

import { forgetProfile, getProfile, setProfile } from "../../profile/profileStore";
import { findButton, press, typeInto, visibleText } from "../../testUtils";
import { createProfile, getProfiles, renameProfile } from "./profilesService";
import { ProfileScreen } from "./ProfileScreen";

jest.mock("./profilesService", () => ({ createProfile: jest.fn(), getProfiles: jest.fn(), renameProfile: jest.fn() }));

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
    getProfiles.mockResolvedValue([{ id: 1, name: "Diego" }, { id: 2, name: "María" }]);
  });

  it("asks who uses the phone and lets a caregiver pick the person", async () => {
    const onDone = jest.fn();
    const screen = await render({ onDone });
    expect(visibleText(screen)).toContain("¿Quién usa este celular?");

    await press(screen, "Soy cuidador");
    expect(visibleText(screen)).toContain("¿A quién cuidas?");
    await press(screen, "Elegir a María");

    expect(getProfile()).toEqual({ role: "caregiver", profileId: 2, name: "María" });
    expect(onDone).toHaveBeenCalled();
  });

  it("adds a person by name", async () => {
    createProfile.mockResolvedValue({ id: 3, name: "Rosa" });
    const screen = await render();

    await press(screen, "Soy familiar");
    await typeInto(screen, "Nombre", " Rosa ");
    await press(screen, "Agregar");

    expect(createProfile).toHaveBeenCalledWith("Rosa");
    expect(getProfile()).toEqual({ role: "family", profileId: 3, name: "Rosa" });
  });

  it("gives the first name to the profile that already holds the saved medications", async () => {
    getProfiles.mockResolvedValue([{ id: 1, name: "Mi perfil" }]);
    renameProfile.mockResolvedValue({ id: 1, name: "Diego" });
    const screen = await render();

    await press(screen, "Yo tomo los medicamentos");
    expect(findButton(screen, "Elegir a Mi perfil")).toBeUndefined();
    await typeInto(screen, "Nombre", "Diego");
    await press(screen, "Continuar");

    expect(renameProfile).toHaveBeenCalledWith(1, "Diego");
    expect(createProfile).not.toHaveBeenCalled();
    expect(getProfile()).toEqual({ role: "patient", profileId: 1, name: "Diego" });
  });

  it("opens on the list of people when only the person changes", async () => {
    setProfile("caregiver", { id: 1, name: "Diego" });
    const screen = await render({ startAtPeople: true });

    expect(visibleText(screen)).toContain("¿A quién cuidas?");
  });
});
