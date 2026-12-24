// Puente entre la alarma de una toma y la pantalla de voz: la alarma pide abrir la llamada.
const listeners = new Set();
// Si la app abre desde la notificación, la petición espera a que la pantalla esté lista.
let waiting = null;

/** Las tomas de una alarma: varias medicinas de la misma hora comparten una sola. */
export function doseIdsOf(alarm) {
  return alarm?.reminderIds ?? (alarm?.reminderId ? [alarm.reminderId] : []);
}

export function requestAlarmCall(alarm) {
  if (listeners.size === 0) {
    waiting = alarm;
    return;
  }
  listeners.forEach((listener) => listener(alarm));
}

export function onAlarmCall(listener) {
  listeners.add(listener);
  if (waiting) {
    const alarm = waiting;
    waiting = null;
    listener(alarm);
  }
  return () => listeners.delete(listener);
}
