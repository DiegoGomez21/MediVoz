import { createContext, useContext } from "react";

// Acciones de navegación que la pantalla base muestra en su encabezado (abrir ajustes, volver).
const ScreenActionsContext = createContext({ openSettings: null });

export const ScreenActionsProvider = ScreenActionsContext.Provider;

export function useScreenActions() {
  return useContext(ScreenActionsContext);
}
