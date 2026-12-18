import { useEffect, useRef, useState } from "react";

import { searchCatalog } from "./catalogService";

export const MIN_SEARCH_LENGTH = 2;
const DEBOUNCE_MS = 250;

// Autocompletado del catálogo CUM. Espera a que el usuario deje de escribir
// y descarta las respuestas que llegan tarde.
export function useCatalogSearch(query, enabled = true) {
  const [suggestions, setSuggestions] = useState([]);
  const [status, setStatus] = useState("idle");
  const latestRequest = useRef(0);

  useEffect(() => {
    const cleanedQuery = query.trim();
    latestRequest.current += 1;
    const requestId = latestRequest.current;

    if (!enabled || cleanedQuery.length < MIN_SEARCH_LENGTH) {
      setSuggestions([]);
      setStatus("idle");
      return undefined;
    }

    setStatus("searching");
    const timer = setTimeout(async () => {
      try {
        const results = await searchCatalog(cleanedQuery);
        if (latestRequest.current === requestId) {
          setSuggestions(results);
          setStatus(results.length > 0 ? "results" : "empty");
        }
      } catch {
        if (latestRequest.current === requestId) {
          setSuggestions([]);
          setStatus("unavailable");
        }
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [enabled, query]);

  return { suggestions, status };
}
