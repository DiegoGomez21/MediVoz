import { useCallback, useEffect, useRef, useState } from "react";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";

import { updateSetting, useSettings } from "../../settings/settingsStore";
import { runVoiceCommand, speak, stopSpeaking, transcribeRecording } from "./voiceService";

export const SUGGESTED_COMMANDS = [
  "¿Qué medicamento sigue?",
  "¿Qué recordatorios tengo hoy?",
  "¿Cómo está mi inventario?",
  "Ayuda"
];

// Un audio más largo no cabe en lo que acepta el servidor (unos 60 s).
const MAX_LISTENING_MS = 30000;

export function useVoiceAssistantViewModel() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isListening, setIsListening] = useState(false);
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
  }, []);

  const sendCommand = useCallback(async (text) => {
    const cleanedText = text.trim();
    if (!cleanedText) {
      setErrorMessage("Escribe o dicta una instrucción.");
      return null;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    setCommandText("");
    addMessage({ role: "user", text: cleanedText });

    try {
      const result = await (pending ? runVoiceCommand(cleanedText, pending) : runVoiceCommand(cleanedText));
      setPending(result.pending ?? null);
      addMessage({ role: "assistant", text: result.response_text, intent: result.intent, success: result.success, isQuestion: Boolean(result.pending) });
      if (isSpeechEnabled) {
        speak(result.response_text);
      }
      return result;
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "No fue posible procesar la instrucción.");
      return null;
    } finally {
      setIsProcessing(false);
    }
  }, [addMessage, isSpeechEnabled, pending]);

  const startListening = useCallback(async () => {
    stopSpeaking();
    setErrorMessage(null);
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      setErrorMessage("MediVoz necesita permiso para usar el micrófono. Actívalo en los ajustes del teléfono.");
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setIsListening(true);
  }, [recorder]);

  const stopListening = useCallback(async () => {
    setIsListening(false);
    setIsProcessing(true);
    try {
      await recorder.stop();
      // Sin esto, la respuesta hablada saldría por el auricular y muy baja.
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const heard = await transcribeRecording(recorder.uri);
      return await sendCommand(heard);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "No fue posible escucharte. Inténtalo de nuevo.");
      return null;
    } finally {
      setIsProcessing(false);
    }
  }, [recorder, sendCommand]);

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
    startListening,
    stopListening,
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
