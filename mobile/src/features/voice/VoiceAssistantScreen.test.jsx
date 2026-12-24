import React from "react";
import { TextInput } from "react-native";
import { act, create as createRenderer } from "react-test-renderer";

import { ApiError } from "../../api/client";
import { getSettings, updateSetting } from "../../settings/settingsStore";
import { isPressable } from "../../testUtils";

import { requestRecordingPermissionsAsync } from "expo-audio";

import { snoozeAlarm } from "../notifications/doseNotifications";
import { markReminderTaken } from "../reminders/remindersService";
import { discardRecording, playAlarm, runVoiceChat, runVoiceCommand, speak, stopSpeaking, transcribeRecording } from "./voiceService";
import { VoiceAssistantScreen } from "./VoiceAssistantScreen";
import { audioLevelOf } from "./useVoiceAssistantViewModel";
import { SILENCE_END_MS } from "./speechDetector";

jest.mock("../reminders/remindersService", () => ({ markReminderTaken: jest.fn() }));
jest.mock("./voiceService", () => ({
  discardRecording: jest.fn(),
  playAlarm: jest.fn(() => Promise.resolve()),
  runVoiceChat: jest.fn(),
  runVoiceCommand: jest.fn(),
  speak: jest.fn(),
  stopSpeaking: jest.fn(),
  transcribeRecording: jest.fn()
}));

const mockRecorder = { prepareToRecordAsync: jest.fn(), record: jest.fn(), stop: jest.fn(), getStatus: () => mockRecorderState, getAvailableInputs: () => [], uri: "file:///cache/recording-1.m4a" };
const mockRecorderState = { metering: -20 };
const DEFAULT_METERING = -20;
jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  requestRecordingPermissionsAsync: jest.fn(),
  setAudioModeAsync: jest.fn(),
  useAudioRecorder: () => mockRecorder
}));

// Every screen is unmounted after its test so a live call never leaks timers into the next one.
const mounted = [];
function create(element) {
  const renderer = createRenderer(element);
  mounted.push(renderer);
  return renderer;
}

function findButton(screen, label) {
  return screen.root.findAll(isPressable).find((button) => button.props.accessibilityLabel === label);
}

function visibleText(screen) {
  return screen.root.findAllByType("Text").map((node) => node.props.children);
}

async function openWriting(screen) {
  await act(async () => {
    findButton(screen, "Escribir").props.onPress();
  });
}

