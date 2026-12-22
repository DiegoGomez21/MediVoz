import { ALL_DAYS, formatDays, formatUnits } from "../../utils/format";
import { MOMENTS, momentOf } from "../../utils/moments";

// Pauta de dosificación: qué guarda el formulario y cómo se envía a la API (`schedule` del medicamento).

export const FREQUENCY_TYPES = [
  { value: "times_per_day", label: "Varias veces al día" },
  { value: "every_hours", label: "Cada cierto número de horas" },
  { value: "weekdays", label: "Algunos días de la semana" },
  { value: "every_days", label: "Cada cierto número de días" },
  { value: "as_needed", label: "Solo cuando la necesite" }
];

// Intervalos que reparten las tomas de forma pareja en el día, igual que exige la API.
export const EVERY_HOURS_OPTIONS = [4, 6, 8, 12, 24];
export const MAX_TIMES_PER_DAY = 6;

const SUGGESTED_TIMES = {
  1: ["08:00"],
  2: ["08:00", "20:00"],
  3: ["08:00", "14:00", "20:00"],
  4: ["08:00", "12:00", "16:00", "20:00"],
  5: ["07:00", "10:00", "13:00", "16:00", "19:00"],
  6: ["06:00", "09:00", "12:00", "15:00", "18:00", "21:00"]
};

export function suggestedTimes(count) {
  return [...(SUGGESTED_TIMES[count] ?? SUGGESTED_TIMES[1])];
}

function toMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function fromMinutes(total) {
  const minutes = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

// Mismo cálculo que `spread_every_hours` en el backend: las tomas de un día desde la primera.
export function spreadEveryHours(firstTime, hours) {
  const start = toMinutes(firstTime);
  const times = Array.from({ length: Math.floor(24 / hours) }, (_, step) => fromMinutes(start + step * hours * 60));
  return [...new Set(times)].sort();
}

export function isoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function dateOfIso(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function dayText(iso) {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

// "24/12/2026" → "2026-12-24"; null si la fecha no existe.
export function parseDayText(text) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text).trim());
  if (!match) {
    return null;
  }
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? isoDate(date) : null;
}

export function emptyScheduleForm(today = new Date()) {
  return {
    enabled: true,
    type: "times_per_day",
    timesPerDay: 1,
    everyHours: 8,
    everyDays: 2,
    times: suggestedTimes(1),
    firstTime: "08:00",
    days: ALL_DAYS,
    dose: 1,
    startChoice: "today",
    startText: dayText(isoDate(today)),
    duration: "continuous",
    durationDays: 7,
    endText: "",
    instructions: ""
  };
}

export function scheduleFormOf(schedule, today = new Date()) {
  const form = emptyScheduleForm(today);
  if (!schedule) {
    return { ...form, enabled: false };
  }
  const value = schedule.frequency_value;
  const isToday = schedule.start_date === isoDate(today);
  return {
    ...form,
    type: schedule.frequency_type,
    timesPerDay: schedule.frequency_type === "times_per_day" ? value : form.timesPerDay,
    everyHours: schedule.frequency_type === "every_hours" ? value : form.everyHours,
    everyDays: schedule.frequency_type === "every_days" ? value : form.everyDays,
    times: schedule.times.length > 0 ? [...schedule.times] : form.times,
    firstTime: schedule.times[0] ?? form.firstTime,
    days: schedule.days_of_week ?? ALL_DAYS,
    dose: schedule.dose_quantity,
    startChoice: isToday ? "today" : "other",
    startText: dayText(schedule.start_date),
    duration: schedule.end_date ? "until" : "continuous",
    endText: schedule.end_date ? dayText(schedule.end_date) : "",
    instructions: schedule.instructions ?? ""
  };
}

/**
 * Formulario de una medicina que ya existe. Los recordatorios creados hablando no tienen pauta: si todos
 * coinciden en días, cantidad e indicaciones se muestran como una; si no, quedan como están.
 */
