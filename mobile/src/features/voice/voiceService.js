import * as Speech from "expo-speech";

import { postJson } from "../../api/client";
import { getSettings, speechRateOf } from "../../settings/settingsStore";

export const SPEECH_LANGUAGE = "es-ES";

// `pending` es la pregunta que dejó abierta el asistente; el backend no guarda estado (RNF-02).
// `allow_ai` es el permiso de Ajustes para que el servidor consulte a Claude si las reglas no entienden.
export function runVoiceCommand(text, pending) {
  const body = pending ? { text, pending } : { text };
  return postJson("/voice/command", getSettings().aiEnabled ? { ...body, allow_ai: true } : body);
}

// Lee el texto con la velocidad elegida en Ajustes.
export function speak(text) {
  Speech.stop();
  Speech.speak(text, { language: SPEECH_LANGUAGE, rate: speechRateOf(getSettings()) });
}

export function stopSpeaking() {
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

// El teléfono graba y el servidor transcribe; la grabación no se guarda (RNF-02).
export async function transcribeRecording(uri) {
  const blob = await (await fetch(uri)).blob();
  const extension = uri.split("?")[0].split(".").pop().toLowerCase();
  const format = AUDIO_FORMATS[(blob.type ?? "").split(";")[0]] ?? (extension in { m4a: 1, mp4: 1, aac: 1, webm: 1, ogg: 1, mp3: 1, wav: 1 } ? extension : "m4a");
  const { text } = await postJson("/voice/transcribe", { audio_base64: await readAsBase64(blob), format });
  return text;
}