describe("VoiceAssistantScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRecorderState.metering = DEFAULT_METERING;
    // The typed-command tests below cover the rules flow; the call tests turn the agent on.
    updateSetting("aiEnabled", false);
    updateSetting("speechEnabled", true);
  });

  afterEach(async () => {
    await act(async () => {
      mounted.splice(0).forEach((renderer) => renderer.unmount());
    });
    jest.useRealTimers();
  });

  it("sends a typed command, shows the answer and speaks it", async () => {
    runVoiceCommand.mockResolvedValue({ intent: "registrar_toma", success: true, response_text: "Listo, registré la toma." });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await openWriting(screen);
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
      await findButton(screen, "Usar sugerencia: ¿Qué me toca ahora?").props.onPress();
    });

    expect(runVoiceCommand).toHaveBeenCalledWith("¿Qué me toca ahora?");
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
    await openWriting(screen);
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
      await openWriting(screen);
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
    updateSetting("aiEnabled", true);
    requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    transcribeRecording.mockResolvedValue("ya me tomé el losartán");
    runVoiceChat.mockResolvedValue({ response_text: "Listo, registré la toma de Losartán.", success: true, end_conversation: false, resolved_by: "ai", actions: [] });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Hablar con MediVoz").props.onPress();
    });
    expect(mockRecorder.record).toHaveBeenCalled();
    await act(async () => {
      await findButton(screen, "Ya terminé").props.onPress();
    });

    expect(mockRecorder.stop).toHaveBeenCalled();
    expect(transcribeRecording).toHaveBeenCalledWith("file:///cache/recording-1.m4a", undefined);
    expect(runVoiceChat).toHaveBeenCalledWith([{ role: "user", text: "ya me tomé el losartán" }]);
    expect(visibleText(screen)).toEqual(expect.arrayContaining(["ya me tomé el losartán", "Listo, registré la toma de Losartán."]));
    expect(speak).toHaveBeenCalledWith("Listo, registré la toma de Losartán.", expect.any(Object));
  });

  it("turns the microphone level into a 0 to 1 value for the listening icon", () => {
    expect(audioLevelOf(undefined)).toBe(0);
    expect(audioLevelOf(-160)).toBe(0);
    expect(audioLevelOf(-25)).toBe(0.5);
    expect(audioLevelOf(0)).toBe(1);
    expect(audioLevelOf(6)).toBe(1);
  });

  it("opens the listening panel at once and shows that it hears the voice", async () => {
    updateSetting("aiEnabled", true);
    requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Hablar con MediVoz").props.onPress();
    });

    expect(visibleText(screen)).toContain("Te escucho");
    expect(findButton(screen, "Hablar con MediVoz")).toBeUndefined();
  });

  it("drops the recording when the person ends the call", async () => {
    updateSetting("aiEnabled", true);
    requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    let screen;

    await act(async () => {
      screen = create(<VoiceAssistantScreen />);
    });
    await act(async () => {
      await findButton(screen, "Hablar con MediVoz").props.onPress();
    });
    await act(async () => {
      await findButton(screen, "Terminar la conversación").props.onPress();
    });

    expect(mockRecorder.stop).toHaveBeenCalled();
    expect(transcribeRecording).not.toHaveBeenCalled();
    expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
  });

  it("explains that it needs the microphone when permission is denied", async () => {
    updateSetting("aiEnabled", true);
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

  describe("live call", () => {
    beforeEach(() => {
      jest.useFakeTimers();
      updateSetting("aiEnabled", true);
      requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
      transcribeRecording.mockResolvedValue("ya me tomé el losartán");
      runVoiceChat.mockResolvedValue({ response_text: "Listo, registré la toma.", success: true, end_conversation: false, resolved_by: "ai", actions: [] });
    });

    const tick = (ms) => act(async () => {
      jest.advanceTimersByTime(ms);
    });

    async function openCall() {
      let screen;
      await act(async () => {
        screen = create(<VoiceAssistantScreen />);
      });
      await act(async () => {
        await findButton(screen, "Hablar con MediVoz").props.onPress();
      });
      return screen;
    }

    // Quiet room, a phrase, then silence long enough to count as the end.
    async function sayAPhrase() {
      mockRecorderState.metering = -60;
      await tick(600);
      mockRecorderState.metering = -20;
      await tick(600);
      mockRecorderState.metering = -60;
      await tick(SILENCE_END_MS + 400);
    }

    it("opens the microphone with one tap and shows the call controls", async () => {
      const screen = await openCall();

      expect(mockRecorder.record).toHaveBeenCalledTimes(1);
      expect(visibleText(screen)).toContain("Te escucho");
      expect(findButton(screen, "Terminar la conversación")).toBeTruthy();
      expect(findButton(screen, "Ya terminé")).toBeTruthy();
      expect(screen.root.findAllByType(TextInput)).toHaveLength(0);
    });

    it("listens through the phone and says so once when the Bluetooth microphone is missing", async () => {
      updateSetting("microphone", "bluetooth");
      const screen = await openCall();
      const notices = () => visibleText(screen).filter((text) => text === "No encontré tu micrófono Bluetooth. Te escucho por el celular.");

      expect(mockRecorder.record).toHaveBeenCalledTimes(1);
      expect(notices()).toHaveLength(1);

      await sayAPhrase();
      await act(async () => {
        speak.mock.calls[0][1].onDone();
      });

      expect(mockRecorder.record).toHaveBeenCalledTimes(2);
      expect(notices()).toHaveLength(1);
    });

    it("deletes the recording when nobody spoke or the call ends before sending it", async () => {
      const screen = await openCall();
      await act(async () => {
        findButton(screen, "Terminar la conversación").props.onPress();
      });

      expect(transcribeRecording).not.toHaveBeenCalled();
      expect(discardRecording).toHaveBeenCalledWith(mockRecorder.uri);
    });

    it("stops, transcribes and sends when the person falls silent, then speaks and listens again", async () => {
      const screen = await openCall();

      await sayAPhrase();

      expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
      expect(transcribeRecording).toHaveBeenCalledWith("file:///cache/recording-1.m4a", undefined);
      expect(runVoiceChat).toHaveBeenCalledWith([{ role: "user", text: "ya me tomé el losartán" }]);
      expect(runVoiceCommand).not.toHaveBeenCalled();
      expect(visibleText(screen)).toEqual(expect.arrayContaining(["ya me tomé el losartán", "Listo, registré la toma."]));
      expect(visibleText(screen)).toContain("Hablando...");
      expect(speak).toHaveBeenCalledWith("Listo, registré la toma.", { onDone: expect.any(Function), afterCurrent: true });
      // Never records while the answer is being spoken.
      expect(mockRecorder.record).toHaveBeenCalledTimes(1);

      await act(async () => {
        speak.mock.calls[0][1].onDone();
      });

      expect(mockRecorder.record).toHaveBeenCalledTimes(2);
      expect(visibleText(screen)).toContain("Te escucho");
    });

    it("sends the last turns of the conversation as history", async () => {
      await openCall();
      await sayAPhrase();
      await act(async () => {
        speak.mock.calls[0][1].onDone();
      });
      transcribeRecording.mockResolvedValue("¿y cuántas me quedan?");

      await sayAPhrase();

      expect(runVoiceChat).toHaveBeenLastCalledWith([
        { role: "user", text: "ya me tomé el losartán" },
        { role: "assistant", text: "Listo, registré la toma." },
        { role: "user", text: "¿y cuántas me quedan?" }
      ]);
    });

    it("tells the server what each answer already saved, and the transcription what was asked", async () => {
      runVoiceChat.mockResolvedValue({ response_text: "Listo, sumé 30.", success: true, end_conversation: false, resolved_by: "ai", actions: ["actualizar_inventario"] });
      await openCall();
      await sayAPhrase();
      await act(async () => {
        speak.mock.calls[0][1].onDone();
      });

      await sayAPhrase();

      expect(runVoiceChat.mock.calls[1][0][1]).toEqual({ role: "assistant", text: "Listo, sumé 30.", actions: ["actualizar_inventario"] });
      expect(transcribeRecording).toHaveBeenLastCalledWith(expect.any(String), "Listo, sumé 30.");
    });

    it("ends the call after the farewell when the agent says so", async () => {
      runVoiceChat.mockResolvedValue({ response_text: "Hasta luego.", success: true, end_conversation: true, resolved_by: "ai", actions: [] });
      const screen = await openCall();

      await sayAPhrase();
      await act(async () => {
        speak.mock.calls[0][1].onDone();
      });

      expect(mockRecorder.record).toHaveBeenCalledTimes(1);
      expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
    });

    it("stops everything at once when the person taps Terminar", async () => {
      const screen = await openCall();

      await act(async () => {
        findButton(screen, "Terminar la conversación").props.onPress();
      });
      await tick(5000);

      expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
      expect(stopSpeaking).toHaveBeenCalled();
      expect(transcribeRecording).not.toHaveBeenCalled();
      expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
    });

    it("does not listen again after Terminar even if the answer was still coming", async () => {
      let answer;
      runVoiceChat.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
      const screen = await openCall();
      await sayAPhrase();

      await act(async () => {
        findButton(screen, "Terminar la conversación").props.onPress();
      });
      await act(async () => {
        answer({ response_text: "Tarde.", success: true, end_conversation: false, actions: [] });
      });

      expect(speak).not.toHaveBeenCalled();
      expect(mockRecorder.record).toHaveBeenCalledTimes(1);
    });

    const endSpeech = () => act(async () => {
      speak.mock.calls[speak.mock.calls.length - 1][1].onDone();
    });

    it("offers help once when nobody speaks and then ends quietly", async () => {
      mockRecorderState.metering = -70;
      const screen = await openCall();

      await tick(7600);
      expect(speak).toHaveBeenLastCalledWith(expect.stringContaining("Te escucho"), expect.anything());
      await endSpeech();
      expect(mockRecorder.record).toHaveBeenCalledTimes(2);
      await tick(7600);

      expect(transcribeRecording).not.toHaveBeenCalled();
      expect(speak).toHaveBeenCalledTimes(1);
      expect(visibleText(screen)).toContain("Cuando quieras seguir, toca «Hablar».");
      expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
      expect(screen.root.findAll((node) => node.props.accessibilityRole === "alert")).toHaveLength(0);
    });

    it("repeats its question once when the person stays silent", async () => {
      runVoiceChat.mockResolvedValue({ response_text: "Tienes dos. ¿Cuál te tomaste?", success: true, actions: [] });
      await openCall();
      await sayAPhrase();
      await endSpeech();

      await tick(7600);

      expect(speak).toHaveBeenLastCalledWith("Sigo aquí. ¿Cuál te tomaste?", expect.anything());
    });

    it("does not insist after a finished task", async () => {
      const screen = await openCall();
      await sayAPhrase();
      await endSpeech();

      await tick(7600);

      expect(speak).toHaveBeenCalledTimes(1);
      expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
    });

    it("says it is still there when the answer takes long, and only the answer once it arrives", async () => {
      let answer;
      runVoiceChat.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
      await openCall();
      await sayAPhrase();
      expect(speak).not.toHaveBeenCalled();

      await tick(4000);
      expect(speak).toHaveBeenLastCalledWith("Dame un momento.");
      await act(async () => {
        answer({ response_text: "Listo.", success: true, actions: [] });
      });

      expect(speak).toHaveBeenLastCalledWith("Listo.", expect.anything());
      await tick(6000);
      expect(speak).toHaveBeenCalledTimes(2);
    });

    it("lets the person interrupt the answer and speak", async () => {
      const screen = await openCall();
      await sayAPhrase();

      await act(async () => {
        findButton(screen, "Interrumpir y hablar").props.onPress();
      });

      expect(stopSpeaking).toHaveBeenCalled();
      expect(mockRecorder.record).toHaveBeenCalledTimes(2);
    });

    it("shows what the server confirmed it saved", async () => {
      runVoiceChat.mockResolvedValue({ response_text: "Listo.", success: true, actions: ["registrar_toma", "actualizar_inventario"] });
      const screen = await openCall();

      await sayAPhrase();

      expect(visibleText(screen)).toEqual(expect.arrayContaining(["Toma registrada", "Cantidad actualizada"]));
    });

    it("sends after a fixed window when the device gives no microphone level", async () => {
      mockRecorderState.metering = undefined;
      await openCall();

      await tick(8400);

      expect(transcribeRecording).toHaveBeenCalledTimes(1);
      expect(runVoiceChat).toHaveBeenCalledTimes(1);
    });

    it("lets the person send without waiting for the silence", async () => {
      const screen = await openCall();

      await act(async () => {
        await findButton(screen, "Ya terminé").props.onPress();
      });

      expect(transcribeRecording).toHaveBeenCalledTimes(1);
      expect(runVoiceChat).toHaveBeenCalledTimes(1);
    });

    it("listens again right after the answer when the voice is muted", async () => {
      updateSetting("speechEnabled", false);
      await openCall();

      await sayAPhrase();

      expect(speak).not.toHaveBeenCalled();
      expect(mockRecorder.record).toHaveBeenCalledTimes(2);
    });

    it("sends no voice without permission, and explains how to give it", async () => {
      updateSetting("aiEnabled", false);
      const screen = await openCall();

      expect(mockRecorder.record).not.toHaveBeenCalled();
      expect(transcribeRecording).not.toHaveBeenCalled();
      expect(visibleText(screen)).toContain("Para hablar, activa «Hablar con MediVoz» en Ajustes, «Voz de MediVoz». También puedes escribir.");
    });

    it("asks to repeat when it did not understand, and after three misses explains why and ends", async () => {
      transcribeRecording.mockRejectedValue(new Error("No te entendí."));
      const screen = await openCall();

      await sayAPhrase();
      expect(speak).toHaveBeenLastCalledWith("No te entendí bien. ¿Me lo repites?", expect.anything());
      await endSpeech();
      await sayAPhrase();
      await endSpeech();
      await sayAPhrase();

      expect(mockRecorder.record).toHaveBeenCalledTimes(3);
      expect(visibleText(screen)).toContain("No te entendí.");
      expect(speak).toHaveBeenLastCalledWith("No te entendí.");
      expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
    });

    it("goes on with the conversation when the repeated phrase is understood", async () => {
      transcribeRecording.mockRejectedValueOnce(new Error("No te entendí."));
      await openCall();
      await sayAPhrase();
      await endSpeech();

      await sayAPhrase();

      // What the phone says on its own is not part of the conversation sent to the server.
      expect(runVoiceChat).toHaveBeenCalledWith([{ role: "user", text: "ya me tomé el losartán" }]);
    });

    it("does not ask to repeat when there is no connection", async () => {
      transcribeRecording.mockRejectedValue(new ApiError("MediVoz no tiene conexión.", 0));
      const screen = await openCall();

      await sayAPhrase();

      expect(speak).toHaveBeenLastCalledWith("MediVoz no tiene conexión.");
      expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
    });

    it("shows the error and ends the call when the agent request fails", async () => {
      runVoiceChat.mockRejectedValue(new Error("No hay conexión con MediVoz."));
      const screen = await openCall();

      await sayAPhrase();

      expect(visibleText(screen)).toContain("No hay conexión con MediVoz.");
      expect(mockRecorder.record).toHaveBeenCalledTimes(1);
      expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
    });

    it("starts the call by itself when the centre tab asked for it, and only once", async () => {
      const onStartHandled = jest.fn();
      let screen;
      await act(async () => {
        screen = create(<VoiceAssistantScreen onStartHandled={onStartHandled} startRequest />);
      });
      await act(async () => {
        screen.update(<VoiceAssistantScreen onStartHandled={onStartHandled} startRequest />);
      });

      expect(onStartHandled).toHaveBeenCalled();
      expect(mockRecorder.record).toHaveBeenCalledTimes(1);
      expect(findButton(screen, "Terminar la conversación")).toBeTruthy();
    });

    const alarm = { reminderId: 4, title: "Hora de tu Losartán", body: "Toma 1 tableta.", text: "Hora de tu Losartán. Toma 1 tableta. ¿Ya la tomaste?" };

    async function openAlarm(request = alarm) {
      const onBack = jest.fn();
      let screen;
      await act(async () => {
        screen = create(<VoiceAssistantScreen onBack={onBack} startRequest={request} />);
      });
      return { screen, onBack };
    }

    it("records the dose of the alarm with one button and hangs up", async () => {
      markReminderTaken.mockResolvedValue({});
      const { screen, onBack } = await openAlarm();

      await act(async () => {
        await findButton(screen, "Ya me la tomé").props.onPress();
      });

      expect(markReminderTaken).toHaveBeenCalledWith(4);
      expect(stopSpeaking).toHaveBeenCalled();
      expect(onBack).toHaveBeenCalled();
    });

    it("records every medicine of a shared alarm", async () => {
      markReminderTaken.mockResolvedValue({});
      const { screen, onBack } = await openAlarm({ ...alarm, reminderIds: [4, 5], title: "Hora de tus 2 medicinas", body: "Losartán: 1 tableta.\nMetformina: 1 tableta." });
      expect(visibleText(screen)).toEqual(expect.arrayContaining(["Es hora de tus 2 medicinas", "Losartán: 1 tableta.", "Metformina: 1 tableta."]));

      await act(async () => {
        await findButton(screen, "Ya me las tomé").props.onPress();
      });

      expect(markReminderTaken.mock.calls).toEqual([[4], [5]]);
      expect(onBack).toHaveBeenCalled();
    });

    it("keeps the alarm on screen with the reason when the dose could not be saved", async () => {
      markReminderTaken.mockRejectedValue(new Error("No hay conexión con MediVoz."));
      const { screen, onBack } = await openAlarm();

      await act(async () => {
        await findButton(screen, "Ya me la tomé").props.onPress();
      });

      expect(onBack).not.toHaveBeenCalled();
      expect(visibleText(screen)).toContain("No hay conexión con MediVoz.");
      expect(findButton(screen, "Ya me la tomé").props.disabled).toBeFalsy();
    });

    it("asks for the alarm again in ten minutes", async () => {
      const { screen, onBack } = await openAlarm();

      await act(async () => {
        await findButton(screen, "Recuérdame en 10 minutos").props.onPress();
      });

      expect(snoozeAlarm).toHaveBeenCalledWith(expect.objectContaining({ reminderId: 4, title: alarm.title, body: alarm.body }));
      expect(onBack).toHaveBeenCalled();
    });

    it("records nothing when the alarm is only a test from the settings", async () => {
      const { screen, onBack } = await openAlarm({ title: "Hora de tu medicina", text: "Prueba" });

      await act(async () => {
        await findButton(screen, "Ya me la tomé").props.onPress();
      });

      expect(markReminderTaken).not.toHaveBeenCalled();
      expect(onBack).toHaveBeenCalled();
    });

    it("moves to the conversation when the person answers the alarm by voice", async () => {
      const { screen } = await openAlarm();
      expect(findButton(screen, "Ya me la tomé")).toBeTruthy();
      await act(async () => {
        speak.mock.calls[speak.mock.calls.length - 1][1].onDone();
      });

      await sayAPhrase();

      expect(findButton(screen, "Ya me la tomé")).toBeUndefined();
      expect(visibleText(screen)).toEqual(expect.arrayContaining(["ya me tomé el losartán", "Listo, registré la toma."]));
    });

    it("tells the server which alarm is being answered", async () => {
      await openAlarm();
      await endSpeech();

      await sayAPhrase();

      expect(runVoiceChat).toHaveBeenCalledWith([{ role: "assistant", text: alarm.text }, { role: "user", text: "ya me tomé el losartán" }], [4]);
    });

    it("keeps the question of a very long alarm, so a yes has something to answer", async () => {
      await openAlarm({ ...alarm, reminderIds: [4, 5], body: "Losartán: 1 tableta.", text: `Hora de tus 20 medicinas. ${"Losartán: 1 tableta. ".repeat(40)}¿Ya las tomaste?` });
      await endSpeech();

      await sayAPhrase();

      const [messages, ids] = runVoiceChat.mock.calls[0];
      expect(messages[0].text).toMatch(/¿Ya las tomaste\?$/);
      expect(messages[0].text.length).toBeLessThanOrEqual(500);
      expect(ids).toEqual([4, 5]);
    });

    it("sounds the alarm once more when nobody answers it", async () => {
      updateSetting("alarmWaitSeconds", 15);
      mockRecorderState.metering = -70;
      await openAlarm();
      await endSpeech();

      await tick(15600);
      await tick(0);

      expect(playAlarm).toHaveBeenCalledTimes(2);
      expect(speak).toHaveBeenLastCalledWith(alarm.text, expect.anything());
    });

    it("postpones the alarm by voice and hangs up", async () => {
      snoozeAlarm.mockResolvedValue(true);
      runVoiceChat.mockResolvedValue({ response_text: "Listo, te aviso en 10 minutos.", success: true, actions: ["posponer_alarma"] });
      const { screen } = await openAlarm();
      await endSpeech();
      await sayAPhrase();
      await endSpeech();

      expect(snoozeAlarm).toHaveBeenCalledWith(expect.objectContaining({ reminderId: 4 }));
      expect(findButton(screen, "Hablar con MediVoz")).toBeTruthy();
    });

    it("says so when the phone cannot alert again", async () => {
      snoozeAlarm.mockResolvedValue(false);
      runVoiceChat.mockResolvedValue({ response_text: "Listo, te aviso en 10 minutos.", success: true, actions: ["posponer_alarma"] });
      await openAlarm();
      await endSpeech();
      await sayAPhrase();

      expect(speak).toHaveBeenLastCalledWith(expect.stringContaining("No puedo volver a avisarte"));
    });

    it("after an alarm it sounds, says the dose and only then opens the microphone", async () => {
      let screen;
      await act(async () => {
        screen = create(<VoiceAssistantScreen startRequest={alarm} />);
      });

      expect(playAlarm).toHaveBeenCalledTimes(1);
      expect(speak).toHaveBeenCalledWith(alarm.text, expect.objectContaining({ onDone: expect.any(Function) }));
      expect(visibleText(screen)).toContain("Es hora de tu Losartán");
      expect(mockRecorder.record).not.toHaveBeenCalled();

      await act(async () => {
        speak.mock.calls[speak.mock.calls.length - 1][1].onDone();
      });

      expect(mockRecorder.record).toHaveBeenCalledTimes(1);
    });
  });
});
