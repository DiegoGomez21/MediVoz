const DAY_LABELS = { 1: "Lun", 2: "Mar", 3: "Mié", 4: "Jue", 5: "Vie", 6: "Sáb", 7: "Dom" };

export const WEEK_DAYS = [
  { value: 1, short: "L", name: "Lunes" },
  { value: 2, short: "M", name: "Martes" },
  { value: 3, short: "X", name: "Miércoles" },
  { value: 4, short: "J", name: "Jueves" },
  { value: 5, short: "V", name: "Viernes" },
  { value: 6, short: "S", name: "Sábado" },
  { value: 7, short: "D", name: "Domingo" }
];

export const ALL_DAYS = WEEK_DAYS.map((day) => day.value);

function sameDays(days, expected) {
  return days.length === expected.length && expected.every((day) => days.includes(day));
}

// Resume los días ISO (1 = lunes ... 7 = domingo) de un recordatorio.
export function formatDays(days = ALL_DAYS) {
  if (sameDays(days, ALL_DAYS)) {
    return "Todos los días";
  }
  if (sameDays(days, [1, 2, 3, 4, 5])) {
    return "Lunes a viernes";
  }
  if (sameDays(days, [6, 7])) {
    return "Fines de semana";
  }
  return [...days].sort((first, second) => first - second).map((day) => DAY_LABELS[day]).join(", ");
}

export function formatUnits(quantity) {
  if (quantity === 0.5) {
    return "media unidad";
  }
  if (!Number.isInteger(quantity)) {
    return `${Math.floor(quantity)} y media unidades`;
  }
  return quantity === 1 ? "1 unidad" : `${quantity} unidades`;
}

export function formatCount(quantity, singular, plural) {
  return `${quantity} ${quantity === 1 ? singular : plural}`;
}

export function currentTime(now = new Date()) {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

// Hora local (HH:MM) de una fecha ISO enviada por la API.
export function formatClock(isoDate) {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? "" : currentTime(date);
}

export function formatLongDate(isoDate) {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
}

export function formatToday(now = new Date()) {
  const text = now.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function greeting(now = new Date()) {
  const hour = now.getHours();
  if (hour < 12) {
    return "Buenos días";
  }
  return hour < 19 ? "Buenas tardes" : "Buenas noches";
}

// Pone los dos puntos mientras se escribe la hora: "0830" -> "08:30", "8:3" -> "8:3".
export function formatTimeInput(text) {
  if (text.includes(":")) {
    const [hours, minutes = ""] = text.split(":");
    return `${hours.replace(/\D/g, "").slice(0, 2)}:${minutes.replace(/\D/g, "").slice(0, 2)}`;
  }
  const digits = text.replace(/\D/g, "").slice(0, 4);
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

// Completa lo que falta al terminar de escribir: "8:30" -> "08:30", "8" -> "08:00".
export function completeTime(text) {
  const [hours, minutes = ""] = text.trim().split(":");
  if (!/^\d{1,2}$/.test(hours) || !/^\d{0,2}$/.test(minutes)) {
    return text.trim();
  }
  return `${hours.padStart(2, "0")}:${minutes.padEnd(2, "0")}`;
}

export function isValidTime(text) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
}
