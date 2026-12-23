import { useCallback, useEffect, useRef, useState } from "react";
import { requestRecordingPermissionsAsync, useAudioRecorder } from "expo-audio";

import { getSettings } from "../../settings/settingsStore";
import { closeMicrophone, headsetInUse, openMicrophone } from "./microphone";
import { audioLevelOf, LEVEL_POLL_MS, SPEECH_RECORDING } from "./useVoiceAssistantViewModel";
import { discardRecording, stopSpeaking, transcribeRecording } from "./voiceService";

// Prueba de punta a punta: permiso, grabación, volumen y transcripción en el servidor, igual que la llamada.
export const MIC_TEST_MS = 6000;
// Una voz a un brazo del teléfono ronda -30 a -10 dB; por debajo de -45 dB el servidor suele no entender.
const VOICE_DB = -45;
// Un cuarto real nunca baja de -100 dB: más abajo, Android está grabando silencio total
// (micrófono bloqueado en el menú rápido u ocupado por otra app), aunque el permiso esté concedido.
const SILENT_DB = -100;

function levelOf(peak) {
  if (peak === -Infinity) {
    return "unmeasured";
  }
  if (peak <= SILENT_DB) {
    return "silent";
  }
  return peak >= VOICE_DB ? "ok" : "low";
}

export function useMicrophoneTestViewModel() {
  const recorder = useAudioRecorder(SPEECH_RECORDING);
  const [audioLevel, setAudioLevel] = useState(0);
  // idle → opening → listening → transcribing → done
  const [phase, setPhase] = useState("idle");
  const [result, setResult] = useState(null);
  const peak = useRef(-Infinity);
  const timer = useRef(null);
  const listening = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    if (phase !== "listening") {
      return undefined;
    }
    const poll = globalThis.setInterval(() => {
      const { metering } = recorder.getStatus();
      setAudioLevel(audioLevelOf(metering));
      if (typeof metering === "number") {
        peak.current = Math.max(peak.current, metering);
      }
    }, LEVEL_POLL_MS);
    return () => globalThis.clearInterval(poll);
  }, [phase, recorder]);

  const finish = useCallback(async () => {
    if (!listening.current) {
      return;
    }
    listening.current = false;
    clearTimeout(timer.current);
    setPhase("transcribing");
    const level = levelOf(peak.current);
    const wantsBluetooth = getSettings().microphone === "bluetooth";
    // Antes de parar: solo mientras graba se sabe por dónde entra la voz.
    const headset = wantsBluetooth ? await headsetInUse(recorder).catch(() => null) : null;
    const source = wantsBluetooth ? { headset } : null;
    try {
      try {
        await recorder.stop();
      } finally {
        await closeMicrophone();
      }
      const text = await transcribeRecording(recorder.uri);
      setResult({ permission: true, level, source, text, error: null });
    } catch (error) {
      setResult({ permission: true, level, source, text: null, error: error instanceof Error && error.message ? error.message : "No pude entender la grabación. Inténtalo de nuevo." });
    }
    setPhase("done");
  }, [recorder]);

  const start = useCallback(async () => {
    stopSpeaking();
    setResult(null);
    setPhase("opening");
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setResult({ permission: false, level: null, text: null, error: null });
        setPhase("done");
        return;
      }
      const opened = await openMicrophone(recorder, () => mounted.current);
      if (!opened) {
        await closeMicrophone();
        return;
      }
    } catch (error) {
      console.warn("MediVoz: microphone test could not start recording", error);
      setResult({ permission: true, level: null, text: null, error: "No fue posible abrir el micrófono. Cierra otras apps que lo usen e inténtalo de nuevo." });
      setPhase("done");
      return;
    }
    peak.current = -Infinity;
    listening.current = true;
    setPhase("listening");
    timer.current = setTimeout(() => finish(), MIC_TEST_MS);
  }, [finish, recorder]);

  // Salir de Ajustes a mitad de la prueba no deja el micrófono abierto.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
      if (listening.current) {
        listening.current = false;
        recorder.stop().catch(() => {}).finally(() => {
          discardRecording(recorder.uri);
          closeMicrophone().catch(() => {});
        });
      }
    };
  }, [recorder]);

  const ok = Boolean(result && result.permission && result.text && result.level !== "low" && result.level !== "silent" && (!result.source || result.source.headset));
  return { phase, result, ok, audioLevel, start, finish };
}
