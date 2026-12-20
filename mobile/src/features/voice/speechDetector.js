// Detecta el fin de la frase a partir del nivel del micrófono (decibeles, -160 a 0, cada ~120 ms).
export const CALIBRATION_MS = 400;
export const SPEECH_MARGIN_DB = 12;
export const MIN_THRESHOLD_DB = -50;
// Si la calibración cae dentro de la propia voz, el umbral no puede quedar por encima de una voz normal.
export const MAX_THRESHOLD_DB = -30;
// Un adulto mayor con poco aliento hace pausas de 1,5 a 2 s para respirar; no son el fin de la frase.
export const SILENCE_END_MS = 2500;
export const NO_SPEECH_MS = 7000;
// Una instrucción larga y pausada puede durar un minuto.
export const MAX_UTTERANCE_MS = 60000;
// Sin medición (web, algunos teléfonos) se escucha una ventana fija y queda el botón "Enviar ya".
export const NO_METERING_MS = 8000;

// Un cuarto real nunca llega a -100 dB; si tras 2 s no pasó de ahí, el medidor no funciona.
export const DEAD_METER_MS = 2000;
export const DEAD_METER_DB = -100;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

// `noSpeechMs`: tras una alarma la persona tarda en llegar al teléfono y se espera más.
// `update(metering, elapsedMs)` devuelve: waiting | speaking | ended | no_speech | max_reached.
export function createSpeechDetector({ noSpeechMs = NO_SPEECH_MS } = {}) {
  const calibration = [];
  let threshold = null;
  let lastSpeechAt = null;
  let hasMetering = false;
  let loudest = -Infinity;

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
      loudest = Math.max(loudest, metering);
      // Medidor pegado en silencio total: el teléfono graba pero no mide; se trata como sin medición.
      if (elapsedMs >= DEAD_METER_MS && loudest <= DEAD_METER_DB) {
        return elapsedMs >= NO_METERING_MS ? "ended" : "waiting";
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
        return elapsedMs >= noSpeechMs ? "no_speech" : "waiting";
      }
      return elapsedMs - lastSpeechAt >= SILENCE_END_MS ? "ended" : "speaking";
    }
  };
}
