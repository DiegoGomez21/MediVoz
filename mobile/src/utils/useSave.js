import { useCallback, useState } from "react";

import { messageOf } from "./errors";

/** Lo que repite todo formulario: esperar mientras guarda y mostrar el error si algo falla. */
export function useSave() {
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const save = useCallback(async (action) => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await action();
    } catch (error) {
      setErrorMessage(messageOf(error));
    } finally {
      setIsSaving(false);
    }
  }, []);

  return { isSaving, errorMessage, setErrorMessage, save };
}
