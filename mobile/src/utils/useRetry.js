import { useEffect } from "react";

const RETRY_MS = 15000;

/** Mientras haya un error en pantalla o datos por enviar vuelve a intentar solo: al regresar la conexión no hay que tocar nada. */
export function useRetry(isNeeded, retry) {
  useEffect(() => {
    if (!isNeeded) {
      return undefined;
    }
    const timer = setInterval(retry, RETRY_MS);
    return () => clearInterval(timer);
  }, [isNeeded, retry]);
}
