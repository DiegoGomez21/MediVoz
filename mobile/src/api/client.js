const DEFAULT_API_URL = "http://10.0.2.2:8000";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL;

export async function getJson(path) {
  const response = await fetch(`${API_URL}${path}`);

  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }

  return response.json();
}

async function requestJson(path, method, body) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }

  return response.json();
}

export function postJson(path, body) {
  return requestJson(path, "POST", body);
}

export function patchJson(path, body) {
  return requestJson(path, "PATCH", body);
}

export async function deleteRequest(path) {
  const response = await fetch(`${API_URL}${path}`, { method: "DELETE" });

  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }
}
