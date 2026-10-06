import React from "react";
import { Pressable } from "react-native";
import { act, create } from "react-test-renderer";

import App from "./App";

jest.mock("./src/features/medications/MedicationsScreen", () => ({
  MedicationsScreen: () => "Medicamentos activos"
}));
jest.mock("./src/features/reminders/RemindersScreen", () => ({
  RemindersScreen: () => "Recordatorios activos"
}));
jest.mock("./src/features/voice/VoiceAssistantScreen", () => ({
  VoiceAssistantScreen: () => "Asistente activo"
}));

describe("App", () => {
  it("changes between medication and reminder sections", async () => {
    let app;

    await act(async () => {
      app = create(<App />);
    });

    expect(JSON.stringify(app.toJSON())).toContain("Medicamentos activos");
    const remindersTab = app.root
      .findAllByType(Pressable)
      .find((button) => button.props.accessibilityLabel === "Abrir recordatorios");

    await act(async () => {
      remindersTab.props.onPress();
    });

    expect(JSON.stringify(app.toJSON())).toContain("Recordatorios activos");
  });

  it("opens the voice assistant section", async () => {
    let app;

    await act(async () => {
      app = create(<App />);
    });
    const voiceTab = app.root
      .findAllByType(Pressable)
      .find((button) => button.props.accessibilityLabel === "Abrir asistente de voz");

    await act(async () => {
      voiceTab.props.onPress();
    });

    expect(JSON.stringify(app.toJSON())).toContain("Asistente activo");
  });
});
