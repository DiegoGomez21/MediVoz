import { forgetProfile, getProfile } from "../profile/profileStore";

const DEFAULT_API_URL = "http://10.0.2.2:8000";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL;

const OFFLINE_MESSAGE = "No hay conexión con MediVoz. Revisa que el servidor esté encendido y que el Wi-Fi esté activo.";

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
    return new ApiError("Ese registro ya no existe. Actualiza la pantalla.", 404);
  }
  if (response.status === 400) {
    return new ApiError("Algunos datos no son válidos. Revísalos e inténtalo de nuevo.", 400);
  }
  return new ApiError(`El servidor de MediVoz respondió con un error (${response.status}).`, response.status);
}

const dataListeners = new Set();

/** Calls `listener` after every successful change sent to the server; returns an unsubscribe function. */
export function onDataChanged(listener) {
  dataListeners.add(listener);
  return () => dataListeners.delete(listener);
}

/**
 * A public server (MEDIVOZ_API_TOKEN) needs the token baked into the build as EXPO_PUBLIC_API_TOKEN.
 * X-Profile-Id names the person whose medication the request reads or changes.
 */
function withHeaders(options) {
  const token = process.env.EXPO_PUBLIC_API_TOKEN;
  const { profileId } = getProfile();
  if (!token && !profileId) {
    return options;
  }
  const headers = { ...options?.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (profileId) headers["X-Profile-Id"] = String(profileId);
  return { ...options, headers };
}

async function request(path, plainOptions) {
  const options = withHeaders(plainOptions);
  let response;
  try {
    response = options ? await fetch(`${API_URL}${path}`, options) : await fetch(`${API_URL}${path}`);
  } catch {
    throw new ApiError(OFFLINE_MESSAGE, 0);
  }

  if (!response.ok) {
    throw await errorFromResponse(response);
  }
  if (options?.method) {
    dataListeners.forEach((listener) => listener());
  }
  return response;
}

export async function getJson(path) {
  const response = await request(path);
  return response.json();
}

async function requestJson(path, method, body) {
  const response = await request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return response.json();
}

export function postJson(path, body) {
  return requestJson(path, "POST", body);
}

export function patchJson(path, body) {
  return requestJson(path, "PATCH", body);
}

export async function deleteRequest(path) {
  await request(path, { method: "DELETE" });
}
