import * as Speech from "expo-speech";

import { updateSetting } from "../../settings/settingsStore";
import { runVoiceCommand, speak, stopSpeaking, transcribeRecording } from "./voiceService";

jest.mock("expo-speech", () => ({ speak: jest.fn(), stop: jest.fn() }));

describe("voiceService", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    // The rules-only request is the baseline; the AI test turns the setting on.
    updateSetting("aiEnabled", false);
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("sends the transcribed text to the voice command endpoint", async () => {
    const result = { intent: "proxima_toma", success: true, response_text: "Lo siguiente es Metformina" };
    global.fetch.mockResolvedValue({ ok: true, json: async () => result });

    await expect(runVoiceCommand("¿Qué medicamento sigue?")).resolves.toEqual(result);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/voice/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "¿Qué medicamento sigue?" })
    });
  });

  it("sends back the pending question with the next answer", async () => {
    const pending = { intent: "crear_recordatorio", slot: "time", medication_id: 1, time_of_day: null, attempts: 1 };
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });

    await runVoiceCommand("a las 8 de la noche", pending);

    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ text: "a las 8 de la noche", pending });
  });

  it("asks for the AI fallback only when the person allowed it in settings", async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    updateSetting("aiEnabled", true);

    await runVoiceCommand("la pastilla ya está adentro");

    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ text: "la pastilla ya está adentro", allow_ai: true });
    updateSetting("aiEnabled", false);
  });

  it("speaks in Spanish and interrupts any previous speech", () => {
    speak("Hola");

    expect(Speech.stop).toHaveBeenCalled();
    expect(Speech.speak).toHaveBeenCalledWith("Hola", { language: "es-ES", rate: 0.9 });
  });

  it("speaks at the speed chosen in the settings", () => {
    updateSetting("speechRate", "lenta");

    speak("Hola");

    expect(Speech.speak).toHaveBeenCalledWith("Hola", { language: "es-ES", rate: 0.75 });
  });

  it("stops speaking on request", () => {
    stopSpeaking();

    expect(Speech.stop).toHaveBeenCalled();
  });
  it("sends the recording to the server and returns what the person said", async () => {
    const blob = { type: "audio/mp4" };
    global.fetch = jest.fn()
      .mockResolvedValueOnce({ blob: async () => blob })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ text: "ya me tomé el losartán" }) });
    global.FileReader = class {
      readAsDataURL(read) {
        this.result = read === blob ? "data:audio/mp4;base64,QUJD" : "";
        this.onloadend();
      }
    };

    await expect(transcribeRecording("file:///cache/recording-1.m4a")).resolves.toBe("ya me tomé el losartán");

    expect(global.fetch.mock.calls[0][0]).toBe("file:///cache/recording-1.m4a");
    const [url, options] = global.fetch.mock.calls[1];
    expect(url).toMatch(/\/voice\/transcribe$/);
    expect(JSON.parse(options.body)).toEqual({ audio_base64: "QUJD", format: "m4a" });
  });

  it("uses the recording type on the web, where the address has no extension", async () => {
    const blob = { type: "audio/webm;codecs=opus" };
    global.fetch = jest.fn()
      .mockResolvedValueOnce({ blob: async () => blob })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ text: "ayuda" }) });
    global.FileReader = class {
      readAsDataURL() {
        this.result = "data:audio/webm;base64,QUJD";
        this.onloadend();
      }
    };

    await transcribeRecording("blob:http://localhost:8081/1234");

    expect(JSON.parse(global.fetch.mock.calls[1][1].body).format).toBe("webm");
  });
});
