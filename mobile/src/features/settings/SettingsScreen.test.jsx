import React from "react";
import { Linking } from "react-native";
import { act, create } from "react-test-renderer";

import { getSettings, updateSetting } from "../../settings/settingsStore";
import { findButton, press, visibleText } from "../../testUtils";

import { getCatalogStatus, updateCatalog } from "../catalog/catalogService";
import { getHealthStatus } from "../health/healthService";
import { requestRecordingPermissionsAsync } from "expo-audio";
import { listSpanishVoices, speak, transcribeRecording } from "../voice/voiceService";
import { MIC_TEST_MS } from "../voice/useMicrophoneTestViewModel";
import { onAlarmCall } from "../notifications/alarmCall";
import { scheduleTestAlert } from "../notifications/doseNotifications";
import { SettingsScreen } from "./SettingsScreen";

jest.mock("../catalog/catalogService", () => ({ getCatalogStatus: jest.fn(), updateCatalog: jest.fn() }));
jest.mock("../health/healthService", () => ({ getHealthStatus: jest.fn() }));
jest.mock("../voice/voiceService", () => ({ discardRecording: jest.fn(), listSpanishVoices: jest.fn(), speak: jest.fn(), stopSpeaking: jest.fn(), transcribeRecording: jest.fn() }));

const mockRecorder = { prepareToRecordAsync: jest.fn(), record: jest.fn(), stop: jest.fn(), getStatus: () => mockRecorderState, getAvailableInputs: () => mockInputs, getCurrentInput: jest.fn(), setInput: jest.fn(), uri: "file:///cache/mic-test.m4a" };
const mockInputs = [{ uid: "Built-In Microphone" }, { uid: "AA:BB-tsco" }];
const mockRecorderState = { metering: -20 };
jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  requestRecordingPermissionsAsync: jest.fn(),
  setAudioModeAsync: jest.fn(),
  useAudioRecorder: () => mockRecorder
}));

let mounted = [];

async function render(onBack = jest.fn()) {
  let screen;
  await act(async () => {
    screen = create(<SettingsScreen onBack={onBack} />);
  });
  mounted.push(screen);
  return screen;
}

// Lo que casi nadie cambia está en "Más opciones", en secciones plegables.
async function openSection(screen, title) {
  await press(screen, "Más opciones");
  await press(screen, title);
}

function findSwitch(screen, label) {
  return screen.root.findAll((node) => node.props.accessibilityLabel === label && typeof node.props.onValueChange === "function")[0];
}

