import React from "react";
import { BackHandler } from "react-native";
import { act, create } from "react-test-renderer";

import { forgetProfile, setProfile } from "./src/profile/profileStore";
import { press } from "./src/testUtils";

import App from "./App";

jest.mock("./src/features/home/HomeScreen", () => ({
  HomeScreen: () => {
    const { Pressable, Text: MockText } = require("react-native");
    const { useScreenActions: mockUseScreenActions } = require("./src/navigation/ScreenActions");
    const { openSettings } = mockUseScreenActions();
    return (
      <Pressable accessibilityLabel="Abrir ajustes" onPress={openSettings}>
        <MockText>Inicio activo</MockText>
      </Pressable>
    );
  }
}));
jest.mock("./src/features/profiles/ProfileScreen", () => ({ ProfileScreen: () => "Elige quién usa MediVoz" }));
jest.mock("./src/features/medications/MedicationsScreen", () => ({
  MedicationsScreen: () => "Medicamentos activos"
}));
jest.mock("./src/features/reminders/RemindersScreen", () => ({
  RemindersScreen: () => "Recordatorios activos"
}));
jest.mock("./src/features/inventory/InventoryScreen", () => ({
  InventoryScreen: () => "Inventario activo"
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

  it("starts on the home section and changes to reminders", async () => {
    await open();

    expect(content(app)).toContain("Inicio activo");

    await press(app, "Abrir recordatorios");

    expect(content(app)).toContain("Recordatorios activos");
  });

  it("opens the voice assistant section", async () => {
    await open();

    await press(app, "Abrir asistente de voz");

    expect(content(app)).toContain("Asistente activo con llamada");
  });

  it("opens the settings from a screen and returns to where the user was", async () => {
    await open();
    await press(app, "Abrir inventario");
    expect(content(app)).toContain("Inventario activo");

    await press(app, "Abrir inicio");
    await press(app, "Abrir ajustes");

    expect(content(app)).toContain("Ajustes activos");

    await press(app, "Volver");

    expect(content(app)).toContain("Inicio activo");
  });

  it("uses the Android back button to return home instead of closing the app", async () => {
    await open();
    await press(app, "Abrir medicamentos");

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
