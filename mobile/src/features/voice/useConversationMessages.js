import { useCallback, useRef, useState } from "react";

// El servidor acepta hasta 24 mensajes de 500 caracteres por turno.
const HISTORY_MESSAGES = 24;
const HISTORY_TEXT_MAX = 500;

/** Lo que el servidor necesita leer de la conversación. */
export function historyOf(messages) {
  return messages
    // `isLocal`: frases que dice el teléfono solo; el asistente no necesita leerlas.
    .filter((message) => !message.isTranscribing && !message.isLocal && message.text)
    .slice(-HISTORY_MESSAGES)
    // Una alarma de muchas medicinas es larga: del asistente se conserva el final, donde está la pregunta.
    // `actions`: con eso el servidor sabe qué ya quedó hecho y qué petición sigue abierta.
    .map((message) => ({ role: message.role, text: message.role === "assistant" ? message.text.slice(-HISTORY_TEXT_MAX) : message.text.slice(0, HISTORY_TEXT_MAX), ...(message.actions?.length ? { actions: message.actions } : {}) }));
}

/** Última pregunta de MediVoz sin contestar, o undefined. */
export function openQuestionOf(messages) {
  const last = messages.findLast((message) => message.role === "assistant" && !message.isLocal);
  return last?.text.match(/¿[^¿?]*\?\s*$/)?.[0];
}

/** Las burbujas de la conversación. `messagesRef` da la lista al día a los pasos asíncronos de una llamada. */
export function useConversationMessages() {
  const nextMessageId = useRef(1);
  const messagesRef = useRef([]);
  const [messages, setMessages] = useState([]);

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

  return { messages, messagesRef, addMessage, updateMessage, removeMessage };
}
