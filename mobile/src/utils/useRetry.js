import { useEffect } from "react";

const RETRY_MS = 15000;

/** Mientras haya un error en pantalla vuelve a intentar solo: al regresar la conexión no hay que tocar nada. */
export function useRetry(errorMessage, retry) {
  useEffect(() => {
    if (!errorMessage) {
      return undefined;
    }
    const timer = setInterval(retry, RETRY_MS);
    return () => clearInterval(timer);
  }, [errorMessage, retry]);
}
