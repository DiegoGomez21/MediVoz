/** El mensaje para la persona; `fallback` cuando el error no trae uno. */
export function messageOf(error, fallback = "No se pudo completar. Inténtalo de nuevo.") {
  return error instanceof Error && error.message ? error.message : fallback;
}
