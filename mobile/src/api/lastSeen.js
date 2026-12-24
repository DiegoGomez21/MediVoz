import { getProfile } from "../profile/profileStore";

// Lo último que mostró cada pantalla, solo en memoria: al volver se ve de inmediato mientras llega lo nuevo.
const seen = new Map();

/** Cambia con la persona y con el día: nunca se muestra lo de otra persona ni las tomas de ayer. */
export function seenKey() {
  return `${getProfile().profileId}/${new Date().toDateString()}`;
}

/** `key` se pide antes de consultar: si la persona cambia a mitad de camino, lo guardado no se mezcla. */
export function remember(screen, key, data) {
  seen.set(screen, { key, data });
}

export function recall(screen) {
  const last = seen.get(screen);
  return last?.key === seenKey() ? last.data : null;
}

/** Para `setState`: si llegó lo mismo que ya se ve, la pantalla no se vuelve a dibujar. */
export function keepIfSame(next) {
  return (current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next);
}

export function forgetSeen() {
  seen.clear();
}
