import AsyncStorage from "@react-native-async-storage/async-storage";
import { totalMemory } from "expo-device";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "medivoz.settings.v1";

// Sube cuando cambia lo que se autoriza (backend/app/privacy.py): MediVoz vuelve a preguntar.
export const CONSENT_VERSION = 2;

export const TEXT_SIZES = [
  { value: "normal", label: "Normal", scale: 1 },
  { value: "grande", label: "Grande", scale: 1.15 },
  { value: "muy-grande", label: "Muy grande", scale: 1.3 }
];

// Los colores de cada tema están en `theme/colors.js`.
export const THEMES = [
  { value: "verde", label: "Verde" },
  { value: "azul", label: "Azul" },
  { value: "contraste", label: "Contraste" }
];

// Perfil de rendimiento: cuánta animación y cuántos efectos dibuja la app.
export const PERFORMANCE_PROFILES = [
  { value: "fluido", label: "Fluido", description: "Todas las animaciones y sombras." },
  { value: "equilibrado", label: "Equilibrado", description: "Solo transiciones suaves, sin movimiento ni sombras." },
  { value: "ahorro", label: "Ahorro", description: "Sin animaciones ni sombras. Ideal para celulares lentos." }
];

export const SPEECH_RATES = [
  { value: "lenta", label: "Lenta", rate: 0.75 },
  { value: "normal", label: "Normal", rate: 0.9 },
  { value: "rapida", label: "Rápida", rate: 1.05 }
];

export const SPEECH_PITCHES = [
  { value: "grave", label: "Grave", pitch: 0.8 },
  { value: "normal", label: "Normal", pitch: 1 },
  { value: "aguda", label: "Aguda", pitch: 1.2 }
];

// Parte del volumen del celular: «Alto» lo usa todo; una app no puede sonar más fuerte.
export const SPEECH_VOLUMES = [
  { value: "bajo", label: "Bajo", volume: 0.35 },
  { value: "medio", label: "Medio", volume: 0.65 },
  { value: "alto", label: "Alto", volume: 1 }
];

export const MICROPHONES = [
  { value: "celular", label: "Celular" },
  { value: "bluetooth", label: "Audífonos", accessibilityLabel: "Audífonos Bluetooth" }
];

// Silencio que da por terminada una frase. Si la persona ya hizo una pausa larga hablando, MediVoz espera más.
export const LISTEN_PAUSES = [
  { value: "corta", label: "Poco", accessibilityLabel: "Esperar poco", silenceMs: 1000 },
  { value: "normal", label: "Normal", accessibilityLabel: "Espera normal", silenceMs: 1500 },
  { value: "larga", label: "Mucho", accessibilityLabel: "Esperar mucho", silenceMs: 2500 }
];

// Cuánto espera el micrófono abierto después de una alarma antes de colgar.
export const ALARM_WAITS = [
  { value: 15, label: "15 s" },
  { value: 30, label: "30 s" },
  { value: 60, label: "1 min" }
];

// Un celular de 3 GB o menos empieza sin movimiento ni sombras: gasta menos procesador. Se puede cambiar en Ajustes.
const MODEST_MEMORY = 3.2 * 1024 ** 3;

export const DEFAULT_SETTINGS = Object.freeze({
  textSize: "normal",
  theme: "verde",
  darkBackground: false,
  performance: totalMemory && totalMemory < MODEST_MEMORY ? "equilibrado" : "fluido",
  hapticsEnabled: true,
  speechEnabled: true,
  speechRate: "normal",
  speechPitch: "normal",
  speechVolume: "alto",
  // Identificador de una voz del celular; null deja que MediVoz elija.
  speechVoice: null,
  microphone: "celular",
  listenPause: "normal",
  // Nada se usa antes de `acceptedConsent`: la primera pantalla pregunta y deja aquí la respuesta.
  acceptedConsent: 0,
  aiEnabled: true,
  // Copia de las medicinas y las tomas en el celular (src/api/offline.js).
  offlineEnabled: true,
  alarmCallEnabled: true,
  alarmWaitSeconds: 30
});

