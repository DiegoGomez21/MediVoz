import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { getProfile, subscribeProfile } from "../profile/profileStore";
import { getSettings, updateSetting } from "../settings/settingsStore";

// Copia en el celular de lo último que respondió el servidor, para verlo sin internet. Solo con «Usar sin internet».
const PREFIX = "medivoz.saved.v1/";
// Tras una falla de conexión se usa la copia sin esperar otra vez; `useRetry` vuelve a probar a los 15 s.
const RECENT_MS = 10000;
// Con una copia a la mano no vale la pena esperar los 20 s de siempre.
export const SHORT_TIMEOUT_MS = 8000;

/** `savedAt`: hora de la copia que se está mostrando, o null con conexión. `pending`: tomas por enviar. */
let state = { savedAt: null, pending: 0 };
let failedAt = 0;
const listeners = new Set();

function setState(change) {
  const next = { ...state, ...change };
  if (next.savedAt !== state.savedAt || next.pending !== state.pending) {
    state = next;
    listeners.forEach((listener) => listener());
  }
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getOffline() {
  return state;
}

export function useOffline() {
  return useSyncExternalStore(subscribe, getOffline, getOffline);
}

export function setPending(pending) {
  setState({ pending });
}

/** El servidor no se alcanzó (sin internet o muy lento); un rechazo del servidor no cuenta. */
export function isConnectionError(error) {
  return error?.status === 0;
}

export function justFailed() {
  return Date.now() - failedAt < RECENT_MS;
}

export function markFailed() {
  failedAt = Date.now();
}

export function markOnline() {
  failedAt = 0;
  setState({ savedAt: null });
}

const keyOf = (path, owner) => `${PREFIX}${owner}${path}`;

export async function readSaved(path, owner) {
  try {
    return JSON.parse(await AsyncStorage.getItem(keyOf(path, owner)));
  } catch {
    return null;
  }
}

async function save(path, owner, entry) {
  // Una respuesta tardía no vuelve a guardar lo de alguien a quien este celular ya dejó de ver.
  if (getSettings().offlineEnabled && getProfile().role) {
    await AsyncStorage.setItem(keyOf(path, owner), JSON.stringify(entry)).catch(() => {});
  }
}

/** Corrige la copia después de un cambio que el servidor ya aceptó. */
export async function updateSaved(path, owner, change) {
  const entry = await readSaved(path, owner);
  if (entry) {
    await save(path, owner, { ...entry, data: change(entry.data) });
  }
}

/** Pide con `fetchData(timeoutMs)` y guarda una copia; sin conexión responde con la copia, si hay. */
export async function readThrough(path, owner, fetchData, findSaved = () => readSaved(path, owner)) {
  const saved = getSettings().offlineEnabled ? await findSaved() : null;
  if (!saved || !justFailed()) {
    try {
      const data = await fetchData(saved ? SHORT_TIMEOUT_MS : undefined);
      markOnline();
      await save(path, owner, { savedAt: Date.now(), data });
      return data;
    } catch (error) {
      if (!saved || !isConnectionError(error)) {
        throw error;
      }
      markFailed();
    }
  }
  setState({ savedAt: saved.savedAt });
  return saved.data;
}

/** Borra las copias; con `people` (ids), solo las de quienes ya no están. */
export async function clearSaved(people = null) {
  const keys = (await AsyncStorage.getAllKeys().catch(() => [])).filter((key) => key.startsWith(PREFIX));
  const isKept = (key) => people?.some((id) => key.startsWith(`${PREFIX}${id}/`)) || (people && key.startsWith(`${PREFIX}all/`));
  await Promise.all(keys.filter((key) => !isKept(key)).map((key) => AsyncStorage.removeItem(key)));
}

/** «Usar sin internet»: al apagarlo se borra lo guardado. */
export function setOfflineEnabled(value) {
  updateSetting("offlineEnabled", value);
  if (!value) {
    setState({ savedAt: null });
    void clearSaved().catch(() => {});
  }
}

// Celular desconectado o sin personas: no queda nada de ellas aquí.
subscribeProfile(() => {
  if (!getProfile().role) {
    void clearSaved().catch(() => {});
  }
});
