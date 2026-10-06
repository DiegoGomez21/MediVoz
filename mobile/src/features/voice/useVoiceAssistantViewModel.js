import { useCallback, useEffect, useRef, useState } from "react";

import { runVoiceCommand, speak, stopSpeaking } from "./voiceService";

export const SUGGESTED_COMMANDS = [
  "¿Qué medicamento sigue?",
  "¿Qué recordatorios tengo hoy?",
  "¿Cómo está mi inventario?",
  "Ayuda"
];

export function useVoiceAssistantViewModel() {
  const [commandText, setCommandText] = useState("");
  const [messages, setMessages] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeechEnabled, setIsSpeechEnabled] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);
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
      const result = await runVoiceCommand(cleanedText);
      addMessage({ role: "assistant", text: result.response_text, intent: result.intent, success: result.success });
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
  }, [addMessage, isSpeechEnabled]);

  const toggleSpeech = useCallback(() => {
    setIsSpeechEnabled((enabled) => {
      if (enabled) {
        stopSpeaking();
      }
      return !enabled;
    });
  }, []);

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
    isSpeechEnabled,
    errorMessage,
    suggestedCommands: SUGGESTED_COMMANDS,
    sendCommand,
    toggleSpeech,
    repeatLastResponse
  };
}
