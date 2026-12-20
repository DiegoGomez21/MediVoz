import { useCallback, useEffect, useRef, useState } from "react";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";

import { getSettings, updateSetting, useSettings } from "../../settings/settingsStore";
import { createSpeechDetector, NO_SPEECH_MS } from "./speechDetector";
import { playAlarm, runVoiceChat, runVoiceCommand, speak, stopSpeaking, transcribeRecording } from "./voiceService";

export const SUGGESTED_COMMANDS = [
  "¿Qué medicamento sigue?",
  "¿Qué recordatorios tengo hoy?",
  "¿Cómo está mi inventario?",
  "Ayuda"
];

// Voz, no música: mono a 16 kHz pesa ~8 veces menos y sube más rápido, y el modelo entiende igual.
// El nivel del micrófono (metering) mueve el icono que muestra que MediVoz te escucha.
export const SPEECH_RECORDING = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000, isMeteringEnabled: true };

const LEVEL_POLL_MS = 120;
// El micrófono reporta decibeles de -160 (silencio) a 0; la voz cercana ronda -30 a -10.
const QUIET_DB = -50;
// El servidor acepta hasta 12 mensajes de 500 caracteres por turno.
const HISTORY_MESSAGES = 12;
const HISTORY_TEXT_MAX = 500;
const NO_SPEECH_TEXT = "Cuando quieras hablar, toca el micrófono.";
// Respaldo por si la voz del teléfono nunca avisa que terminó: la llamada no se queda colgada.
const SPEECH_WATCHDOG_MS = 15000;
const SPEECH_WATCHDOG_PER_CHAR_MS = 100;

export function audioLevelOf(metering) {
  if (typeof metering !== "number") {
    return 0;
  }
  return Math.min(1, Math.max(0, (metering - QUIET_DB) / -QUIET_DB));
}

function messageOf(error, fallback) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function historyOf(messages) {
  return messages
    .filter((message) => !message.isTranscribing && message.text)
    .slice(-HISTORY_MESSAGES)
    .map((message) => ({ role: message.role, text: message.text.slice(0, HISTORY_TEXT_MAX) }));
}

