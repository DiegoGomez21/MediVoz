import AsyncStorage from "@react-native-async-storage/async-storage";
import React from "react";
import { BackHandler } from "react-native";
import { act, create } from "react-test-renderer";

import { forgetProfile, getProfile, setProfile } from "./src/profile/profileStore";
import { CONSENT_VERSION, getSettings, restoreDefaultsSilently, updateSetting } from "./src/settings/settingsStore";
import { press } from "./src/testUtils";

import App from "./App";

jest.mock("./src/features/voice/voiceService", () => ({ discardOldRecordings: jest.fn(), prepareSound: jest.fn() }));
jest.mock("./src/features/home/HomeScreen", () => ({
  HomeScreen: ({ onOpenMedication }) => {
    const { Pressable, Text: MockText } = require("react-native");
    const { useScreenActions: mockUseScreenActions } = require("./src/navigation/ScreenActions");
    const { openSettings } = mockUseScreenActions();
    return (
      <>
        <Pressable accessibilityLabel="Abrir ajustes" onPress={openSettings}>
          <MockText>Inicio activo</MockText>
        </Pressable>
        <Pressable accessibilityLabel="Ver Losartán" onPress={() => onOpenMedication(4)} />
      </>
    );
  }
}));
jest.mock("./src/features/profiles/ProfileScreen", () => ({ ProfileScreen: () => "Elige quién usa MediVoz" }));
jest.mock("./src/features/home/CaregiverScreen", () => ({
  CaregiverScreen: ({ onOpenPerson }) => {
    const { Pressable, Text: MockText } = require("react-native");
    return (
      <Pressable accessibilityLabel="Ver a María" onPress={() => onOpenPerson({ id: 2, name: "María" })}>
        <MockText>Personas a cargo</MockText>
      </Pressable>
    );
  }
}));
jest.mock("./src/features/medications/MedicationsScreen", () => ({
  MedicationsScreen: ({ initialView }) => {
    const { useState } = require("react");
    const { Pressable, Text: MockText } = require("react-native");
    const [view, setView] = useState(initialView);
    return (
      <Pressable accessibilityLabel="Ver otra medicina" onPress={() => setView(9)}>
        <MockText>{`Medicinas activas ${view}`}</MockText>
      </Pressable>
    );
  }
}));
jest.mock("./src/features/voice/VoiceAssistantScreen", () => ({
  VoiceAssistantScreen: ({ startRequest }) => (startRequest ? "Asistente activo con llamada" : "Asistente activo")
}));
jest.mock("./src/features/settings/SettingsScreen", () => ({
  SettingsScreen: ({ onBack }) => {
    const { Pressable, Text: MockText } = require("react-native");
    return (
      <Pressable accessibilityLabel="Volver" onPress={onBack}>
        <MockText>Ajustes activos</MockText>
      </Pressable>
    );
  }
}));

function content(app) {
  return JSON.stringify(app.toJSON());
}

describe("App", () => {
  let app;
  let backHandlers;

  async function open() {
    await act(async () => {
      app = create(<App />);
    });
  }

  async function pressHardwareBack() {
    let handled;
    await act(async () => {
      handled = backHandlers[backHandlers.length - 1]();
    });
    return handled;
  }

  beforeEach(() => {
    updateSetting("acceptedConsent", CONSENT_VERSION);
    setProfile("patient", { id: 1, name: "Diego" });
    backHandlers = [];
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
      backHandlers.push(handler);
      return { remove: () => { backHandlers = backHandlers.filter((item) => item !== handler); } };
    });
  });

  afterEach(() => {
    act(() => app.unmount());
    jest.restoreAllMocks();
  });

  it("asks for consent before anything else, and remembers a no to the AI", async () => {
    restoreDefaultsSilently();
    await AsyncStorage.clear();
    await open();
    expect(content(app)).toContain("Antes de empezar");
    expect(content(app)).not.toContain("Inicio activo");

    await press(app, "Acepto, sin enviar mi voz");

    expect(content(app)).toContain("Inicio activo");
    expect(getSettings()).toMatchObject({ acceptedConsent: CONSENT_VERSION, aiEnabled: false });
  });

  it("starts on the home section and changes to the medicines", async () => {
    await open();

    expect(content(app)).toContain("Inicio activo");

    await press(app, "Abrir medicinas");

    expect(content(app)).toContain("Medicinas activas null");
  });

  it("opens the voice assistant section", async () => {
    await open();

    await press(app, "Abrir asistente de voz");

    expect(content(app)).toContain("Asistente activo con llamada");
  });

  it("opens the settings from a screen and returns to where the user was", async () => {
    await open();
    await press(app, "Abrir medicinas");
    await press(app, "Abrir hoy");
    await press(app, "Abrir ajustes");

    expect(content(app)).toContain("Ajustes activos");

    await press(app, "Volver");

    expect(content(app)).toContain("Inicio activo");
  });

  it("opens a medicine from the day, and the whole list from the bar", async () => {
    await open();

    await press(app, "Ver Losartán");
    expect(content(app)).toContain("Medicinas activas 4");

    await press(app, "Abrir medicinas");
    expect(content(app)).toContain("Medicinas activas null");

    await press(app, "Ver otra medicina");
    expect(content(app)).toContain("Medicinas activas 9");
    await press(app, "Abrir medicinas");
    expect(content(app)).toContain("Medicinas activas null");
  });

  it("takes a caregiver from everyone in their care to one person and back", async () => {
    setProfile("caregiver", { id: 1, name: "Diego" });
    await open();
    expect(content(app)).toContain("Personas a cargo");

    await press(app, "Ver a María");
    expect(content(app)).toContain("Inicio activo");
    expect(getProfile()).toEqual({ role: "caregiver", profileId: 2, name: "María" });

    expect(await pressHardwareBack()).toBe(true);
    expect(content(app)).toContain("Personas a cargo");
  });

  it("uses the Android back button to return home instead of closing the app", async () => {
    await open();
    await press(app, "Abrir medicinas");

    expect(await pressHardwareBack()).toBe(true);
    expect(content(app)).toContain("Inicio activo");
    // En el inicio, "atrás" sale de la app como espera el sistema.
    expect(await pressHardwareBack()).toBe(false);
  });

  it("asks who uses the phone before anything else", async () => {
    forgetProfile();
    await open();

    expect(content(app)).toContain("Elige quién usa MediVoz");
    expect(content(app)).not.toContain("Inicio activo");
  });

  it("shows a family member only the day, without the bar that leads to the editing screens", async () => {
    setProfile("family", { id: 2, name: "María" });
    await open();

    expect(content(app)).toContain("Inicio activo");
    expect(app.root.findAll((node) => node.props.accessibilityRole === "tablist")).toHaveLength(0);
  });
});
