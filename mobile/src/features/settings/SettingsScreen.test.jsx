import React from "react";
import { act, create } from "react-test-renderer";

import { getSettings, updateSetting } from "../../settings/settingsStore";
import { findButton, press, visibleText } from "../../testUtils";

import { getCatalogStatus, updateCatalog } from "../catalog/catalogService";
import { getHealthStatus } from "../health/healthService";
import { speak } from "../voice/voiceService";
import { SettingsScreen } from "./SettingsScreen";

jest.mock("../catalog/catalogService", () => ({ getCatalogStatus: jest.fn(), updateCatalog: jest.fn() }));
jest.mock("../health/healthService", () => ({ getHealthStatus: jest.fn() }));
jest.mock("../voice/voiceService", () => ({ speak: jest.fn() }));

let mounted = [];

async function render(onBack = jest.fn()) {
  let screen;
  await act(async () => {
    screen = create(<SettingsScreen onBack={onBack} />);
  });
  mounted.push(screen);
  return screen;
}

function findSwitch(screen, label) {
  return screen.root.findAll((node) => node.props.accessibilityLabel === label && typeof node.props.onValueChange === "function")[0];
}

describe("SettingsScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getCatalogStatus.mockResolvedValue({ total: 1525, source: "bundled", updated_at: "2026-11-09T21:00:00Z" });
    getHealthStatus.mockResolvedValue({ status: "ok", service: "medivoz-api" });
  });

  // Los ajustes avisan a todas las pantallas montadas: se desmontan para que no reaccionen a la prueba siguiente.
  afterEach(() => {
    act(() => mounted.forEach((screen) => screen.unmount()));
    mounted = [];
  });

  it("changes the text size for the whole app", async () => {
    const screen = await render();

    await press(screen, "Muy grande");

    expect(getSettings().textSize).toBe("muy-grande");
    expect(findButton(screen, "Muy grande").props.accessibilityState).toEqual({ selected: true });
  });

  it("turns on high contrast and turns off vibration", async () => {
    const screen = await render();

    await act(async () => {
      findSwitch(screen, "Alto contraste").props.onValueChange(true);
      findSwitch(screen, "Vibración").props.onValueChange(false);
    });

    expect(getSettings().highContrast).toBe(true);
    expect(getSettings().hapticsEnabled).toBe(false);
  });

  it("uses the AI by default and lets the person turn it off", async () => {
    const screen = await render();

    expect(getSettings().aiEnabled).toBe(true);
    expect(visibleText(screen)).toContain("Si MediVoz no entiende una frase, se la envía a un modelo de IA (Claude) para interpretarla. Tu voz se transcribe en el servidor. Nada se guarda.");

    await act(async () => {
      findSwitch(screen, "Usar IA para entender mejor").props.onValueChange(false);
    });

    expect(getSettings().aiEnabled).toBe(false);
  });

  it("explains the selected performance profile", async () => {
    const screen = await render();

    await press(screen, "Ahorro");

    expect(getSettings().performance).toBe("ahorro");
    expect(visibleText(screen)).toContain("Sin animaciones ni sombras. Ideal para celulares lentos.");
  });

  it("changes the voice speed and plays a sample", async () => {
    const screen = await render();

    await press(screen, "Lenta");
    await press(screen, "Probar la voz");

    expect(getSettings().speechRate).toBe("lenta");
    expect(speak).toHaveBeenCalledWith("Hola, soy MediVoz. Así sonarán mis respuestas.");
  });

  it("shows the catalog and updates it from the official source", async () => {
    updateCatalog.mockResolvedValue({ total: 1600, source: "official", updated_at: "2026-11-10T15:00:00Z" });
    const screen = await render();

    expect(visibleText(screen).some((text) => typeof text === "string" && text.startsWith("1525 medicamentos del CUM. Versión incluida con la app"))).toBe(true);

    await press(screen, "Actualizar catálogo desde la fuente oficial");

    expect(updateCatalog).toHaveBeenCalledTimes(1);
    expect(visibleText(screen).some((text) => typeof text === "string" && text.startsWith("1600 medicamentos del CUM. Actualizado desde la fuente oficial"))).toBe(true);
  });

  it("keeps the catalog and explains when the official source fails", async () => {
    updateCatalog.mockRejectedValue(new Error("No fue posible consultar la fuente oficial del INVIMA. Se conserva el catálogo actual."));
    const screen = await render();

    await press(screen, "Actualizar catálogo desde la fuente oficial");

    expect(visibleText(screen)).toContain("No fue posible consultar la fuente oficial del INVIMA. Se conserva el catálogo actual.");
    expect(visibleText(screen).some((text) => typeof text === "string" && text.startsWith("1525 medicamentos del CUM."))).toBe(true);
  });

  it("reports the connection with the server and lets the user retry", async () => {
    getHealthStatus.mockRejectedValue(new Error("No hay conexión con MediVoz."));
    const screen = await render();

    expect(visibleText(screen)).toContain("Sin conexión con el servidor");
    expect(visibleText(screen)).toContain("No hay conexión con MediVoz.");

    getHealthStatus.mockResolvedValue({ status: "ok", service: "medivoz-api" });
    await press(screen, "Probar la conexión con el servidor");

    expect(visibleText(screen)).toContain("Conectado al servidor de MediVoz");
  });

  it("restores the default settings after confirming", async () => {
    updateSetting("textSize", "grande");
    updateSetting("highContrast", true);
    const screen = await render();

    await press(screen, "Restablecer ajustes");

    expect(getSettings().textSize).toBe("grande");

    await press(screen, "Confirmar: Restablecer ajustes");

    expect(getSettings().textSize).toBe("normal");
    expect(getSettings().highContrast).toBe(false);
  });

  it("goes back to the previous screen", async () => {
    const onBack = jest.fn();
    const screen = await render(onBack);

    await press(screen, "Volver");

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
