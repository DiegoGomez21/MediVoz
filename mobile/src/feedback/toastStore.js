import { useSyncExternalStore } from "react";

let currentToast = null;
let nextId = 1;
const listeners = new Set();

function setToast(toast) {
  currentToast = toast;
  listeners.forEach((listener) => listener());
}

// Aviso breve sobre la barra inferior. `actionLabel` y `onAction` permiten deshacer lo que se acaba de hacer.
export function showToast({ message, tone = "neutral", actionLabel, onAction }) {
  const toast = { id: nextId, message, tone, actionLabel, onAction };
  nextId += 1;
  setToast(toast);
  return toast.id;
}

export function dismissToast(id) {
  if (currentToast && (id === undefined || currentToast.id === id)) {
    setToast(null);
  }
}

// Solo para pruebas: quita el aviso sin volver a dibujar las pantallas de una prueba que ya terminó.
export function clearToastSilently() {
  currentToast = null;
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getToast() {
  return currentToast;
}

export function useToast() {
  return useSyncExternalStore(subscribe, getToast, getToast);
}
