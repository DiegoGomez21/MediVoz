import { getJson, postJson } from "../../api/client";

// La búsqueda viaja en el cuerpo de un POST: lo que el usuario escribe no queda en las URL.
export function searchCatalog(query, limit = 5) {
  return postJson("/catalog/search", { query, limit });
}

export function getCatalogStatus() {
  return getJson("/catalog/status");
}

export function updateCatalog() {
  return postJson("/catalog/update");
}
