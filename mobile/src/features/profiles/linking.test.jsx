import React from "react";
import { act, create } from "react-test-renderer";

import { deleteRequest, getJson, postJson } from "../../api/client";
import { forgetProfile, getProfile, roleFor, setProfile } from "../../profile/profileStore";
import { findButton, press, typeInto, visibleText } from "../../testUtils";
import { DataScreen } from "./DataScreen";
import { codeFrom, codeFromQr, qrTextOf } from "./inviteCode";
import { ScanScreen } from "./ScanScreen";

jest.mock("../../api/client", () => ({ API_URL: "http://api", deleteRequest: jest.fn(), getJson: jest.fn(), patchJson: jest.fn(), postJson: jest.fn() }));
let mockScan;
jest.mock("expo-camera", () => ({
  CameraView: ({ onBarcodeScanned }) => {
    mockScan = onBarcodeScanned;
    return null;
  },
  useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()]
}));

const MARIA = { id: 2, name: "María", role: "caregiver" };
const PHONE = { id: 10, role: "caregiver", linked_at: "2026-12-24T10:00:00", is_this_device: true };
const FAMILY_PHONE = { id: 11, role: "family", linked_at: "2026-12-24T10:00:00", is_this_device: false };

let screen;
async function render(element) {
  await act(async () => {
    screen = create(element);
  });
  return screen;
}

describe("linking phones", () => {
  let people;
  let phones;
  beforeEach(() => {
    jest.clearAllMocks();
    people = [MARIA];
    phones = [PHONE];
    getJson.mockImplementation(async (path) => (path === "/profiles" ? people : phones));
    setProfile("caregiver", MARIA);
  });
  afterEach(async () => {
    await act(async () => screen?.unmount());
    screen = null;
    jest.useRealTimers();
    forgetProfile();
  });

  it("reads only MediVoz codes from the camera, and typed ones with or without the dash", () => {
    expect(codeFromQr(qrTextOf("ABCD2345"))).toBe("ABCD2345");
    expect(codeFromQr("https://example.com/ABCD2345")).toBeNull();
    expect(codeFrom(" abcd-2345 ")).toBe("ABCD2345");
    expect(codeFrom("ABC")).toBeNull();
  });

  it("chooses how the phone is used from what it may do", () => {
    expect(roleFor([{ role: "family" }, { role: "family" }])).toBe("family");
    expect(roleFor([{ role: "patient" }])).toBe("patient");
    expect(roleFor([{ role: "patient" }, { role: "family" }])).toBe("caregiver");
  });

  it("links this phone once per scanned code and opens on the person it received", async () => {
    const jose = { id: 5, name: "José", role: "family" };
    people = [jose];
    postJson.mockResolvedValue([jose]);
    const onDone = jest.fn();
    await render(<ScanScreen onBack={jest.fn()} onDone={onDone} />);

    await act(async () => {
      mockScan({ data: "MEDIVOZ:ABCD2345" });
      mockScan({ data: "MEDIVOZ:ABCD2345" });
    });

    expect(postJson).toHaveBeenCalledTimes(1);
    expect(postJson).toHaveBeenCalledWith("/invites/redeem", { code: "ABCD2345" });
    expect(getProfile()).toEqual({ role: "family", profileId: 5, name: "José", access: "family" });
    expect(onDone).toHaveBeenCalled();
  });

  it("explains a code that no longer works and stays on the screen", async () => {
    postJson.mockRejectedValue(new Error("Ese código ya no sirve."));
    const onDone = jest.fn();
    await render(<ScanScreen onBack={jest.fn()} onDone={onDone} />);

    await typeInto(screen, "Código", "abcd-2345");
    await press(screen, "Conectar");

    expect(visibleText(screen)).toContain("Ese código ya no sirve.");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("shows a code for a family member and says when the other phone connects", async () => {
    jest.useFakeTimers();
    postJson.mockResolvedValue({ code: "ABCD2345" });
    await render(<DataScreen onBack={jest.fn()} />);

    await press(screen, "Conectar: Un familiar");
    expect(postJson).toHaveBeenCalledWith("/invites", { profile_id: 2, role: "family" });
    expect(visibleText(screen)).toContain("ABCD-2345");

    phones = [PHONE, FAMILY_PHONE];
    await act(async () => jest.advanceTimersByTimeAsync(4000));

    expect(visibleText(screen)).not.toContain("ABCD-2345");
    expect(visibleText(screen)).toContain("Familiar: solo mira");
  });

  it("erases everything about a person only after confirming, and asks again who uses the phone", async () => {
    await render(<DataScreen onBack={jest.fn()} />);

    await press(screen, "Borrar todos los datos");
    expect(deleteRequest).not.toHaveBeenCalled();
    people = [];
    await press(screen, "Confirmar: Borrar todos los datos");

    expect(deleteRequest).toHaveBeenCalledWith("/profiles/2");
    expect(getProfile().role).toBeNull();
  });

  it("lets a family member only disconnect their own phone", async () => {
    people = [{ ...MARIA, role: "family" }];
    phones = [{ ...FAMILY_PHONE, is_this_device: true }, { ...PHONE, is_this_device: false }];
    await render(<DataScreen onBack={jest.fn()} />);

    expect(findButton(screen, "Desconectar este celular")).toBeDefined();
    expect(findButton(screen, "Quitar: Cuidador")).toBeUndefined();
    expect(findButton(screen, "Borrar todos los datos")).toBeUndefined();
    expect(findButton(screen, "Conectar: Un familiar")).toBeUndefined();
  });
});
