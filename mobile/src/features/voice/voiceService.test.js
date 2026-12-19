/* eslint-env node */
import * as Speech from "expo-speech";

import { updateSetting } from "../../settings/settingsStore";
import { encodeWav, runVoiceCommand, speak, stopSpeaking, transcribeRecording } from "./voiceService";

jest.mock("expo-speech", () => ({ speak: jest.fn(), stop: jest.fn() }));

const mockFiles = {};
jest.mock("expo-file-system", () => ({
  File: class {
    constructor(uri) {
      Object.assign(this, { uri, exists: false, size: 0, extension: "" }, mockFiles[uri]);
    }
  }
}));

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
  it("reads the phone recording from disk, sends it and returns what the person said", async () => {
    mockFiles["file:///cache/Audio/rec-1.m4a"] = { exists: true, size: 24000, extension: ".m4a", base64: async () => "QUJD" };
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ text: "ya me tomé el losartán" }) });

    await expect(transcribeRecording("file:///cache/Audio/rec-1.m4a")).resolves.toBe("ya me tomé el losartán");

    // On the phone the file is read from disk, never through fetch (that path failed on Android).
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toMatch(/\/voice\/transcribe$/);
    expect(JSON.parse(options.body)).toEqual({ audio_base64: "QUJD", format: "m4a" });
  });

  it("says it heard nothing when the recording is empty, without calling the server", async () => {
    mockFiles["file:///cache/Audio/rec-2.m4a"] = { exists: true, size: 300, extension: ".m4a", base64: async () => "" };

    await expect(transcribeRecording("file:///cache/Audio/rec-2.m4a")).rejects.toThrow(
      "No escuché nada. Toca el micrófono y habla cerca del teléfono."
    );
    await expect(transcribeRecording("file:///cache/Audio/missing.m4a")).rejects.toThrow("No escuché nada.");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("turns the browser's webm recording into wav, which the server's model reads", async () => {
    const blob = { type: "audio/webm;codecs=opus", arrayBuffer: async () => new ArrayBuffer(8) };
    global.fetch = jest.fn()
      .mockResolvedValueOnce({ blob: async () => blob })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ text: "ayuda" }) });
    global.AudioContext = class {
      decodeAudioData = async () => ({ duration: 0.25 });
      close() {}
    };
    global.OfflineAudioContext = class {
      constructor(channels, length, sampleRate) {
        Object.assign(this, { channels, length, sampleRate, destination: {} });
      }
      createBufferSource = () => ({ connect: jest.fn(), start: jest.fn() });
      startRendering = async () => ({ getChannelData: () => new Float32Array(this.length) });
    };

    await transcribeRecording("blob:http://localhost:8081/1234");

    const body = JSON.parse(global.fetch.mock.calls[1][1].body);
    expect(body.format).toBe("wav");
    // 0.25 s at 16 kHz mono, 16 bits: 44-byte header + 8000 bytes of samples.
    expect(Buffer.from(body.audio_base64, "base64").length).toBe(44 + 8000);
    delete global.AudioContext;
    delete global.OfflineAudioContext;
  });

  it("writes a valid 16-bit mono wav header and clamps the samples", () => {
    const wav = Buffer.from(encodeWav(new Float32Array([0, 1, -2]), 16000), "base64");

    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.toString("ascii", 8, 16)).toBe("WAVEfmt ");
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(16000);
    expect(wav.readUInt32LE(40)).toBe(6);
    expect([wav.readInt16LE(44), wav.readInt16LE(46), wav.readInt16LE(48)]).toEqual([0, 32767, -32767]);
  });
});
