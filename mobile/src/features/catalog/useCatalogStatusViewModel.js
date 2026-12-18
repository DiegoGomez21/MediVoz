import { useCallback, useEffect, useState } from "react";

import { getCatalogStatus, updateCatalog } from "./catalogService";

function messageOf(error, fallback) {
  return error instanceof Error ? error.message : fallback;
}

// Estado del catálogo CUM local y su actualización manual desde la fuente oficial.
export function useCatalogStatusViewModel() {
  const [status, setStatus] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const loadStatus = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      setStatus(await getCatalogStatus());
    } catch (error) {
      setErrorMessage(messageOf(error, "No fue posible consultar el catálogo."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const updateFromOfficialSource = useCallback(async () => {
    setIsUpdating(true);
    setErrorMessage(null);

    try {
      const updatedStatus = await updateCatalog();
      setStatus(updatedStatus);
      return updatedStatus;
    } catch (error) {
      setErrorMessage(messageOf(error, "No fue posible actualizar el catálogo."));
      return null;
    } finally {
      setIsUpdating(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  return { status, isLoading, isUpdating, errorMessage, loadStatus, updateFromOfficialSource };
}
