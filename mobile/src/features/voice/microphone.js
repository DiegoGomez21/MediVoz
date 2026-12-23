import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { setAudioModeAsync } from "expo-audio";

import { getSettings } from "../../settings/settingsStore";

// Solo Android y solo en la app instalada: Expo Go no lo trae y se usa el micrófono del celular.
const bluetoothMicrophone = requireOptionalNativeModule("BluetoothMicrophone");

const IOS_PHONE_MICROPHONE = "Built-In Microphone";
// Así llaman expo-audio en Android y iOS al micrófono del celular.
const PHONE_MICROPHONE_TYPE = "MicrophoneBuiltIn";

// iOS conecta los audífonos solo; aquí se le dice cuál de los dos micrófonos usar.
function chooseOnIos(recorder, wantsBluetooth) {
  const input = recorder.getAvailableInputs().find(({ uid }) => (uid !== IOS_PHONE_MICROPHONE) === wantsBluetooth);
  if (input) {
    recorder.setInput(input.uid);
  }
  return Boolean(input);
}

// Si el micrófono elegido falla, la persona igual puede hablar por el del celular.
async function tryChoice(choose) {
  try {
    return await choose();
  } catch (error) {
    console.warn("MediVoz: could not use the chosen microphone", error);
    return false;
  }
}

/** Deja de grabar por Bluetooth: la respuesta vuelve a sonar normal y no por el auricular. */
export async function closeMicrophone() {
  bluetoothMicrophone?.stop();
  await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
}

/**
 * Empieza a grabar por el micrófono elegido en Ajustes. `usesChosen` es false si no está conectado y se usa el del celular.
 * `isCurrent`: conectar un audífono tarda; si la persona ya colgó, no graba y devuelve null.
 */
export async function openMicrophone(recorder, isCurrent = () => true) {
  const wantsBluetooth = getSettings().microphone === "bluetooth";
  let usesChosen = true;
  try {
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    if (Platform.OS === "android" && wantsBluetooth) {
      usesChosen = await tryChoice(async () => Boolean(await bluetoothMicrophone?.start()));
    }
    if (!isCurrent()) {
      return null;
    }
    await recorder.prepareToRecordAsync();
    if (Platform.OS === "ios") {
      // Después de preparar: iOS solo acepta el cambio con el audio ya activo.
      usesChosen = (await tryChoice(() => chooseOnIos(recorder, wantsBluetooth))) || !wantsBluetooth;
    }
    recorder.record();
    return { usesChosen };
  } catch (error) {
    await closeMicrophone().catch(() => {});
    throw error;
  }
}

/** Nombre del audífono por el que se está grabando, o null si es el micrófono del celular. */
export async function headsetInUse(recorder) {
  const input = await recorder.getCurrentInput();
  return input.type === PHONE_MICROPHONE_TYPE ? null : input.name;
}
