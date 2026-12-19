import React from "react";
import { TextInput } from "react-native";
import { act, create } from "react-test-renderer";

import { getSettings } from "../../settings/settingsStore";
import { isPressable } from "../../testUtils";

import { requestRecordingPermissionsAsync } from "expo-audio";

import { runVoiceCommand, speak, transcribeRecording } from "./voiceService";
import { VoiceAssistantScreen } from "./VoiceAssistantScreen";
import { audioLevelOf } from "./useVoiceAssistantViewModel";

jest.mock("./voiceService", () => ({
  runVoiceCommand: jest.fn(),
  speak: jest.fn(),
  stopSpeaking: jest.fn(),
  transcribeRecording: jest.fn()
}));

const mockRecorder = { prepareToRecordAsync: jest.fn(), record: jest.fn(), stop: jest.fn(), uri: "file:///cache/recording-1.m4a" };
const mockRecorderState = { metering: -20, durationMillis: 4000 };
jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  requestRecordingPermissionsAsync: jest.fn(),
  setAudioModeAsync: jest.fn(),
  useAudioRecorder: () => mockRecorder,
  useAudioRecorderState: () => mockRecorderState
}));

function findButton(screen, label) {
  return screen.root.findAll(isPressable).find((button) => button.props.accessibilityLabel === label);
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
    // La preferencia queda guardada en Ajustes para la próxima vez.
    expect(getSettings().speechEnabled).toBe(false);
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
    runVoiceCommand.mockRejectedValue(new Error("No hay conexión con MediVoz."));
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Usar sugerencia: Ayuda").props.onPress();
    });

    expect(visibleText(screen)).toContain("No hay conexión con MediVoz.");
  });

  describe("when the assistant asks for missing information", () => {
    const pending = { intent: "crear_recordatorio", slot: "time", medication_id: 1, time_of_day: null, attempts: 1 };

    async function askQuestion() {
      runVoiceCommand.mockResolvedValueOnce({ intent: "crear_recordatorio", success: false, response_text: "¿A qué hora?", pending });
      let screen;
      await act(async () => {
        screen = create(<VoiceAssistantScreen />);
      });
      await act(async () => {
        screen.root.findByType(TextInput).props.onChangeText("recuérdame el ibuprofeno");
      });
      await act(async () => {
        await findButton(screen, "Enviar instrucción").props.onPress();
      });
      return screen;
    }

    async function send(screen, text) {
      await act(async () => {
        screen.root.findByType(TextInput).props.onChangeText(text);
      });
      await act(async () => {
        await findButton(screen, "Enviar instrucción").props.onPress();
      });
    }

    it("sends the pending question back with the next answer and clears it when done", async () => {
      const screen = await askQuestion();
      expect(runVoiceCommand).toHaveBeenLastCalledWith("recuérdame el ibuprofeno");
      expect(findButton(screen, "Cancelar la pregunta")).toBeDefined();

      runVoiceCommand.mockResolvedValueOnce({ intent: "crear_recordatorio", success: true, response_text: "Listo.", pending: null });
      await send(screen, "a las 8 de la noche");

      expect(runVoiceCommand).toHaveBeenLastCalledWith("a las 8 de la noche", pending);
      expect(findButton(screen, "Cancelar la pregunta")).toBeUndefined();

      runVoiceCommand.mockResolvedValueOnce({ intent: "ayuda", success: true, response_text: "Ayuda", pending: null });
      await send(screen, "ayuda");
      expect(runVoiceCommand).toHaveBeenLastCalledWith("ayuda");
    });

    it("drops the pending question locally when the user cancels", async () => {
      const screen = await askQuestion();

      await act(async () => {
        findButton(screen, "Cancelar la pregunta").props.onPress();
      });

      expect(findButton(screen, "Cancelar la pregunta")).toBeUndefined();
      runVoiceCommand.mockResolvedValueOnce({ intent: "ayuda", success: true, response_text: "Ayuda" });
      await send(screen, "ayuda");
      expect(runVoiceCommand).toHaveBeenLastCalledWith("ayuda");
    });
  });
  it("listens to the person, shows what it heard and answers it", async () => {
    requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    transcribeRecording.mockResolvedValue("ya me tomé el losartán");
    runVoiceCommand.mockResolvedValue({ intent: "registrar_toma", success: true, response_text: "Listo, registré la toma de Losartán." });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Hablar con MediVoz").props.onPress();
    });
    expect(mockRecorder.record).toHaveBeenCalled();
    await act(async () => {
      await findButton(screen, "Terminar de hablar y enviar").props.onPress();
    });

    expect(mockRecorder.stop).toHaveBeenCalled();
    expect(transcribeRecording).toHaveBeenCalledWith("file:///cache/recording-1.m4a");
    expect(runVoiceCommand).toHaveBeenCalledWith("ya me tomé el losartán");
    expect(visibleText(screen)).toEqual(expect.arrayContaining(["ya me tomé el losartán", "Listo, registré la toma de Losartán."]));
    expect(speak).toHaveBeenCalledWith("Listo, registré la toma de Losartán.");
  });

  it("turns the microphone level into a 0 to 1 value for the listening icon", () => {
    expect(audioLevelOf(undefined)).toBe(0);
    expect(audioLevelOf(-160)).toBe(0);
    expect(audioLevelOf(-25)).toBe(0.5);
    expect(audioLevelOf(0)).toBe(1);
    expect(audioLevelOf(6)).toBe(1);
  });

  it("opens the listening panel at once and shows that it hears the voice", async () => {
    requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Hablar con MediVoz").props.onPress();
    });

    expect(screen.root.findAll((node) => node.props.accessibilityLabel === "MediVoz te está escuchando").length).toBeGreaterThan(0);
    expect(visibleText(screen)).toContain("Te escucho...");
    expect(findButton(screen, "Hablar con MediVoz")).toBeUndefined();
  });

  it("drops the recording when the person cancels it", async () => {
    requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Hablar con MediVoz").props.onPress();
    });
    await act(async () => {
      await findButton(screen, "Cancelar la grabación").props.onPress();
    });

    expect(mockRecorder.stop).toHaveBeenCalled();
    expect(transcribeRecording).not.toHaveBeenCalled();
    expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
  });

  it("explains that it needs the microphone when permission is denied", async () => {
    requestRecordingPermissionsAsync.mockResolvedValue({ granted: false });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Hablar con MediVoz").props.onPress();
    });

    expect(mockRecorder.record).not.toHaveBeenCalled();
    expect(visibleText(screen)).toContain("MediVoz necesita permiso para usar el micrófono. Actívalo en los ajustes del teléfono.");
  });

  it("shows the server's explanation when it could not understand the recording", async () => {
    requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    transcribeRecording.mockRejectedValue(new Error("No te entendí. Inténtalo de nuevo, hablando cerca del teléfono."));
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Hablar con MediVoz").props.onPress();
    });
    await act(async () => {
      await findButton(screen, "Terminar de hablar y enviar").props.onPress();
    });

    expect(runVoiceCommand).not.toHaveBeenCalled();
    expect(visibleText(screen)).toContain("No te entendí. Inténtalo de nuevo, hablando cerca del teléfono.");
    expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
  });
});
