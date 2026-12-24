import AsyncStorage from "@react-native-async-storage/async-storage";

import { deleteRequest, notifyDataChanged, postJson } from "../../api/client";
import { isConnectionError, justFailed, markFailed, markOnline, setPending, SHORT_TIMEOUT_MS, updateSaved } from "../../api/offline";
import { showToast } from "../../feedback/toastStore";
import { getSettings } from "../../settings/settingsStore";

// Tomas registradas que el servidor todavía no tiene. No llevan nombres: solo números, la acción y la hora.
const KEY = "medivoz.pendingDoses.v1";
const TODAY = "/reminders/today";
const STATUS = { taken: "taken", skipped: "skipped", undo: "pending" };
// El servidor nunca la va a aceptar (la medicina o la persona ya no están); con otras fallas se vuelve a intentar.
const isRejected = (error) => [400, 403, 404].includes(error?.status);

let queue = [];
let loading = null;
let sending = null;
let count = 0;
const awaited = new Set();

function load() {
  loading ??= (async () => {
    try {
      const stored = JSON.parse(await AsyncStorage.getItem(KEY));
      queue = Array.isArray(stored) ? stored : [];
    } catch {
      queue = [];
    }
    setPending(queue.length);
  })();
  return loading;
}

async function setQueue(next) {
  queue = next;
  setPending(queue.length);
  await AsyncStorage.setItem(KEY, JSON.stringify(queue));
}

function send({ action, reminderId, profileId, at }, timeoutMs) {
  // Cuánto hace, no a qué hora: el reloj del celular puede estar mal.
  const ago = Math.max(0, Math.floor((Date.now() - at) / 1000));
  const query = ago > 0 ? `?ago=${ago}` : "";
  const path = `/reminders/${reminderId}`;
  return action === "undo"
    ? deleteRequest(`${path}/today${query}`, profileId, timeoutMs)
    : postJson(`${path}/${action}${query}`, undefined, profileId, timeoutMs);
}

const isToday = (at) => new Date(at).toDateString() === new Date().toDateString();

function applyDose(reminders, { action, reminderId, at }) {
  if (!STATUS[action] || !isToday(at)) {
    return reminders;
  }
  return reminders.map((reminder) => (reminder.id === reminderId
    ? { ...reminder, today_status: STATUS[action], today_logged_at: action === "undo" ? null : new Date(at).toISOString() }
    : reminder));
}

/** Las tomas de hoy con lo que este celular registró y aún no se envía. */
export function withPendingDoses(reminders, profileId) {
  return queue.filter((item) => item.profileId === profileId).reduce(applyDose, reminders);
}

async function sendAll() {
  const results = new Map();
  const blocked = new Set();
  for (;;) {
    // En orden: «me la tomé» y luego «deshacer» no pueden llegar al revés.
    const item = queue.find((candidate) => !blocked.has(candidate.reminderId));
    if (!item) break;
    try {
      results.set(item.id, { value: await send(item, SHORT_TIMEOUT_MS) });
      markOnline();
      await updateSaved(TODAY, item.profileId, (reminders) => applyDose(reminders, item));
    } catch (error) {
      if (isConnectionError(error)) {
        markFailed();
        break;
      }
      if (!isRejected(error)) {
        blocked.add(item.reminderId);
        continue;
      }
      results.set(item.id, { error });
      if (!awaited.has(item.id)) {
        showToast({ message: "Una toma no se pudo enviar: esa medicina ya no está guardada.", tone: "danger" });
      }
    }
    await setQueue(queue.filter((candidate) => candidate.id !== item.id)).catch(() => {});
  }
  sending = null;
  return results;
}

/** Envía lo que esté guardado. Varias pantallas a la vez comparten el mismo envío. */
export async function sendPendingDoses() {
  await load();
  if (queue.length === 0 || (justFailed() && !sending)) {
    return new Map();
  }
  sending ??= sendAll();
  return sending;
}

/**
 * Registra `action` ("taken", "skipped", "snoozed" o "undo"). Primero queda en el celular y luego se envía:
 * sin internet, o si la app se cierra a mitad de camino, no se pierde.
 */
export async function recordDose(action, reminderId, profileId) {
  const at = Date.now();
  count += 1;
  const item = { id: `${at}-${count}`, action, reminderId, profileId, at };
  await load();
  if (!getSettings().offlineEnabled) {
    return send(item);
  }
  awaited.add(item.id);
  try {
    try {
      await setQueue([...queue, item]);
    } catch {
      // Sin espacio para guardarla: se envía directo y, si falla, la persona lo sabe.
      queue = queue.filter((candidate) => candidate.id !== item.id);
      setPending(queue.length);
      return await send(item);
    }
    const result = (await sendPendingDoses()).get(item.id);
    if (result?.error) {
      throw result.error;
    }
    if (!result) {
      // Las pantallas y las alarmas también cambian con una toma que aún no se envía.
      notifyDataChanged();
    }
    return result?.value ?? null;
  } finally {
    awaited.delete(item.id);
  }
}

/** Olvida lo pendiente de quienes este celular ya no ve. */
export async function keepPendingOf(people) {
  await load();
  if (queue.some((item) => !people.includes(item.profileId))) {
    await setQueue(queue.filter((item) => people.includes(item.profileId))).catch(() => {});
  }
}
