import { useEffect, useState } from "react";

import { currentTime } from "./format";

const CHECK_MS = 15000;

/** Hora del reloj ("14:05") que se actualiza sola: con la app abierta, una toma pasa a "atrasada" sin tocar nada. */
export function useCurrentTime() {
  const [time, setTime] = useState(() => currentTime());

  useEffect(() => {
    const timer = setInterval(() => setTime(currentTime()), CHECK_MS);
    return () => clearInterval(timer);
  }, []);

  return time;
}
