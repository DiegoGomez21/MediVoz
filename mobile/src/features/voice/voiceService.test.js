import * as Speech from "expo-speech";

import { runVoiceCommand, speak, stopSpeaking } from "./voiceService";

jest.mock("expo-speech", () => ({ speak: jest.fn(), stop: jest.fn() }));

describe("voiceService", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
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

  it("speaks in Spanish and interrupts any previous speech", () => {
    speak("Hola");

    expect(Speech.stop).toHaveBeenCalled();
    expect(Speech.speak).toHaveBeenCalledWith("Hola", { language: "es-ES", rate: 0.9 });
  });

  it("stops speaking on request", () => {
    stopSpeaking();

    expect(Speech.stop).toHaveBeenCalled();
  });
});