describe("SettingsScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getCatalogStatus.mockResolvedValue({ total: 1525, source: "bundled", updated_at: "2026-11-09T21:00:00Z" });
    getHealthStatus.mockResolvedValue({ status: "ok", service: "medivoz-api" });
    listSpanishVoices.mockResolvedValue([
      { value: "es-us-x-esc-local", label: "Voz 1", region: "Latinoamérica" },
      { value: "es-mx-x-abc-local", label: "Voz 2", region: "México" }
    ]);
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

  it("changes the colors, the background and the vibration", async () => {
    const screen = await render();

    await act(async () => {
      findSwitch(screen, "Fondo oscuro").props.onValueChange(true);
    });
    await press(screen, "Azul");
    await openSection(screen, "Movimiento y vibración");
    await act(async () => {
      findSwitch(screen, "Vibración").props.onValueChange(false);
    });

    expect(getSettings()).toMatchObject({ theme: "azul", darkBackground: true });
    expect(getSettings().hapticsEnabled).toBe(false);
  });

  it("uses the AI by default and lets the person turn it off", async () => {
    const screen = await render();
    await press(screen, "Voz de MediVoz");

    expect(getSettings().aiEnabled).toBe(true);
    expect(visibleText(screen)).toContain("Para entenderte mejor, MediVoz envía lo que dices, y las órdenes médicas que elijas, a un servicio de inteligencia artificial (OpenCode). No se guarda tu voz, lo que dices ni la foto.");

    await act(async () => {
      findSwitch(screen, "Entender mejor con inteligencia artificial").props.onValueChange(false);
    });

    expect(getSettings().aiEnabled).toBe(false);
  });

  describe("microphone test", () => {
    beforeEach(() => {
      jest.useFakeTimers();
      mockRecorderState.metering = -20;
      requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
      transcribeRecording.mockResolvedValue("Ya me tomé el losartán");
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    async function runTest(screen) {
      await press(screen, "Probar el micrófono");
      await act(async () => {
        jest.advanceTimersByTime(MIC_TEST_MS + 100);
      });
    }

    it("asks for the microphone, records, transcribes and says everything works", async () => {
      const screen = await render();

      await press(screen, "Probar el micrófono");

      expect(requestRecordingPermissionsAsync).toHaveBeenCalledTimes(1);
      expect(mockRecorder.record).toHaveBeenCalledTimes(1);
      expect(visibleText(screen)).toContain("Di en voz alta: «Ya me tomé el losartán».");

      await act(async () => {
        jest.advanceTimersByTime(MIC_TEST_MS + 100);
      });

      expect(mockRecorder.stop).toHaveBeenCalled();
      expect(transcribeRecording).toHaveBeenCalledWith("file:///cache/mic-test.m4a");
      const text = visibleText(screen);
      expect(text).toContain("MediVoz puede usar el micrófono.");
      expect(text).toContain("Se oyó tu voz con buen volumen.");
      expect(text).toContain("Entendí: «Ya me tomé el losartán»");
      expect(text).toContain("Todo funciona. Ya puedes hablar con MediVoz.");
    });

    it("records with the Bluetooth headset and says which one it heard", async () => {
      mockRecorder.getCurrentInput.mockResolvedValue({ name: "Audífonos de Ana", type: "BluetoothHFP" });
      const screen = await render();

      await press(screen, "Audífonos Bluetooth");
      await runTest(screen);

      expect(getSettings().microphone).toBe("bluetooth");
      expect(mockRecorder.setInput).toHaveBeenCalledWith("AA:BB-tsco");
      expect(visibleText(screen)).toEqual(expect.arrayContaining(["Te escuché por «Audífonos de Ana».", "Todo funciona. Ya puedes hablar con MediVoz."]));
    });

    it("says it used the phone when no headset is connected", async () => {
      mockRecorder.getCurrentInput.mockResolvedValue({ name: "iPhone", type: "MicrophoneBuiltIn" });
      const screen = await render();

      await press(screen, "Audífonos Bluetooth");
      await runTest(screen);

      const text = visibleText(screen);
      expect(text).toContain("No encontré audífonos Bluetooth con micrófono, así que usé el del celular. Conéctalos y prueba otra vez.");
      expect(text).toContain("Entendí: «Ya me tomé el losartán»");
      expect(text).not.toContain("Todo funciona. Ya puedes hablar con MediVoz.");
    });

    it("lets the person stop the test early", async () => {
      const screen = await render();

      await press(screen, "Probar el micrófono");
      await press(screen, "Terminar la prueba");

      expect(mockRecorder.stop).toHaveBeenCalled();
      expect(transcribeRecording).toHaveBeenCalledTimes(1);
    });

    it("explains how to grant the permission when it is denied", async () => {
      requestRecordingPermissionsAsync.mockResolvedValue({ granted: false });
      const screen = await render();

      await press(screen, "Probar el micrófono");

      expect(mockRecorder.record).not.toHaveBeenCalled();
      expect(visibleText(screen)).toContain("MediVoz no tiene permiso para usar el micrófono. Actívalo en los ajustes del teléfono: Aplicaciones, MediVoz (o Expo Go), Permisos, Micrófono.");
      const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
      await press(screen, "Abrir los ajustes del teléfono");
      expect(openSettings).toHaveBeenCalledTimes(1);
    });

    it("warns when the voice is too low and when the server cannot transcribe", async () => {
      mockRecorderState.metering = -55;
      transcribeRecording.mockRejectedValue(new Error("No te entendí. Inténtalo de nuevo, hablando cerca del teléfono."));
      const screen = await render();

      await runTest(screen);

      const text = visibleText(screen);
      expect(text).toContain("Se oyó muy bajo. Habla más cerca del micrófono.");
      expect(text).toContain("No te entendí. Inténtalo de nuevo, hablando cerca del teléfono.");
      expect(text).not.toContain("Todo funciona. Ya puedes hablar con MediVoz.");
    });

    it("says the microphone is blocked when it records pure silence", async () => {
      // Android records -160 dB when the quick-settings microphone toggle is off, even with the permission granted.
      mockRecorderState.metering = -160;
      const screen = await render();

      await runTest(screen);

      expect(visibleText(screen)).toContain(
        "El micrófono no está captando sonido. Desliza desde arriba y revisa que «Acceso al micrófono» esté activado, y cierra otras apps que lo usen."
      );
    });

    it("says when the phone does not report the voice level", async () => {
      mockRecorderState.metering = undefined;
      const screen = await render();

      await runTest(screen);

      expect(visibleText(screen)).toContain("Este teléfono no informa el volumen. La llamada escuchará unos segundos y tendrás el botón «Ya terminé».");
    });
  });

  it("explains the selected performance profile", async () => {
    const screen = await render();
    await openSection(screen, "Movimiento y vibración");

    await press(screen, "Ahorro");

    expect(getSettings().performance).toBe("ahorro");
    expect(visibleText(screen)).toContain("Sin animaciones ni sombras. Ideal para celulares lentos.");
  });

  it("chooses the voice, its pitch, speed and volume, and plays each change", async () => {
    const screen = await render();
    await press(screen, "Voz de MediVoz");
    expect(findButton(screen, "La recomendada").props.accessibilityState).toEqual({ selected: true });

    await press(screen, "Voz 2");
    await press(screen, "Tono: Grave");
    await press(screen, "Velocidad: Lenta");
    await press(screen, "Volumen: Medio");

    expect(getSettings()).toMatchObject({ speechVoice: "es-mx-x-abc-local", speechPitch: "grave", speechRate: "lenta", speechVolume: "medio" });
    expect(speak).toHaveBeenCalledTimes(4);

    await press(screen, "La recomendada");
    expect(getSettings().speechVoice).toBeNull();
  });

  it("explains how to get voices when the phone has none in Spanish", async () => {
    listSpanishVoices.mockResolvedValue([]);
    const screen = await render();
    await press(screen, "Voz de MediVoz");

    expect(visibleText(screen)).toContain("Este celular no tiene voces en español para elegir. Se instalan en los ajustes del celular, en «Salida de texto a voz».");
  });

  it("shows the catalog and updates it from the official source", async () => {
    updateCatalog.mockResolvedValue({ total: 1600, source: "official", updated_at: "2026-11-10T15:00:00Z" });
    const screen = await render();
    await openSection(screen, "Lista de medicinas");

    expect(visibleText(screen).some((text) => typeof text === "string" && text.startsWith("1525 medicinas del INVIMA. Es la lista que viene con MediVoz"))).toBe(true);

    await press(screen, "Actualizar la lista de medicinas");

    expect(updateCatalog).toHaveBeenCalledTimes(1);
    expect(visibleText(screen).some((text) => typeof text === "string" && text.startsWith("1600 medicinas del INVIMA. Lista actualizada"))).toBe(true);
  });

  it("keeps the catalog and explains when the official source fails", async () => {
    updateCatalog.mockRejectedValue(new Error("No fue posible consultar la fuente oficial del INVIMA. Se conserva el catálogo actual."));
    const screen = await render();
    await openSection(screen, "Lista de medicinas");

    await press(screen, "Actualizar la lista de medicinas");

    expect(visibleText(screen)).toContain("No fue posible consultar la fuente oficial del INVIMA. Se conserva el catálogo actual.");
    expect(visibleText(screen).some((text) => typeof text === "string" && text.startsWith("1525 medicinas del INVIMA."))).toBe(true);
  });

  it("reports the connection with the server and lets the user retry", async () => {
    getHealthStatus.mockRejectedValue(new Error("No hay conexión con MediVoz."));
    const screen = await render();
    await openSection(screen, "Conexión");

    expect(visibleText(screen)).toContain("MediVoz no tiene conexión");
    expect(visibleText(screen)).toContain("No hay conexión con MediVoz.");

    getHealthStatus.mockResolvedValue({ status: "ok", service: "medivoz-api" });
    await press(screen, "Probar la conexión");

    expect(visibleText(screen)).toContain("MediVoz está conectado");
  });

  it("restores the default settings after confirming", async () => {
    updateSetting("textSize", "grande");
    updateSetting("theme", "contraste");
    const screen = await render();
    await openSection(screen, "Acerca de");

    await press(screen, "Restablecer ajustes");

    expect(getSettings().textSize).toBe("grande");

    await press(screen, "Confirmar: Restablecer ajustes");

    expect(getSettings().textSize).toBe("normal");
    expect(getSettings().theme).toBe("verde");
  });

  it("tries the alarm without a real dose", async () => {
    const calls = [];
    const stop = onAlarmCall((alarm) => calls.push(alarm));
    const screen = await render();

    await press(screen, "Probar la alarma");
    stop();

    expect(calls).toEqual([expect.objectContaining({ title: "Hora de tu medicina" })]);
    expect(calls[0].reminderId).toBeUndefined();
  });

  it("schedules a real alarm to hear it with the phone locked", async () => {
    const screen = await render();

    await press(screen, "Probar con el celular bloqueado");
    expect(visibleText(screen)).toContain("Bloquea el celular ya. La alarma suena en 15 segundos.");

    scheduleTestAlert.mockResolvedValueOnce(false);
    await press(screen, "Probar con el celular bloqueado");
    expect(visibleText(screen)).toContain("MediVoz no tiene permiso para avisarte. Activa las notificaciones en los ajustes del celular.");
  });

  it("goes back to the previous screen", async () => {
    const onBack = jest.fn();
    const screen = await render(onBack);

    await press(screen, "Más opciones");
    await press(screen, "Volver");
    expect(onBack).not.toHaveBeenCalled();
    await press(screen, "Volver");

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
