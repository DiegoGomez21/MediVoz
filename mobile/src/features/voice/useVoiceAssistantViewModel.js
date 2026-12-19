import { useCallback, useEffect, useRef, useState } from "react";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";

import { updateSetting, useSettings } from "../../settings/settingsStore";
import { runVoiceCommand, speak, stopSpeaking, transcribeRecording } from "./voiceService";

export const SUGGESTED_COMMANDS = [
  "¿Qué medicamento sigue?",
  "¿Qué recordatorios tengo hoy?",
  "¿Cómo está mi inventario?",
  "Ayuda"
];

// Voz, no música: mono a 16 kHz pesa ~8 veces menos y sube más rápido, y el modelo entiende igual.
// El nivel del micrófono (metering) mueve el icono que muestra que MediVoz te escucha.
export const SPEECH_RECORDING = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000, isMeteringEnabled: true };

// Un audio más largo no cabe en lo que acepta el servidor (unos 60 s).
const MAX_LISTENING_MS = 30000;
const LEVEL_POLL_MS = 120;
// El micrófono reporta decibeles de -160 (silencio) a 0; la voz cercana ronda -30 a -10.
const QUIET_DB = -50;

export function audioLevelOf(metering) {
  if (typeof metering !== "number") {
    return 0;
  }
  return Math.min(1, Math.max(0, (metering - QUIET_DB) / -QUIET_DB));
}

function messageOf(error, fallback) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function useVoiceAssistantViewModel() {
  const recorder = useAudioRecorder(SPEECH_RECORDING);
  const recorderState = useAudioRecorderState(recorder, LEVEL_POLL_MS);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [commandText, setCommandText] = useState("");
  const [messages, setMessages] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  // La preferencia de voz vive en Ajustes, así se conserva entre sesiones.
  const isSpeechEnabled = useSettings().speechEnabled;
  const [errorMessage, setErrorMessage] = useState(null);
  const [pending, setPending] = useState(null);
  const nextMessageId = useRef(1);

  const addMessage = useCallback((message) => {
    const id = nextMessageId.current;
    nextMessageId.current += 1;
    setMessages((currentMessages) => [...currentMessages, { id, ...message }]);
    return id;
  }, []);

  const updateMessage = useCallback((id, changes) => {
    setMessages((currentMessages) => currentMessages.map((message) => (message.id === id ? { ...message, ...changes } : message)));
  }, []);

  const removeMessage = useCallback((id) => {
    setMessages((currentMessages) => currentMessages.filter((message) => message.id !== id));
  }, []);

  // `voiceMessageId` es la burbuja "Transcribiendo..." que ya muestra lo que dijo la persona.
  const sendCommand = useCallback(async (text, voiceMessageId) => {
    const cleanedText = text.trim();
    if (!cleanedText) {
      setErrorMessage("Escribe o dicta una instrucción.");
      return null;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    setCommandText("");
    if (voiceMessageId) {
      updateMessage(voiceMessageId, { text: cleanedText, isTranscribing: false, viaVoice: true });
    } else {
      addMessage({ role: "user", text: cleanedText });
    }

    try {
      const result = await (pending ? runVoiceCommand(cleanedText, pending) : runVoiceCommand(cleanedText));
      setPending(result.pending ?? null);
      addMessage({ role: "assistant", text: result.response_text, intent: result.intent, success: result.success, isQuestion: Boolean(result.pending) });
      if (isSpeechEnabled) {
        speak(result.response_text);
      }
      return result;
    } catch (error) {
      console.warn("MediVoz: voice command failed", error);
      setErrorMessage(messageOf(error, "No fue posible procesar la instrucción."));
      return null;
    } finally {
      setIsProcessing(false);
    }
  }, [addMessage, isSpeechEnabled, pending, updateMessage]);

  const startListening = useCallback(async () => {
    stopSpeaking();
    setErrorMessage(null);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setErrorMessage("MediVoz necesita permiso para usar el micrófono. Actívalo en los ajustes del teléfono.");
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setIsListening(true);
    } catch (error) {
      console.warn("MediVoz: could not start recording", error);
      setErrorMessage(messageOf(error, "No fue posible abrir el micrófono. Inténtalo de nuevo."));
    }
  }, [recorder]);

  const finishRecording = useCallback(async () => {
    setIsListening(false);
    await recorder.stop();
    // Sin esto, la respuesta hablada saldría por el auricular y muy baja.
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  }, [recorder]);

  const stopListening = useCallback(async () => {
    const voiceMessageId = addMessage({ role: "user", text: "Transcribiendo tu voz...", isTranscribing: true });
    setIsTranscribing(true);
    let heard;
    try {
      await finishRecording();
      heard = await transcribeRecording(recorder.uri);
    } catch (error) {
      console.warn("MediVoz: transcription failed", error);
      removeMessage(voiceMessageId);
      setErrorMessage(messageOf(error, "No fue posible escucharte. Inténtalo de nuevo."));
      return null;
    } finally {
      setIsTranscribing(false);
    }
    return sendCommand(heard, voiceMessageId);
  }, [addMessage, finishRecording, recorder, removeMessage, sendCommand]);

  const cancelListening = useCallback(async () => {
    try {
      await finishRecording();
    } catch (error) {
      console.warn("MediVoz: could not stop recording", error);
    }
  }, [finishRecording]);

  useEffect(() => {
    if (!isListening) {
      return undefined;
    }
    const timer = setTimeout(stopListening, MAX_LISTENING_MS);
    return () => clearTimeout(timer);
  }, [isListening, stopListening]);

  const cancelPending = useCallback(() => {
    stopSpeaking();
    setPending(null);
  }, []);

  const toggleSpeech = useCallback(() => {
    if (isSpeechEnabled) {
      stopSpeaking();
    }
    updateSetting("speechEnabled", !isSpeechEnabled);
  }, [isSpeechEnabled]);

  const repeatLastResponse = useCallback(() => {
    const lastResponse = [...messages].reverse().find((message) => message.role === "assistant");
    if (lastResponse) {
      speak(lastResponse.text);
    }
  }, [messages]);

  useEffect(() => stopSpeaking, []);

  return {
    commandText,
    setCommandText,
    messages,
    isProcessing,
    isListening,
    isTranscribing,
    audioLevel: isListening ? audioLevelOf(recorderState?.metering) : 0,
    listeningSeconds: isListening ? Math.floor((recorderState?.durationMillis ?? 0) / 1000) : 0,
    startListening,
    stopListening,
    cancelListening,
    isSpeechEnabled,
    errorMessage,
    pendingQuestion: pending ? [...messages].reverse().find((message) => message.isQuestion)?.text ?? null : null,
    cancelPending,
    suggestedCommands: SUGGESTED_COMMANDS,
    sendCommand,
    toggleSpeech,
    repeatLastResponse
  };
}
