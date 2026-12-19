// Detecta el fin de la frase a partir del nivel del micrófono (decibeles, -160 a 0, cada ~120 ms).
export const CALIBRATION_MS = 400;
export const SPEECH_MARGIN_DB = 12;
export const MIN_THRESHOLD_DB = -50;
// Si la calibración cae dentro de la propia voz, el umbral no puede quedar por encima de una voz normal.
export const MAX_THRESHOLD_DB = -30;
export const SILENCE_END_MS = 1400;
export const NO_SPEECH_MS = 7000;
export const MAX_UTTERANCE_MS = 30000;
// Sin medición (web, algunos teléfonos) se escucha una ventana fija y queda el botón "Enviar ya".
export const NO_METERING_MS = 8000;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

// `update(metering, elapsedMs)` devuelve: waiting | speaking | ended | no_speech | max_reached.
export function createSpeechDetector() {
  const calibration = [];
  let threshold = null;
  let lastSpeechAt = null;
  let hasMetering = false;

  return {
    update(metering, elapsedMs) {
      if (elapsedMs >= MAX_UTTERANCE_MS) {
        return "max_reached";
      }
      if (typeof metering !== "number") {
        if (!hasMetering) {
          return elapsedMs >= NO_METERING_MS ? "ended" : "waiting";
        }
        return this.state(elapsedMs);
      }
      hasMetering = true;
      if (threshold === null) {
        calibration.push(metering);
        if (elapsedMs >= CALIBRATION_MS) {
          threshold = Math.min(MAX_THRESHOLD_DB, Math.max(median(calibration) + SPEECH_MARGIN_DB, MIN_THRESHOLD_DB));
        }
        return "waiting";
      }
      if (metering >= threshold) {
        lastSpeechAt = elapsedMs;
      }
      return this.state(elapsedMs);
    },
    state(elapsedMs) {
      if (lastSpeechAt === null) {
        return elapsedMs >= NO_SPEECH_MS ? "no_speech" : "waiting";
      }
      return elapsedMs - lastSpeechAt >= SILENCE_END_MS ? "ended" : "speaking";
    }
  };
}
