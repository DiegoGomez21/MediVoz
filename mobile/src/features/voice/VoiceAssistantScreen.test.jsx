import React from "react";
import { Pressable, TextInput } from "react-native";
import { act, create } from "react-test-renderer";

import { runVoiceCommand, speak } from "./voiceService";
import { VoiceAssistantScreen } from "./VoiceAssistantScreen";

jest.mock("./voiceService", () => ({
  runVoiceCommand: jest.fn(),
  speak: jest.fn(),
  stopSpeaking: jest.fn()
}));

function findButton(screen, label) {
  return screen.root.findAllByType(Pressable).find((button) => button.props.accessibilityLabel === label);
}

function visibleText(screen) {
  return screen.root.findAllByType("Text").map((node) => node.props.children);
}

describe("VoiceAssistantScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("sends a typed command, shows the answer and speaks it", async () => {
    runVoiceCommand.mockResolvedValue({ intent: "registrar_toma", success: true, response_text: "Listo, registré la toma." });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      screen.root.findByType(TextInput).props.onChangeText("ya tomé la metformina");
    });
    await act(async () => {
      await findButton(screen, "Enviar instrucción").props.onPress();
    });

    expect(runVoiceCommand).toHaveBeenCalledWith("ya tomé la metformina");
    expect(visibleText(screen)).toEqual(expect.arrayContaining(["ya tomé la metformina", "Listo, registré la toma."]));
    expect(speak).toHaveBeenCalledWith("Listo, registré la toma.");
    expect(screen.root.findByType(TextInput).props.value).toBe("");
  });

  it("runs a suggested command with one tap", async () => {
    runVoiceCommand.mockResolvedValue({ intent: "proxima_toma", success: true, response_text: "Lo siguiente es Metformina." });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Usar sugerencia: ¿Qué medicamento sigue?").props.onPress();
    });

    expect(runVoiceCommand).toHaveBeenCalledWith("¿Qué medicamento sigue?");
  });

  it("does not speak when spoken responses are muted", async () => {
    runVoiceCommand.mockResolvedValue({ intent: "ayuda", success: true, response_text: "Puedes decirme..." });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      findButton(screen, "Silenciar respuestas habladas").props.onPress();
    });
    await act(async () => {
      await findButton(screen, "Usar sugerencia: Ayuda").props.onPress();
    });

    expect(visibleText(screen)).toContain("Puedes decirme...");
    expect(speak).not.toHaveBeenCalled();
  });

  it("asks for an instruction when the input is empty", async () => {
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Enviar instrucción").props.onPress();
    });

    expect(runVoiceCommand).not.toHaveBeenCalled();
    expect(visibleText(screen)).toContain("Escribe o dicta una instrucción.");
  });

  it("shows the API error when the backend is unreachable", async () => {
    runVoiceCommand.mockRejectedValue(new Error("API request failed with status 500"));
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Usar sugerencia: Ayuda").props.onPress();
    });

    expect(visibleText(screen)).toContain("API request failed with status 500");
  });
});