export function useVoiceAssistantViewModel() {
  const recorder = useAudioRecorder(SPEECH_RECORDING);
  const recorderState = useAudioRecorderState(recorder, LEVEL_POLL_MS);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [inCall, setInCall] = useState(false);
  const [commandText, setCommandText] = useState("");
  const [messages, setMessages] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  // La preferencia de voz vive en Ajustes, así se conserva entre sesiones.
  const { speechEnabled: isSpeechEnabled, aiEnabled } = useSettings();
  const [errorMessage, setErrorMessage] = useState(null);
  const [pending, setPending] = useState(null);
  const nextMessageId = useRef(1);
  // Los pasos asíncronos de una llamada solo siguen si `callId` no cambió: terminar la llamada los invalida.
  const messagesRef = useRef([]);
  const callId = useRef(0);
  const callActive = useRef(false);
  const listeningRef = useRef(false);
  const detector = useRef(null);
  const startedAt = useRef(0);
  const watchdog = useRef(null);
  // Tras una alarma, la primera escucha espera más a que la persona llegue al teléfono.
  const noSpeechMs = useRef(NO_SPEECH_MS);
  const recorderStateRef = useRef(recorderState);
  recorderStateRef.current = recorderState;

  const changeMessages = useCallback((change) => {
    messagesRef.current = change(messagesRef.current);
    setMessages(messagesRef.current);
  }, []);

  const addMessage = useCallback((message) => {
    const id = nextMessageId.current;
    nextMessageId.current += 1;
    changeMessages((currentMessages) => [...currentMessages, { id, ...message }]);
    return id;
  }, [changeMessages]);

  const updateMessage = useCallback((id, changes) => {
    changeMessages((currentMessages) => currentMessages.map((message) => (message.id === id ? { ...message, ...changes } : message)));
  }, [changeMessages]);

  const removeMessage = useCallback((id) => {
    changeMessages((currentMessages) => currentMessages.filter((message) => message.id !== id));
  }, [changeMessages]);

  const finishRecording = useCallback(async () => {
    setIsListening(false);
    await recorder.stop();
    // Sin esto, la respuesta hablada saldría por el auricular y muy baja.
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  }, [recorder]);

  // Termina la llamada ya: grabación, voz y temporizadores.
  const endConversation = useCallback(() => {
    callId.current += 1;
    callActive.current = false;
    clearTimeout(watchdog.current);
    stopSpeaking();
    const wasListening = listeningRef.current;
    listeningRef.current = false;
    setInCall(false);
    setIsSpeaking(false);
    setIsListening(false);
    if (wasListening) {
      finishRecording().catch((error) => console.warn("MediVoz: could not stop recording", error));
    }
  }, [finishRecording]);

  // Abre el micrófono; nunca se llama mientras la app habla.
  const listen = useCallback(async (id) => {
    stopSpeaking();
    setIsSpeaking(false);
    setErrorMessage(null);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setErrorMessage("MediVoz necesita permiso para usar el micrófono. Actívalo en los ajustes del teléfono.");
        endConversation();
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (error) {
      console.warn("MediVoz: could not start recording", error);
      if (id === callId.current) {
        setErrorMessage(messageOf(error, "No fue posible abrir el micrófono. Inténtalo de nuevo."));
        endConversation();
      }
      return;
    }
    if (id !== callId.current) {
      await recorder.stop();
      return;
    }
    detector.current = createSpeechDetector({ noSpeechMs: noSpeechMs.current });
    noSpeechMs.current = NO_SPEECH_MS;
    startedAt.current = Date.now();
    listeningRef.current = true;
    setIsListening(true);
  }, [endConversation, recorder]);

  // Dice la respuesta y, al terminar de hablar, vuelve a escuchar salvo que la llamada acabe.
  const continueCall = useCallback((text, isLast, id) => {
    const next = () => (isLast ? endConversation() : listen(id));
    if (!isSpeechEnabled) {
      next();
      return;
    }
    setIsSpeaking(true);
    let done = false;
    const finish = () => {
      if (done || id !== callId.current) {
        return;
      }
      done = true;
      clearTimeout(watchdog.current);
      next();
    };
    watchdog.current = setTimeout(finish, SPEECH_WATCHDOG_MS + text.length * SPEECH_WATCHDOG_PER_CHAR_MS);
    speak(text, { onDone: finish });
  }, [endConversation, isSpeechEnabled, listen]);

  // `voiceMessageId` es la burbuja "Entendiendo lo que dijiste..." que ya muestra lo que dijo la persona.
  const sendCommand = useCallback(async (text, voiceMessageId) => {
    const cleanedText = text.trim();
    if (!cleanedText) {
      setErrorMessage("Escribe o dicta una instrucción.");
      if (callActive.current) {
        endConversation();
      }
      return null;
    }

    const id = callId.current;
    const inThisCall = callActive.current;
    setIsProcessing(true);
    setErrorMessage(null);
    setCommandText("");
    if (voiceMessageId) {
      updateMessage(voiceMessageId, { text: cleanedText, isTranscribing: false, viaVoice: true });
    } else {
      addMessage({ role: "user", text: cleanedText });
    }

    try {
      const result = await (aiEnabled
        ? runVoiceChat(historyOf(messagesRef.current))
        : pending ? runVoiceCommand(cleanedText, pending) : runVoiceCommand(cleanedText));
      if (inThisCall && id !== callId.current) {
        return null;
      }
      setPending(aiEnabled ? null : result.pending ?? null);
      addMessage({ role: "assistant", text: result.response_text, intent: result.intent, success: result.success, isQuestion: !aiEnabled && Boolean(result.pending) });
      if (inThisCall) {
        continueCall(result.response_text, Boolean(result.end_conversation), id);
      } else if (isSpeechEnabled) {
        speak(result.response_text);
      }
      return result;
    } catch (error) {
      console.warn("MediVoz: voice command failed", error);
      if (!inThisCall || id === callId.current) {
        setErrorMessage(messageOf(error, "No fue posible procesar la instrucción."));
        if (inThisCall) {
          endConversation();
        }
      }
      return null;
    } finally {
      setIsProcessing(false);
    }
  }, [addMessage, aiEnabled, continueCall, endConversation, isSpeechEnabled, pending, updateMessage]);

  // Con `alarm` (una toma pendiente) suena la alarma, hay un silencio, MediVoz dice la toma y abre el micrófono.
  const startConversation = useCallback(async (alarm) => {
    if (callActive.current) {
      return;
    }
    callActive.current = true;
    callId.current += 1;
    const id = callId.current;
    setInCall(true);
    if (!alarm?.text) {
      await listen(id);
      return;
    }
    noSpeechMs.current = getSettings().alarmWaitSeconds * 1000;
    addMessage({ role: "assistant", text: alarm.text, success: true });
    setIsSpeaking(true);
    await playAlarm();
    if (id === callId.current) {
      continueCall(alarm.text, false, id);
    }
  }, [addMessage, continueCall, listen]);

  // Cierra la grabación, la transcribe y la manda; también es el botón "Enviar ya".
  const stopListening = useCallback(async () => {
    if (!listeningRef.current) {
      return null;
    }
    listeningRef.current = false;
    const id = callId.current;
    const voiceMessageId = addMessage({ role: "user", text: "Entendiendo lo que dijiste...", isTranscribing: true });
    setIsTranscribing(true);
    let heard;
    try {
      await finishRecording();
      heard = await transcribeRecording(recorder.uri);
    } catch (error) {
      console.warn("MediVoz: transcription failed", error);
      removeMessage(voiceMessageId);
      if (id === callId.current) {
        setErrorMessage(messageOf(error, "No fue posible escucharte. Inténtalo de nuevo."));
        endConversation();
      }
      return null;
    } finally {
      setIsTranscribing(false);
    }
    if (id !== callId.current) {
      removeMessage(voiceMessageId);
      return null;
    }
    return sendCommand(heard, voiceMessageId);
  }, [addMessage, endConversation, finishRecording, recorder, removeMessage, sendCommand]);

  // Cada ~120 ms el detector mira el nivel del micrófono y decide si la persona ya terminó.
  useEffect(() => {
    if (!isListening) {
      return undefined;
    }
    const timer = globalThis.setInterval(() => {
      const state = detector.current.update(recorderStateRef.current?.metering, Date.now() - startedAt.current);
      if (state === "ended" || state === "max_reached") {
        stopListening();
      } else if (state === "no_speech") {
        addMessage({ role: "assistant", text: NO_SPEECH_TEXT, success: true });
        endConversation();
      }
    }, LEVEL_POLL_MS);
    return () => globalThis.clearInterval(timer);
  }, [addMessage, endConversation, isListening, stopListening]);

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

  const endConversationRef = useRef(endConversation);
  endConversationRef.current = endConversation;
  useEffect(() => () => endConversationRef.current(), []);

  const callState = isListening ? "listening" : isTranscribing ? "transcribing" : isProcessing ? "thinking" : isSpeaking ? "speaking" : "listening";

  return {
    commandText,
    setCommandText,
    messages,
    isProcessing,
    isListening,
    isTranscribing,
    audioLevel: isListening ? audioLevelOf(recorderState?.metering) : 0,
    listeningSeconds: isListening ? Math.floor((recorderState?.durationMillis ?? 0) / 1000) : 0,
    inCall,
    callState,
    startConversation,
    endConversation,
    sendNow: stopListening,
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
