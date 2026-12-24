import { useCallback, useEffect, useRef, useState } from "react";
import { RecordingPresets, requestRecordingPermissionsAsync, useAudioRecorder } from "expo-audio";
import { useSharedValue } from "react-native-reanimated";

import { ApiError } from "../../api/client";
import { getSettings, listenPauseOf, updateSetting, useSettings } from "../../settings/settingsStore";
import { doseIdsOf } from "../notifications/alarmCall";
import { snoozeAlarm } from "../notifications/doseNotifications";
import { closeMicrophone, openMicrophone } from "./microphone";
import { createSpeechDetector, NO_SPEECH_MS } from "./speechDetector";
import { discardRecording, playAlarm, runVoiceChat, runVoiceCommand, speak, stopSpeaking, transcribeRecording } from "./voiceService";

export const SUGGESTED_COMMANDS = [
  "¿Qué me toca ahora?",
  "¿Qué tomas tengo hoy?",
  "¿Cuántas pastillas me quedan?",
  "Ayuda"
];

// Voz, no música: mono a 16 kHz pesa ~8 veces menos y sube más rápido, y el modelo entiende igual.
// El nivel del micrófono (metering) mueve el icono que muestra que MediVoz te escucha.
export const SPEECH_RECORDING = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000, isMeteringEnabled: true };

export const LEVEL_POLL_MS = 120;
// El micrófono reporta decibeles de -160 (silencio) a 0; la voz cercana ronda -30 a -10.
const QUIET_DB = -50;
// El servidor acepta hasta 24 mensajes de 500 caracteres por turno.
const HISTORY_MESSAGES = 24;
const HISTORY_TEXT_MAX = 500;
const NO_SPEECH_TEXT = "Cuando quieras seguir, toca «Hablar».";
const FIRST_NUDGE_TEXT = "Te escucho. Puedes decirme, por ejemplo: «¿qué me toca ahora?».";
const REPEAT_TEXT = "No te entendí bien. ¿Me lo repites?";
const NO_HEADSET_TEXT = "No encontré tu micrófono Bluetooth. Te escucho por el celular.";
const NO_CONSENT_TEXT = "Para hablar, activa «Hablar con MediVoz» en Ajustes, «Voz de MediVoz». También puedes escribir.";
const CANNOT_ALERT_TEXT = "No puedo volver a avisarte: los avisos de MediVoz están apagados en los ajustes del celular.";
// Un silencio largo en una llamada parece que se cayó: pasado este tiempo, MediVoz avisa que sigue ahí.
const WAIT_TEXT = "Dame un momento.";
const WAIT_TEXT_MS = 4000;
// Veces seguidas que pide repetir antes de terminar la llamada con la explicación.
const MAX_REPEATS = 2;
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
    // `isLocal`: frases que dice el teléfono solo; el asistente no necesita leerlas.
    .filter((message) => !message.isTranscribing && !message.isLocal && message.text)
    .slice(-HISTORY_MESSAGES)
    // Una alarma de muchas medicinas es larga: del asistente se conserva el final, donde está la pregunta.
    // `actions`: con eso el servidor sabe qué ya quedó hecho y qué petición sigue abierta.
    .map((message) => ({ role: message.role, text: message.role === "assistant" ? message.text.slice(-HISTORY_TEXT_MAX) : message.text.slice(0, HISTORY_TEXT_MAX), ...(message.actions?.length ? { actions: message.actions } : {}) }));
}

// Sin conexión no sirve pedir que repita; un audio que no se entendió, sí.
function canRepeat(error) {
  return !(error instanceof ApiError) || error.status === 503;
}

