/* eslint-env node */
import * as Speech from "expo-speech";

import { onDataChanged } from "../../api/client";
import { updateSetting } from "../../settings/settingsStore";
import { ALARM_MS, ALARM_PAUSE_MS, discardOldRecordings, encodeWav, playAlarm, runVoiceChat, runVoiceCommand, speak, stopSpeaking, transcribeRecording } from "./voiceService";

jest.mock("expo-audio", () => {
  const player = { play: jest.fn(), remove: jest.fn() };
  return { createAudioPlayer: () => player };
});

jest.mock("expo-speech", () => ({ speak: jest.fn(), stop: jest.fn(), getAvailableVoicesAsync: jest.fn() }));

const mockFiles = {};
jest.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache" },
  File: class {
    constructor(uri) {
      Object.assign(this, { uri, exists: false, size: 0, extension: "" }, mockFiles[uri]);
    }
    delete() {
      delete mockFiles[this.uri];
    }
  },
  Directory: class {
    constructor(...parts) {
      this.uri = parts.join("/");
      this.exists = this.list().length > 0;
    }
    list() {
      return Object.keys(mockFiles).filter((uri) => uri.startsWith(`${this.uri}/`)).map((uri) => ({ delete: () => delete mockFiles[uri] }));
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

  // The chosen voice is cached per module, so each voice scenario loads a fresh copy.
  async function speakWithVoices(voices, options) {
    Speech.getAvailableVoicesAsync.mockImplementation(voices instanceof Error ? () => Promise.reject(voices) : async () => voices);
    let freshSpeak;
    jest.isolateModules(() => {
      freshSpeak = require("./voiceService").speak;
    });
    await freshSpeak("Hola", options);
    return Speech.speak.mock.calls[0][1];
  }

  it("sends the transcribed text to the voice command endpoint", async () => {
    const result = { intent: "proxima_toma", success: true, response_text: "Lo siguiente es Metformina" };
    global.fetch.mockResolvedValue({ ok: true, json: async () => result });

    await expect(runVoiceCommand("¿Qué medicamento sigue?")).resolves.toEqual(result);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/voice/command", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "Content-Type": "application/json" }),
      body: JSON.stringify({ text: "¿Qué medicamento sigue?" })
    }));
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

  it("speaks and interrupts any previous speech", async () => {
    Speech.getAvailableVoicesAsync.mockResolvedValue([]);

    await speak("Hola");

    expect(Speech.stop).toHaveBeenCalled();
    expect(Speech.speak).toHaveBeenCalledWith("Hola", expect.objectContaining({ rate: 0.9 }));
  });

  it("waits for the current phrase when asked to", async () => {
    Speech.getAvailableVoicesAsync.mockResolvedValue([]);
    Speech.stop.mockClear();

    await speak("Listo.", { afterCurrent: true });

    expect(Speech.stop).not.toHaveBeenCalled();
  });

  it("speaks at the speed chosen in the settings", async () => {
    Speech.getAvailableVoicesAsync.mockResolvedValue([]);
    updateSetting("speechRate", "lenta");

    await speak("Hola");

    expect(Speech.speak).toHaveBeenCalledWith("Hola", expect.objectContaining({ rate: 0.75 }));
  });

  it("picks the Colombian voice first, then 419, US and Mexican, in any spelling", async () => {
    const voices = [
      { identifier: "mx", language: "es-MX", quality: "Enhanced" },
      { identifier: "us", language: "es-US", quality: "Enhanced" },
      { identifier: "419", language: "es_419", quality: "Default" },
      { identifier: "co", language: "es_CO", quality: "Default" }
    ];

    expect(await speakWithVoices(voices)).toMatchObject({ voice: "co", language: "es_CO" });
    Speech.speak.mockClear();
    expect(await speakWithVoices(voices.slice(0, 3))).toMatchObject({ voice: "419", language: "es_419" });
  });

  it("prefers an enhanced voice inside the same language", async () => {
    const voices = [
      { identifier: "plain", language: "es-US", quality: "Default" },
      { identifier: "better", language: "es-US", quality: "Enhanced" }
    ];

    expect(await speakWithVoices(voices)).toMatchObject({ voice: "better" });
  });

  it("falls back to es-US when no Latin American voice is installed or voices fail to load", async () => {
    const spain = await speakWithVoices([{ identifier: "es", language: "es-ES", quality: "Enhanced" }]);
    expect(spain).toMatchObject({ language: "es-US", rate: 0.9 });
    expect(spain.voice).toBeUndefined();
    Speech.speak.mockClear();
    expect(await speakWithVoices(new Error("no voices"))).toMatchObject({ language: "es-US", rate: 0.9 });
  });

  it("uses the voice, pitch and volume chosen in the settings, and the automatic voice if that one is gone", async () => {
    const voices = [{ identifier: "co", language: "es-CO" }, { identifier: "mx", language: "es-MX" }];
    Speech.getAvailableVoicesAsync.mockResolvedValue(voices);
    let fresh;
    jest.isolateModules(() => {
      fresh = { speak: require("./voiceService").speak, updateSetting: require("../../settings/settingsStore").updateSetting };
    });
    fresh.updateSetting("speechVoice", "mx");
    fresh.updateSetting("speechPitch", "grave");
    fresh.updateSetting("speechVolume", "medio");

    await fresh.speak("Hola");
    fresh.updateSetting("speechVoice", "uninstalled");
    await fresh.speak("Hola");

    expect(Speech.speak.mock.calls[0][1]).toMatchObject({ voice: "mx", language: "es-MX", pitch: 0.8, volume: 0.65 });
    expect(Speech.speak.mock.calls[1][1]).toMatchObject({ voice: "co" });
  });

  it("lists the Spanish voices once each, with readable names and the closest first", async () => {
    Speech.getAvailableVoicesAsync.mockResolvedValue(
      ["en-us-x-tpf-local", "es-es-x-eea-local", "es-US-language", "es-us-x-esc-network", "es-us-x-esc-local", "es-us-x-esd-network"].map((id) => ({ identifier: id, name: id, language: id.slice(0, 5) }))
        .concat({ identifier: "com.apple.Paulina", name: "Paulina", language: "es-MX" })
    );
    let list;
    jest.isolateModules(() => {
      list = require("./voiceService").listSpanishVoices;
    });

    expect(await list()).toEqual([
      { value: "es-us-x-esc-local", label: "Voz 1", region: "Latinoamérica" },
      { value: "es-us-x-esd-network", label: "Voz 2", region: "Latinoamérica" },
      { value: "com.apple.Paulina", label: "Paulina", region: "México" },
      { value: "es-es-x-eea-local", label: "Voz 4", region: "España" }
    ]);
  });

  it("asks again for the voices when the phone's speech service was not ready", async () => {
    jest.useFakeTimers();
    Speech.getAvailableVoicesAsync.mockResolvedValueOnce([]).mockResolvedValue([{ identifier: "es-us-x-esc-local", language: "es-US" }]);
    let list;
    jest.isolateModules(() => {
      list = require("./voiceService").listSpanishVoices;
    });

    const voices = list();
    await jest.advanceTimersByTimeAsync(2000);
    jest.useRealTimers();

    expect(await voices).toHaveLength(1);
  });

  it("tells when the speech is over, stopped or failed", async () => {
    const onDone = jest.fn();
    const options = await speakWithVoices([], { onDone });

    options.onDone();
    options.onStopped();
    options.onError();

    expect(onDone).toHaveBeenCalledTimes(3);
  });

  it("does not call back for an utterance that a newer one replaced", async () => {
    Speech.getAvailableVoicesAsync.mockResolvedValue([]);
    const first = jest.fn();

    await speak("Uno", { onDone: first });
    const firstOptions = Speech.speak.mock.calls[0][1];
    await speak("Dos");
    firstOptions.onStopped();

    expect(first).not.toHaveBeenCalled();
  });

  it("sends the conversation to the voice chat endpoint with the AI permission", async () => {
    const result = { response_text: "Listo.", success: true, end_conversation: false, resolved_by: "ai", actions: [] };
    global.fetch.mockResolvedValue({ ok: true, json: async () => result });
    const messages = [{ role: "user", text: "compré 30 pastillas de losartán" }];

    await expect(runVoiceChat(messages)).resolves.toEqual(result);

    expect(global.fetch.mock.calls[0][0]).toBe("http://10.0.2.2:8000/voice/chat");
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ messages, allow_ai: true });
  });

  it("stops speaking on request", () => {
    stopSpeaking();

    expect(Speech.stop).toHaveBeenCalled();
  });
  it("reads the phone recording from disk, sends it and returns what the person said", async () => {
    updateSetting("aiEnabled", true);
    mockFiles["file:///cache/Audio/rec-1.m4a"] = { exists: true, size: 24000, extension: ".m4a", base64: async () => "QUJD" };
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ text: "ya me tomé el losartán" }) });

    await expect(transcribeRecording("file:///cache/Audio/rec-1.m4a")).resolves.toBe("ya me tomé el losartán");

    // On the phone the file is read from disk, never through fetch (that path failed on Android).
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toMatch(/\/voice\/transcribe$/);
    expect(JSON.parse(options.body)).toEqual({ audio_base64: "QUJD", format: "m4a", allow_ai: true });
  });

  it("deletes each recording after sending it, also when the server fails", async () => {
    const recording = { exists: true, size: 24000, extension: ".m4a", base64: async () => "QUJD" };
    mockFiles["file:///cache/Audio/a.m4a"] = recording;
    mockFiles["file:///cache/Audio/b.m4a"] = recording;
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ text: "hola" }) }).mockRejectedValueOnce(new TypeError("offline"));

    await transcribeRecording("file:///cache/Audio/a.m4a");
    await expect(transcribeRecording("file:///cache/Audio/b.m4a")).rejects.toThrow("no tiene conexión");

    expect(Object.keys(mockFiles).filter((uri) => /\/[ab]\.m4a$/.test(uri))).toEqual([]);
  });

  it("clears the recordings left behind on Android and iPhone, and nothing else", () => {
    mockFiles["file:///cache/Audio/old.m4a"] = {};
    mockFiles["file:///cache/ExpoAudio/old.m4a"] = {};
    mockFiles["file:///cache/other/photo.png"] = {};

    discardOldRecordings();

    expect(Object.keys(mockFiles)).toEqual(["file:///cache/other/photo.png"]);
    delete mockFiles["file:///cache/other/photo.png"];
  });

  it("refreshes the other screens only when the conversation changed something", async () => {
    const listener = jest.fn();
    const stop = onDataChanged(listener);
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ actions: [] }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ actions: ["registrar_toma"] }) });

    await runVoiceChat([{ role: "user", text: "hola" }]);
    expect(listener).not.toHaveBeenCalled();
    await runVoiceChat([{ role: "user", text: "ya me la tomé" }]);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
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

  it("plays the alarm and comes back only after the silence that follows it", async () => {
    jest.useFakeTimers();
    const mockPlayer = require("expo-audio").createAudioPlayer();
    let finished = false;
    const playing = playAlarm().then(() => {
      finished = true;
    });

    await jest.advanceTimersByTimeAsync(ALARM_MS + ALARM_PAUSE_MS - 50);
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
    expect(finished).toBe(false);

    await jest.advanceTimersByTimeAsync(100);
    await playing;
    expect(finished).toBe(true);
    expect(mockPlayer.remove).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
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