const ALLOWED_VALUES = {
  textSize: TEXT_SIZES.map((option) => option.value),
  theme: THEMES.map((option) => option.value),
  darkBackground: [true, false],
  performance: PERFORMANCE_PROFILES.map((option) => option.value),
  hapticsEnabled: [true, false],
  speechEnabled: [true, false],
  speechRate: SPEECH_RATES.map((option) => option.value),
  speechPitch: SPEECH_PITCHES.map((option) => option.value),
  speechVolume: SPEECH_VOLUMES.map((option) => option.value),
  microphone: MICROPHONES.map((option) => option.value),
  listenPause: LISTEN_PAUSES.map((option) => option.value),
  acceptedConsent: [CONSENT_VERSION],
  aiEnabled: [true, false],
  offlineEnabled: [true, false],
  alarmCallEnabled: [true, false],
  alarmWaitSeconds: ALARM_WAITS.map((option) => option.value)
};

function isValid(key, value) {
  // Las voces dependen de cada celular: si la guardada ya no está, `speak` usa la automática.
  if (key === "speechVoice") {
    return value === null || (typeof value === "string" && value.length > 0);
  }
  return Boolean(ALLOWED_VALUES[key]?.includes(value));
}

let settings = DEFAULT_SETTINGS;
const listeners = new Set();

function setSettings(nextSettings) {
  settings = nextSettings;
  listeners.forEach((listener) => listener());
}

function persist() {
  // Los ajustes son una comodidad: si el almacenamiento falla, la app sigue con los valores en memoria.
  Promise.resolve()
    .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(settings)))
    .catch(() => {});
}

function sanitize(stored) {
  const clean = { ...DEFAULT_SETTINGS };
  // Hasta la versión 0.5.0 el contraste fuerte era un interruptor aparte.
  if (stored?.highContrast === true) {
    clean.theme = "contraste";
  }
  Object.keys(DEFAULT_SETTINGS).forEach((key) => {
    if (stored && isValid(key, stored[key])) {
      clean[key] = stored[key];
    }
  });
  return clean;
}

export function getSettings() {
  return settings;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function updateSetting(key, value) {
  if (!isValid(key, value) || settings[key] === value) {
    return;
  }
  setSettings({ ...settings, [key]: value });
  persist();
}

export function resetSettings() {
  // Lo que la persona autorizó no es un ajuste de comodidad: restablecer no lo cambia.
  const { acceptedConsent, aiEnabled, offlineEnabled } = settings;
  setSettings({ ...DEFAULT_SETTINGS, acceptedConsent, aiEnabled, offlineEnabled });
  persist();
}

// Solo para pruebas: vuelve a los valores por defecto sin avisar a las pantallas de una prueba que ya terminó.
export function restoreDefaultsSilently() {
  settings = DEFAULT_SETTINGS;
}

export async function loadSettings() {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (stored) {
      setSettings(sanitize(JSON.parse(stored)));
    }
  } catch {
    // Ajustes ilegibles: se conservan los valores por defecto.
  }
  return settings;
}

export function useSettings() {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}

export function textScaleOf(currentSettings) {
  return TEXT_SIZES.find((option) => option.value === currentSettings.textSize)?.scale ?? 1;
}

export function speechRateOf(currentSettings) {
  return SPEECH_RATES.find((option) => option.value === currentSettings.speechRate)?.rate ?? 0.9;
}

export function speechPitchOf(currentSettings) {
  return SPEECH_PITCHES.find((option) => option.value === currentSettings.speechPitch)?.pitch ?? 1;
}

export function speechVolumeOf(currentSettings) {
  return SPEECH_VOLUMES.find((option) => option.value === currentSettings.speechVolume)?.volume ?? 1;
}

export function listenPauseOf(currentSettings) {
  return LISTEN_PAUSES.find((option) => option.value === currentSettings.listenPause)?.silenceMs ?? 1500;
}
