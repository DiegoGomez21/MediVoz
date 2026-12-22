import { createAudioPlayer } from "expo-audio";
import { File } from "expo-file-system";
import * as Speech from "expo-speech";

import { postJson } from "../../api/client";
import { getSettings, speechRateOf } from "../../settings/settingsStore";

const FALLBACK_LANGUAGE = "es-US";
// Español latinoamericano, de más a menos cercano a Colombia.
const LANGUAGE_ORDER = ["es-co", "es-419", "es-us", "es-mx"];

// `pending` es la pregunta que dejó abierta el asistente; el backend no guarda estado (RNF-02).
// Sin el permiso de IA de Ajustes, el servidor responde solo con reglas.
export function runVoiceCommand(text, pending) {
  const body = pending ? { text, pending } : { text };
  return postJson("/voice/command", getSettings().aiEnabled ? { ...body, allow_ai: true } : body);
}

// Conversación con el agente: el historial viaja en cada turno porque el servidor no lo guarda (RNF-02).
// `alarmReminderId`: la toma cuya alarma se contesta, para que «ya me la tomé» no necesite el nombre.
export function runVoiceChat(messages, alarmReminderId) {
  return postJson("/voice/chat", { messages, allow_ai: true, ...(alarmReminderId ? { alarm_reminder_id: alarmReminderId } : {}) });
}

function chooseVoice(voices) {
  for (const language of LANGUAGE_ORDER) {
    const matches = voices.filter((voice) => String(voice.language).toLowerCase().replace("_", "-") === language);
    if (matches.length > 0) {
      return matches.find((voice) => voice.quality === "Enhanced") ?? matches[0];
    }
  }
  return null;
}

// La voz instalada no cambia mientras corre la app: se elige una sola vez.
let voiceOptions;
function loadVoiceOptions() {
  voiceOptions ??= Speech.getAvailableVoicesAsync()
    .then((voices) => {
      const voice = chooseVoice(voices);
      return voice ? { voice: voice.identifier, language: voice.language } : { language: FALLBACK_LANGUAGE };
    })
    .catch(() => ({ language: FALLBACK_LANGUAGE }));
  return voiceOptions;
}

let latestUtterance = 0;
let stoppedUpTo = 0;

// Lee el texto con la velocidad elegida en Ajustes. `onDone` avisa cuando termina, se corta o falla.
// `afterCurrent`: espera a que termine la frase que suena («Dame un momento») en vez de cortarla.
export async function speak(text, { onDone, afterCurrent = false } = {}) {
  latestUtterance += 1;
  const mine = latestUtterance;
  if (!afterCurrent) {
    Speech.stop();
  }
  const voice = await loadVoiceOptions();
  if (mine !== latestUtterance || mine <= stoppedUpTo) {
    return;
  }
  // Solo avisa la frase vigente: cortar la anterior no debe disparar su aviso.
  const done = () => {
    if (mine === latestUtterance) {
      onDone?.();
    }
  };
  Speech.speak(text, { ...voice, rate: speechRateOf(getSettings()), onDone: done, onStopped: done, onError: done });
}

// Tres pares de pitidos (2,4 s) y un silencio antes de que MediVoz hable.
export const ALARM_MS = 2400;
export const ALARM_PAUSE_MS = 700;

/** Suena la alarma de una toma; termina después del silencio. Si el sonido falla, la llamada sigue. */
export async function playAlarm() {
  let player = null;
  try {
    player = createAudioPlayer(require("../../../assets/alarm.mp3"));
    player.play();
  } catch (error) {
    console.warn("MediVoz: could not play the alarm sound", error);
  }
  await new Promise((resolve) => setTimeout(resolve, ALARM_MS + ALARM_PAUSE_MS));
  player?.remove();
}

export function stopSpeaking() {
  stoppedUpTo = latestUtterance;
  Speech.stop();
}

const AUDIO_FORMATS = { "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/webm": "webm", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav" };

function readAsBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new globalThis.FileReader();
    reader.onloadend = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Lo que el modelo del servidor sabe leer; el webm de Chrome se convierte a wav antes de enviarlo.
const SERVER_FORMATS = new Set(["m4a", "mp4", "ogg", "mp3", "wav", "flac"]);
const WAV_SAMPLE_RATE = 16000;

// WAV PCM de 16 bits y un canal, en base64.
export function encodeWav(samples, sampleRate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const writeText = (offset, text) => [...text].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  writeText(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, Math.max(-1, Math.min(1, sample)) * 0x7fff, true));
  const bytes = new Uint8Array(view.buffer);
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return globalThis.btoa(binary);
}

async function toWavBase64(blob) {
  const context = new globalThis.AudioContext();
  const decoded = await context.decodeAudioData(await blob.arrayBuffer());
  context.close();
  const offline = new globalThis.OfflineAudioContext(1, Math.ceil(decoded.duration * WAV_SAMPLE_RATE), WAV_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  return encodeWav((await offline.startRendering()).getChannelData(0), WAV_SAMPLE_RATE);
}
// Menos de esto es un toque sin voz: el encabezado de un m4a vacío ya pesa casi 1 KB.
const MIN_RECORDING_BYTES = 2000;
const HEARD_NOTHING = "No escuché nada. Toca el micrófono y habla cerca del teléfono.";

// En el teléfono la grabación se lee del disco; leerla con fetch y FileReader fallaba en Android.
async function readPhoneRecording(uri) {
  const file = new File(uri);
  if (!file.exists || file.size < MIN_RECORDING_BYTES) {
    throw new Error(HEARD_NOTHING);
  }
  const extension = file.extension.replace(".", "").toLowerCase();
  return { audio_base64: await file.base64(), format: SERVER_FORMATS.has(extension) ? extension : "m4a" };
}

// En la web la grabación es una dirección blob: sin extensión; el tipo sale del propio audio.
async function readWebRecording(uri) {
  const blob = await (await fetch(uri)).blob();
  const extension = uri.split("?")[0].split(".").pop().toLowerCase();
  const format = AUDIO_FORMATS[(blob.type ?? "").split(";")[0]] ?? extension;
  if (!SERVER_FORMATS.has(format)) {
    return { audio_base64: await toWavBase64(blob), format: "wav" };
  }
  return { audio_base64: await readAsBase64(blob), format };
}

// El teléfono graba y el servidor transcribe; la grabación no se guarda (RNF-02).
export async function transcribeRecording(uri) {
  const audio = uri.startsWith("file:") ? await readPhoneRecording(uri) : await readWebRecording(uri);
  const { text } = await postJson("/voice/transcribe", audio);
  return text;
}
