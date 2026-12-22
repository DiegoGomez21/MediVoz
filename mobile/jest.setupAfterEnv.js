import { forgetSeen } from "./src/api/lastSeen";
import { clearToastSilently } from "./src/feedback/toastStore";
import { restoreDefaultsSilently } from "./src/settings/settingsStore";

// Los ajustes y el aviso activo viven en memoria: cada prueba empieza con los valores por defecto.
afterEach(() => {
  restoreDefaultsSilently();
  clearToastSilently();
  forgetSeen();
});
