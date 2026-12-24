import { RecordingPresets } from "expo-audio";

// Voz, no música: mono a 16 kHz pesa ~8 veces menos y sube más rápido, y el modelo entiende igual.
// El nivel del micrófono (metering) mueve el icono que muestra que MediVoz te escucha.
export const SPEECH_RECORDING = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000, isMeteringEnabled: true };

export const LEVEL_POLL_MS = 120;
// El micrófono reporta decibeles de -160 (silencio) a 0; la voz cercana ronda -30 a -10.
const QUIET_DB = -50;

export function audioLevelOf(metering) {
  if (typeof metering !== "number") {
    return 0;
  }
  return Math.min(1, Math.max(0, (metering - QUIET_DB) / -QUIET_DB));
}
