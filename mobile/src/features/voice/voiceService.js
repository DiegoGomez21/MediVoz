import { Platform } from "react-native";
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { Directory, File, Paths } from "expo-file-system";
import * as Speech from "expo-speech";

import { askJson, notifyDataChanged, postJson } from "../../api/client";
import { getSettings, speechPitchOf, speechRateOf, speechVolumeOf } from "../../settings/settingsStore";

// El servidor puede tardar varias rondas en contestar o en escuchar una grabación de un minuto.
const CHAT_TIMEOUT_MS = 60000;
const TRANSCRIBE_TIMEOUT_MS = 45000;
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
// `alarmReminderIds`: las tomas cuya alarma se contesta, para que «ya me la tomé» no necesite el nombre.
export async function runVoiceChat(messages, alarmReminderIds = []) {
  const result = await askJson("/voice/chat", { messages, allow_ai: true, ...(alarmReminderIds.length > 0 ? { alarm_reminder_id: alarmReminderIds[0], alarm_reminder_ids: alarmReminderIds } : {}) }, CHAT_TIMEOUT_MS);
  // Las demás pantallas y las alarmas solo se actualizan si la conversación cambió algo.
  if (result.actions?.length) {
    notifyDataChanged();
  }
  return result;
}

const languageOf = (voice) => String(voice.language).toLowerCase().replace("_", "-");

function chooseVoice(voices) {
  for (const language of LANGUAGE_ORDER) {
    const matches = voices.filter((voice) => languageOf(voice) === language);
    if (matches.length > 0) {
      return matches.find((voice) => voice.quality === "Enhanced") ?? matches[0];
    }
  }
  return null;
}

// Las voces instaladas no cambian mientras corre la app: se piden una sola vez, salvo que aún no estén listas.
let installedVoices = null;
const VOICE_RETRIES = 4;
const VOICE_RETRY_MS = 1500;
async function loadVoices() {
  if (!installedVoices?.length) {
    installedVoices = await Speech.getAvailableVoicesAsync().catch(() => []);
  }
  return installedVoices;
}

async function voiceToUse() {
  const voices = await loadVoices();
  const chosen = voices.find((voice) => voice.identifier === getSettings().speechVoice) ?? chooseVoice(voices);
  return chosen ? { voice: chosen.identifier, language: chosen.language } : { language: FALLBACK_LANGUAGE };
}

const REGIONS = { "es-co": "Colombia", "es-419": "Latinoamérica", "es-us": "Latinoamérica", "es-mx": "México", "es-ar": "Argentina", "es-cl": "Chile", "es-es": "España" };

function rankOf(voice) {
  const place = LANGUAGE_ORDER.indexOf(languageOf(voice));
  return place === -1 ? LANGUAGE_ORDER.length : place;
}

/** Las voces en español de este celular, de más a menos cercanas a Colombia: [{ value, label, region }]. */
export async function listSpanishVoices() {
  let installed = await loadVoices();
  // Recién encendido el celular, su servicio de voz contesta vacío unos segundos.
  for (let retry = 0; !installed.length && retry < VOICE_RETRIES; retry += 1) {
    await new Promise((resolve) => setTimeout(resolve, VOICE_RETRY_MS));
    installed = await loadVoices();
  }
  const voices = installed.filter((voice) => /^es\b/.test(languageOf(voice)));
  const unique = new Map();
  voices.forEach((voice) => {
    // Android repite cada voz: «-local», «-network» (necesita internet) y «-language», que es otra vez la primera.
    if (/-language$/i.test(voice.identifier) && voices.length > 1) return;
    const key = voice.identifier.replace(/-(local|network)$/i, "");
    if (!unique.has(key) || /-local$/i.test(voice.identifier)) {
      unique.set(key, voice);
    }
  });
  return [...unique.values()]
    .sort((a, b) => rankOf(a) - rankOf(b))
    .map((voice, index) => ({
      value: voice.identifier,
      // En Android el nombre es un código interno («es-us-x-esc-local»); en iPhone es un nombre propio.
      label: voice.name && voice.name !== voice.identifier ? voice.name : `Voz ${index + 1}`,
      region: REGIONS[languageOf(voice)] ?? "Español"
    }));
}

let latestUtterance = 0;
let stoppedUpTo = 0;

// Lee el texto con la voz, el tono, la velocidad y el volumen elegidos en Ajustes. `onDone` avisa cuando termina, se corta o falla.
// `afterCurrent`: espera a que termine la frase que suena («Dame un momento») en vez de cortarla.
export async function speak(text, { onDone, afterCurrent = false } = {}) {
  latestUtterance += 1;
  const mine = latestUtterance;
  if (!afterCurrent) {
    Speech.stop();
  }
  const voice = await voiceToUse();
  if (mine !== latestUtterance || mine <= stoppedUpTo) {
    return;
  }
  // Solo avisa la frase vigente: cortar la anterior no debe disparar su aviso.
  const done = () => {
    if (mine === latestUtterance) {
      onDone?.();
    }
  };
  const settings = getSettings();
  Speech.speak(text, { ...voice, rate: speechRateOf(settings), pitch: speechPitchOf(settings), volume: speechVolumeOf(settings), onDone: done, onStopped: done, onError: done });
}

// Tres pares de pitidos (2,4 s) y un silencio antes de que MediVoz hable.
export const ALARM_MS = 2400;
export const ALARM_PAUSE_MS = 700;

/** Al abrir la app: sin esto, un iPhone con el interruptor en silencio no deja oír la alarma ni la voz. */
export function prepareSound() {
  setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch((error) => console.warn("MediVoz: could not set the audio mode", error));
}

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

// Borra una grabación. expo-audio deja un archivo por frase y no los borra nunca (RNF-02).
export function discardRecording(uri) {
  if (!uri) {
    return;
  }
  try {
    if (uri.startsWith("file:")) {
      const file = new File(uri);
      if (file.exists) {
        file.delete();
      }
    } else {
      globalThis.URL?.revokeObjectURL?.(uri);
    }
  } catch (error) {
    console.warn("MediVoz: could not delete a recording", error);
  }
}

// Carpetas donde expo-audio graba en Android y en iPhone.
const RECORDING_FOLDERS = ["Audio", "ExpoAudio"];

/** Al abrir la app: borra las grabaciones que quedaron si el teléfono la cerró a mitad de una frase. */
export function discardOldRecordings() {
  if (Platform.OS === "web") {
    return;
  }
  RECORDING_FOLDERS.forEach((name) => {
    try {
      const folder = new Directory(Paths.cache, name);
      if (folder.exists) {
        folder.list().forEach((file) => file.delete());
      }
    } catch (error) {
      console.warn("MediVoz: could not delete old recordings", error);
    }
  });
}

// El teléfono graba y el servidor transcribe; la grabación se borra aunque falle el envío (RNF-02).
// `question`: lo último que preguntó MediVoz; ayuda a entender respuestas cortas («a las siete»).
export async function transcribeRecording(uri, question) {
  try {
    const audio = uri.startsWith("file:") ? await readPhoneRecording(uri) : await readWebRecording(uri);
    const { text } = await askJson("/voice/transcribe", { ...audio, allow_ai: getSettings().aiEnabled, ...(question ? { question } : {}) }, TRANSCRIBE_TIMEOUT_MS);
    return text;
  } finally {
    discardRecording(uri);
  }
}
