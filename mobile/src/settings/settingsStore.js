import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "medivoz.settings.v1";

export const TEXT_SIZES = [
  { value: "normal", label: "Normal", scale: 1 },
  { value: "grande", label: "Grande", scale: 1.15 },
  { value: "muy-grande", label: "Muy grande", scale: 1.3 }
];

// Perfil de rendimiento: cuánta animación y cuántos efectos dibuja la app.
export const PERFORMANCE_PROFILES = [
  { value: "fluido", label: "Fluido", description: "Todas las animaciones y sombras." },
  { value: "equilibrado", label: "Equilibrado", description: "Solo transiciones suaves, sin movimiento." },
  { value: "ahorro", label: "Ahorro", description: "Sin animaciones ni sombras. Ideal para celulares lentos." }
];

export const SPEECH_RATES = [
  { value: "lenta", label: "Lenta", rate: 0.75 },
  { value: "normal", label: "Normal", rate: 0.9 },
  { value: "rapida", label: "Rápida", rate: 1.05 }
];

// Cuánto espera el micrófono abierto después de una alarma antes de colgar.
export const ALARM_WAITS = [
  { value: 15, label: "15 s" },
  { value: 30, label: "30 s" },
  { value: 60, label: "1 min" }
];

export const DEFAULT_SETTINGS = Object.freeze({
  textSize: "normal",
  highContrast: false,
  performance: "fluido",
  hapticsEnabled: true,
  speechEnabled: true,
  speechRate: "normal",
  // Off by default: the conversation only goes to the AI provider with explicit consent.
  // On by default so voice works when the app opens; Ajustes explains it and turns it off.
  aiEnabled: true,
  alarmCallEnabled: true,
  alarmWaitSeconds: 30
});

const ALLOWED_VALUES = {
  textSize: TEXT_SIZES.map((option) => option.value),
  highContrast: [true, false],
  performance: PERFORMANCE_PROFILES.map((option) => option.value),
  hapticsEnabled: [true, false],
  speechEnabled: [true, false],
  speechRate: SPEECH_RATES.map((option) => option.value),
  aiEnabled: [true, false],
  alarmCallEnabled: [true, false],
  alarmWaitSeconds: ALARM_WAITS.map((option) => option.value)
};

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
  Object.keys(ALLOWED_VALUES).forEach((key) => {
    if (stored && ALLOWED_VALUES[key].includes(stored[key])) {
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
  if (!ALLOWED_VALUES[key]?.includes(value) || settings[key] === value) {
    return;
  }
  setSettings({ ...settings, [key]: value });
  persist();
}

export function resetSettings() {
  setSettings(DEFAULT_SETTINGS);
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
