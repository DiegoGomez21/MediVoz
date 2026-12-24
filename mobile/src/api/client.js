import { forgetProfile, getProfile } from "../profile/profileStore";
import { deviceToken, forgetDeviceToken } from "./deviceToken";

const DEFAULT_API_URL = "http://10.0.2.2:8000";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL;

// Sin esto, con mala señal la pantalla se quedaría cargando sin fin.
const TIMEOUT_MS = 20000;
const OFFLINE_MESSAGE = "MediVoz no tiene conexión. Revisa el Wi-Fi o los datos del celular e inténtalo de nuevo.";
const SLOW_MESSAGE = "La conexión está muy lenta. Inténtalo de nuevo en un momento.";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

// Respuestas que la API explica en español dentro de "detail": sin permiso, único celular, código vencido y fallas de otro servicio.
const isExplained = (status) => status >= 500 || [403, 409, 410].includes(status);

async function errorFromResponse(response, { profileId, token } = {}) {
  if (isExplained(response.status)) {
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") {
        return new ApiError(body.detail, response.status);
      }
    } catch {
      // Respuesta sin cuerpo JSON.
    }
  }
  if (response.status === 401) {
    const body = await response.json().catch(() => null);
    if (body?.detail === "Device not linked") {
      await forgetDeviceToken(token);
      forgetProfile();
      return new ApiError("Este celular se desconectó de MediVoz. Conéctalo de nuevo.", 401);
    }
  }
  if (response.status === 404) {
    // Este celular ya no ve a la persona elegida: se vuelve a preguntar quién usa MediVoz.
    const body = await response.json().catch(() => null);
    if (body?.detail === "Profile not found") {
      // Una respuesta tardía sobre otra persona no borra a la que está elegida ahora.
      if (profileId === getProfile().profileId) {
        forgetProfile();
      }
      return new ApiError("Elige de nuevo quién usa MediVoz.", 404);
    }
    return new ApiError("Eso ya no está guardado. Vuelve a abrir la pantalla.", 404);
  }
  if (response.status === 400) {
    return new ApiError("Algunos datos no son válidos. Revísalos e inténtalo de nuevo.", 400);
  }
  return new ApiError("Algo falló en MediVoz. Inténtalo de nuevo en un momento.", response.status);
}

const dataListeners = new Set();

/** Calls `listener` after every successful change sent to the server; returns an unsubscribe function. */
export function onDataChanged(listener) {
  dataListeners.add(listener);
  return () => dataListeners.delete(listener);
}

export function notifyDataChanged() {
  dataListeners.forEach((listener) => listener());
}

/**
 * A public server (MEDIVOZ_API_TOKEN) needs the token baked into the build as EXPO_PUBLIC_API_TOKEN.
 */
async function send(path, options, timeoutMs, headers) {
  const token = process.env.EXPO_PUBLIC_API_TOKEN;
  const abort = new globalThis.AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    return await fetch(`${API_URL}${path}`, {
      ...options,
      headers: { ...options?.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      signal: abort.signal
    });
  } catch {
    throw new ApiError(abort.signal.aborted ? SLOW_MESSAGE : OFFLINE_MESSAGE, 0);
  } finally {
    clearTimeout(timer);
  }
}

/** The first request of a new phone asks the server for the phone's own secret. */
async function registerDevice() {
  const response = await send("/devices", { method: "POST" }, TIMEOUT_MS);
  if (!response.ok) {
    throw await errorFromResponse(response);
  }
  return (await response.json()).token;
}

/**
 * X-Device-Token says which phone asks. X-Profile-Id names the person whose data the request reads or
 * changes: the one chosen in the app, unless the request names another (a caregiver looks after several).
 */
async function request(path, options, { profileId = getProfile().profileId, timeoutMs = TIMEOUT_MS, changesData = Boolean(options?.method) } = {}) {
  let token;
  try {
    token = await deviceToken(registerDevice);
  } catch (error) {
    throw error instanceof ApiError ? error : new ApiError("MediVoz no pudo guardar su clave en este celular. Cierra la app y ábrela de nuevo.", 0);
  }
  const response = await send(path, options, timeoutMs, { "X-Device-Token": token, ...(profileId ? { "X-Profile-Id": String(profileId) } : {}) });

  if (!response.ok) {
    throw await errorFromResponse(response, { profileId, token });
  }
  if (changesData) {
    notifyDataChanged();
  }
  return response;
}

export async function getJson(path, profileId, timeoutMs) {
  const response = await request(path, undefined, { profileId, timeoutMs });
  return response.json();
}

async function requestJson(path, method, body, settings) {
  const response = await request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  }, settings);
  return response.json();
}

export function postJson(path, body, profileId, timeoutMs) {
  return requestJson(path, "POST", body, { profileId, timeoutMs });
}

/** A POST that only asks (a conversation, a transcription): it must not make every screen load again. */
export function askJson(path, body, timeoutMs) {
  return requestJson(path, "POST", body, { timeoutMs, changesData: false });
}

export function putJson(path, body) {
  return requestJson(path, "PUT", body);
}

export function patchJson(path, body) {
  return requestJson(path, "PATCH", body);
}

export async function deleteRequest(path, profileId, timeoutMs) {
  await request(path, { method: "DELETE" }, { profileId, timeoutMs });
}