export function useVoiceAssistantViewModel() {
  const recorder = useAudioRecorder(SPEECH_RECORDING);
  // El volumen cambia 8 veces por segundo: va directo a las barras, sin volver a dibujar la pantalla.
  const audioLevel = useSharedValue(0);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [inCall, setInCall] = useState(false);
  const [commandText, setCommandText] = useState("");
  const [messages, setMessages] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  // La preferencia de voz vive en Ajustes, así se conserva entre sesiones.
  const { speechEnabled: isSpeechEnabled, aiEnabled, microphone } = useSettings();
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
  // Alarma que se está contestando: { reminderId, title, body, text }.
  const alarmRef = useRef(null);
  const waitTimer = useRef(null);
  const finishSpeech = useRef(null);
  const hasSpoken = useRef(false);
  const wasNudged = useRef(false);
  const repeats = useRef(0);
  const toldNoHeadset = useRef(false);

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
    try {
      await recorder.stop();
    } finally {
      await closeMicrophone();
    }
  }, [recorder]);

  // Termina la llamada ya: grabación, voz y temporizadores.
  const endConversation = useCallback(() => {
    callId.current += 1;
    callActive.current = false;
    clearTimeout(watchdog.current);
    clearTimeout(waitTimer.current);
    stopSpeaking();
    const wasListening = listeningRef.current;
    listeningRef.current = false;
    setInCall(false);
    setIsSpeaking(false);
    setIsListening(false);
    if (wasListening) {
      finishRecording()
        .catch((error) => console.warn("MediVoz: could not stop recording", error))
        .finally(() => discardRecording(recorder.uri));
    }
  }, [finishRecording, recorder]);

  // Termina la llamada por un problema y lo dice en voz alta: quien no mira la pantalla también se entera.
  const failCall = useCallback((message) => {
    setErrorMessage(message);
    endConversation();
    if (isSpeechEnabled) {
      speak(message);
    }
  }, [endConversation, isSpeechEnabled]);

  // Abre el micrófono; nunca se llama mientras la app habla.
  const listen = useCallback(async (id) => {
    stopSpeaking();
    setIsSpeaking(false);
    setErrorMessage(null);
    if (!getSettings().aiEnabled) {
      // Sin permiso no se envía la voz a nadie: tras una alarma quedan los botones; si pidió hablar, se le explica.
      if (alarmRef.current?.text) {
        endConversation();
      } else {
        failCall(NO_CONSENT_TEXT);
      }
      return;
    }
    let opened;
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        failCall("MediVoz necesita permiso para usar el micrófono. Actívalo en los ajustes del teléfono.");
        return;
      }
      opened = await openMicrophone(recorder, () => id === callId.current);
    } catch (error) {
      console.warn("MediVoz: could not start recording", error);
      if (id === callId.current) {
        failCall(messageOf(error, "No fue posible abrir el micrófono. Inténtalo de nuevo."));
      }
      return;
    }
    if (id !== callId.current) {
      if (opened) {
        await recorder.stop();
        discardRecording(recorder.uri);
      }
      if (!callActive.current) {
        await closeMicrophone();
      }
      return;
    }
    if (!opened.usesChosen && !toldNoHeadset.current) {
      toldNoHeadset.current = true;
      // En la conversación: un aviso flotante taparía el botón para colgar.
      addMessage({ role: "assistant", text: NO_HEADSET_TEXT, success: true, isLocal: true });
    }
    detector.current = createSpeechDetector({ noSpeechMs: noSpeechMs.current, silenceMs: listenPauseOf(getSettings()) });
    noSpeechMs.current = NO_SPEECH_MS;
    startedAt.current = Date.now();
    listeningRef.current = true;
    setIsListening(true);
  }, [addMessage, endConversation, failCall, recorder]);

  // Dice la respuesta y, al terminar de hablar, vuelve a escuchar salvo que la llamada acabe.
  const continueCall = useCallback((text, isLast, id) => {
    clearTimeout(waitTimer.current);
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
    finishSpeech.current = finish;
    watchdog.current = setTimeout(finish, SPEECH_WATCHDOG_MS + text.length * SPEECH_WATCHDOG_PER_CHAR_MS);
    speak(text, { onDone: finish, afterCurrent: true });
  }, [endConversation, isSpeechEnabled, listen]);

  // Botón "Interrumpir": corta la voz y pasa a escuchar.
  const interrupt = useCallback(() => {
    stopSpeaking();
    finishSpeech.current?.();
  }, []);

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
        ? alarmRef.current ? runVoiceChat(historyOf(messagesRef.current), doseIdsOf(alarmRef.current)) : runVoiceChat(historyOf(messagesRef.current))
        : pending ? runVoiceCommand(cleanedText, pending) : runVoiceCommand(cleanedText));
      if (inThisCall && id !== callId.current) {
        return null;
      }
      setPending(aiEnabled ? null : result.pending ?? null);
      const actions = result.actions ?? [];
      // El servidor entiende «recuérdame luego», pero la alarma vive en el teléfono.
      const snoozes = actions.includes("posponer_alarma") && alarmRef.current;
      if (snoozes && !(await snoozeAlarm(alarmRef.current))) {
        failCall(CANNOT_ALERT_TEXT);
        return null;
      }
      addMessage({ role: "assistant", actions, text: result.response_text, intent: result.intent, success: result.success, isQuestion: !aiEnabled && Boolean(result.pending) });
      if (inThisCall) {
        continueCall(result.response_text, Boolean(result.end_conversation || snoozes), id);
      } else if (isSpeechEnabled) {
        speak(result.response_text);
      }
      return result;
    } catch (error) {
      console.warn("MediVoz: voice command failed", error);
      if (!inThisCall || id === callId.current) {
        const message = messageOf(error, "No fue posible procesar la instrucción.");
        if (inThisCall) {
          failCall(message);
        } else {
          setErrorMessage(message);
        }
      }
      return null;
    } finally {
      setIsProcessing(false);
    }
  }, [addMessage, aiEnabled, continueCall, endConversation, failCall, isSpeechEnabled, pending, updateMessage]);

  // Con `alarm.text` (una toma pendiente) suena la alarma, hay un silencio, MediVoz dice la toma y abre el micrófono.
  // Sin texto, la persona ya oyó la alarma y tocó "Responder hablando".
  const startConversation = useCallback(async (alarm) => {
    if (callActive.current) {
      return;
    }
    callActive.current = true;
    callId.current += 1;
    const id = callId.current;
    alarmRef.current = alarm?.reminderId ? alarm : null;
    hasSpoken.current = false;
    wasNudged.current = false;
    repeats.current = 0;
    toldNoHeadset.current = false;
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
    hasSpoken.current = true;
    wasNudged.current = false;
    const id = callId.current;
    if (isSpeechEnabled) {
      waitTimer.current = setTimeout(() => speak(WAIT_TEXT), WAIT_TEXT_MS);
    }
    const voiceMessageId = addMessage({ role: "user", text: "Entendiendo lo que dijiste...", isTranscribing: true });
    setIsTranscribing(true);
    let heard;
    try {
      await finishRecording();
      const question = historyOf(messagesRef.current).findLast((message) => message.role === "assistant")?.text;
      heard = await transcribeRecording(recorder.uri, question);
    } catch (error) {
      console.warn("MediVoz: transcription failed", error);
      removeMessage(voiceMessageId);
      if (id === callId.current) {
        if (canRepeat(error) && repeats.current < MAX_REPEATS) {
          repeats.current += 1;
          addMessage({ role: "assistant", text: REPEAT_TEXT, success: true, isLocal: true });
          continueCall(REPEAT_TEXT, false, id);
        } else {
          failCall(messageOf(error, "No fue posible escucharte. Inténtalo de nuevo."));
        }
      }
      return null;
    } finally {
      setIsTranscribing(false);
    }
    repeats.current = 0;
    if (id !== callId.current) {
      removeMessage(voiceMessageId);
      return null;
    }
    return sendCommand(heard, voiceMessageId);
  }, [addMessage, continueCall, failCall, finishRecording, isSpeechEnabled, recorder, removeMessage, sendCommand]);

  // Nadie habló. Si MediVoz espera una respuesta, insiste una vez; si no, la llamada termina sin molestar.
  const handleSilence = useCallback(async () => {
    if (!listeningRef.current) {
      return;
    }
    const id = callId.current;
    const last = [...messagesRef.current].reverse().find((message) => message.role === "assistant" && !message.isLocal);
    const question = last?.text.match(/¿[^¿?]*\?\s*$/)?.[0];
    if (wasNudged.current || (hasSpoken.current && !question)) {
      addMessage({ role: "assistant", text: NO_SPEECH_TEXT, success: true, isLocal: true });
      endConversation();
      return;
    }
    wasNudged.current = true;
    listeningRef.current = false;
    await finishRecording();
    discardRecording(recorder.uri);
    const alarm = hasSpoken.current ? null : alarmRef.current;
    if (alarm?.text && id === callId.current) {
      setIsSpeaking(true);
      await playAlarm();
    }
    if (id === callId.current) {
      continueCall(alarm?.text ?? (hasSpoken.current ? `Sigo aquí. ${question}` : FIRST_NUDGE_TEXT), false, id);
    }
  }, [addMessage, continueCall, endConversation, finishRecording, recorder]);

  // Cada ~120 ms el detector mira el nivel del micrófono y decide si la persona ya terminó.
  useEffect(() => {
    if (!isListening) {
      return undefined;
    }
    const timer = globalThis.setInterval(() => {
      const { metering } = recorder.getStatus();
      audioLevel.value = audioLevelOf(metering);
      const state = detector.current.update(metering, Date.now() - startedAt.current);
      if (state === "ended" || state === "max_reached") {
        stopListening();
      } else if (state === "no_speech") {
        handleSilence().catch((error) => console.warn("MediVoz: could not continue the call", error));
      }
    }, LEVEL_POLL_MS);
    return () => globalThis.clearInterval(timer);
  }, [audioLevel, handleSilence, isListening, recorder, stopListening]);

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

  const callState = isListening ? "listening" : isTranscribing ? "transcribing" : isProcessing ? "thinking" : isSpeaking ? "speaking" : microphone === "bluetooth" ? "connecting" : "listening";

  return {
    commandText,
    setCommandText,
    messages,
    isProcessing,
    isListening,
    isTranscribing,
    audioLevel,
    inCall,
    callState,
    startConversation,
    endConversation,
    sendNow: stopListening,
    interrupt,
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
