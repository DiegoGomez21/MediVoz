// Detecta el fin de la frase a partir del nivel del micrófono (decibeles, -160 a 0, cada ~120 ms).
// Android informa el pico y iPhone el promedio (unos 10 dB menos): por eso no hay niveles fijos,
// todo se compara con el ruido del cuarto y con la voz de quien habla.
// Ajustado con las grabaciones de backend/scripts/voice_bench.py: voz sin aliento con ventilador, calle, televisor...

// Silencio normal al final de una frase; Ajustes permite esperar menos o más.
export const SILENCE_END_MS = 1500;
// Un adulto mayor con poco aliento hace pausas de 1,5 a 2 s para respirar. Se nota pronto: entre sus palabras
// ya hay pausas largas, que una frase seguida no tiene. Desde la primera, MediVoz espera más.
export const BREATHING_PAUSE_MS = 700;
export const BREATHING_SILENCE_MS = 2500;
export const NO_SPEECH_MS = 7000;
// Una instrucción larga y pausada puede durar un minuto.
export const MAX_UTTERANCE_MS = 60000;
// Sin medición (web, algunos teléfonos) se escucha una ventana fija y queda el botón "Ya terminé".
export const NO_METERING_MS = 8000;

// Un cuarto real nunca llega a -100 dB; si tras 2 s no pasó de ahí, el medidor no funciona.
export const DEAD_METER_MS = 2000;
export const DEAD_METER_DB = -100;

// Por debajo de esto no hay voz que el servidor pueda entender.
const MIN_THRESHOLD_DB = -55;
// La voz se separa del ruido entre 5 y 15 dB; en medio, un poco más arriba de la mitad del camino.
const MIN_RISE_DB = 5;
const MAX_RISE_DB = 15;
const RISE_SHARE = 0.55;
// Un golpe de olla dura una muestra: la mediana de tres lo borra.
const SMOOTH_SAMPLES = 3;
// El ruido se mide en los últimos ~4 s, porque cambia: prenden el televisor o pasa un bus.
const NOISE_SAMPLES = 35;
const FIRST_SAMPLES = 4;
// La voz es lo más fuerte de los últimos ~7 s. Se toma la segunda muestra: un «sí» dura dos o tres.
const VOICE_SAMPLES = 60;

function percentile(values, share) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
}

// `silenceMs`: silencio que termina la frase. `noSpeechMs`: tras una alarma la persona tarda en llegar al teléfono y se espera más.
// `update(metering, elapsedMs)` devuelve: waiting | speaking | ended | no_speech | max_reached.
export function createSpeechDetector({ noSpeechMs = NO_SPEECH_MS, silenceMs = SILENCE_END_MS } = {}) {
  const samples = [];
  const levels = [];
  let lastSpeechAt = null;
  let endSilenceMs = silenceMs;

  const isSpeech = (level) => {
    const noise = percentile(levels.slice(-NOISE_SAMPLES), 0.3);
    const range = ([...levels.slice(-VOICE_SAMPLES)].sort((a, b) => b - a)[1] ?? noise) - noise;
    const rise = Math.min(MAX_RISE_DB, Math.max(MIN_RISE_DB, range * RISE_SHARE));
    return samples.length >= FIRST_SAMPLES && range >= MIN_RISE_DB && level >= Math.max(noise + rise, MIN_THRESHOLD_DB);
  };

  return {
    update(metering, elapsedMs) {
      if (elapsedMs >= MAX_UTTERANCE_MS) {
        return "max_reached";
      }
      if (typeof metering === "number") {
        samples.push(metering);
        const level = percentile(samples.slice(-SMOOTH_SAMPLES), 0.5);
        levels.push(level);
        if (isSpeech(level)) {
          if (lastSpeechAt !== null && elapsedMs - lastSpeechAt >= BREATHING_PAUSE_MS) {
            endSilenceMs = Math.max(silenceMs, BREATHING_SILENCE_MS);
          }
          lastSpeechAt = elapsedMs;
        }
      }
      // Sin medidor, o pegado en silencio total: el teléfono graba pero no mide.
      if (samples.length === 0 || (elapsedMs >= DEAD_METER_MS && Math.max(...samples) <= DEAD_METER_DB)) {
        return elapsedMs >= NO_METERING_MS ? "ended" : "waiting";
      }
      if (lastSpeechAt === null) {
        return elapsedMs >= noSpeechMs ? "no_speech" : "waiting";
      }
      return elapsedMs - lastSpeechAt >= endSilenceMs ? "ended" : "speaking";
    }
  };
}