export function scheduleFormFor(medication, reminders, today = new Date()) {
  const form = scheduleFormOf(medication.schedule, today);
  const active = reminders.filter((reminder) => reminder.is_active);
  const [first] = active;
  if (medication.schedule || !first || active.length > MAX_TIMES_PER_DAY) {
    return form;
  }
  const isShared = (key) => active.every((reminder) => JSON.stringify(reminder[key] ?? null) === JSON.stringify(first[key] ?? null));
  if (!["days_of_week", "dose_quantity", "instructions", "start_date", "end_date", "interval_days"].every(isShared)) {
    return form;
  }
  const type = first.interval_days > 1 ? "every_days" : first.days_of_week.length === ALL_DAYS.length ? "times_per_day" : "weekdays";
  return {
    ...form,
    enabled: true,
    type,
    timesPerDay: active.length,
    everyDays: type === "every_days" ? first.interval_days : form.everyDays,
    times: active.map((reminder) => reminder.time_of_day),
    days: first.days_of_week,
    dose: first.dose_quantity,
    startChoice: first.start_date ? "other" : "today",
    startText: dayText(first.start_date ?? isoDate(today)),
    duration: first.end_date ? "until" : "continuous",
    endText: first.end_date ? dayText(first.end_date) : "",
    instructions: first.instructions ?? ""
  };
}

// Paso sencillo de "Agregar": prende o apaga la toma de un momento del día.
export function toggleMoment(form, key) {
  const isInMoment = (time) => momentOf(time) === key;
  const times = form.times.some(isInMoment)
    ? form.times.filter((time) => !isInMoment(time))
    : [...form.times, MOMENTS.find((moment) => moment.key === key).defaultTime].sort();
  return { ...form, type: "times_per_day", times, timesPerDay: times.length };
}

function frequencyValue(form) {
  return { times_per_day: form.timesPerDay, every_hours: form.everyHours, every_days: form.everyDays }[form.type] ?? null;
}

// Convierte el formulario en la pauta de la API. Devuelve { error } con lo que falta, o { schedule }.
export function schedulePayload(form, today = new Date()) {
  let times = [];
  if (form.type === "every_hours") {
    times = spreadEveryHours(form.firstTime, form.everyHours);
  } else if (form.type !== "as_needed") {
    times = form.times;
    if (times.length === 0) {
      return { error: "Elige al menos un momento del día." };
    }
    if (new Set(times).size < times.length) {
      return { error: "Dos tomas tienen la misma hora. Cambia una de las dos." };
    }
    if (new Set(times).size !== times.length) {
      return { error: "Hay dos tomas a la misma hora. Cambia una de ellas." };
    }
  }
  if (form.type === "weekdays" && form.days.length === 0) {
    return { error: "Elige al menos un día de la semana." };
  }

  const startDate = form.startChoice === "today" ? isoDate(today) : form.startChoice === "tomorrow" ? isoDate(addDays(today, 1)) : parseDayText(form.startText);
  if (!startDate) {
    return { error: "Escribe la fecha de inicio como DD/MM/AAAA, por ejemplo 17/12/2026." };
  }

  let endDate = null;
  if (form.duration === "days") {
    endDate = isoDate(addDays(dateOfIso(startDate), form.durationDays - 1));
  } else if (form.duration === "until") {
    endDate = parseDayText(form.endText);
    if (!endDate || endDate < startDate) {
      return { error: "Escribe la fecha final como DD/MM/AAAA; no puede ser antes del inicio." };
    }
  }

  return {
    schedule: {
      frequency_type: form.type,
      frequency_value: frequencyValue(form),
      times: [...times].sort(),
      days_of_week: form.type === "weekdays" ? [...form.days].sort() : ALL_DAYS,
      dose_quantity: form.dose,
      start_date: startDate,
      end_date: endDate,
      instructions: form.instructions.trim() || null
    }
  };
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Resumen corto de la pauta para la lista de medicamentos.
export function describeSchedule(schedule, unit) {
  if (!schedule) {
    return null;
  }
  const dose = capitalize(formatUnits(schedule.dose_quantity, unit));
  const value = schedule.frequency_value;
  const frequency = {
    times_per_day: `${dose}, ${value === 1 ? "1 vez" : `${value} veces`} al día`,
    every_hours: `${dose} cada ${value} horas`,
    weekdays: `${dose}, ${formatDays(schedule.days_of_week).toLowerCase()}`,
    every_days: `${dose} cada ${value} días`,
    as_needed: `${dose}, solo cuando la necesite`
  }[schedule.frequency_type];
  return schedule.end_date ? `${frequency} · hasta el ${dayText(schedule.end_date)}` : frequency;
}
