import { forgetProfile, getProfile } from "../profile/profileStore";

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

async function errorFromResponse(response) {
  // Cuando un servicio externo falla (5xx), la API lo explica en español dentro de "detail".
  if (response.status >= 500) {
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") {
        return new ApiError(body.detail, response.status);
      }
    } catch {
      // Respuesta sin cuerpo JSON.
    }
  }
  if (response.status === 404) {
    // La persona elegida ya no existe en este servidor: se vuelve a preguntar quién usa MediVoz.
    const body = await response.json().catch(() => null);
    if (body?.detail === "Profile not found") {
      forgetProfile();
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
 * X-Profile-Id names the person whose medication the request reads or changes: the one chosen
 * in the app, unless the request names another (a caregiver looks after several people).
 */
function withHeaders(options, profileId = getProfile().profileId) {
  const token = process.env.EXPO_PUBLIC_API_TOKEN;
  if (!token && !profileId) {
    return options;
  }
  const headers = { ...options?.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (profileId) headers["X-Profile-Id"] = String(profileId);
  return { ...options, headers };
}

async function request(path, plainOptions, { profileId, timeoutMs = TIMEOUT_MS, changesData = Boolean(plainOptions?.method) } = {}) {
  const abort = new globalThis.AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...withHeaders(plainOptions, profileId), signal: abort.signal });
  } catch {
    throw new ApiError(abort.signal.aborted ? SLOW_MESSAGE : OFFLINE_MESSAGE, 0);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw await errorFromResponse(response);
  }
  if (changesData) {
    notifyDataChanged();
  }
  return response;
}

export async function getJson(path, profileId) {
  const response = await request(path, undefined, { profileId });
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

export function postJson(path, body, profileId) {
  return requestJson(path, "POST", body, { profileId });
}

/** A POST that only asks (a conversation, a transcription): it must not make every screen load again. */
export function askJson(path, body, timeoutMs) {
  return requestJson(path, "POST", body, { timeoutMs, changesData: false });
}

export function patchJson(path, body) {
  return requestJson(path, "PATCH", body);
}

export async function deleteRequest(path, profileId) {
  await request(path, { method: "DELETE" }, { profileId });
}
