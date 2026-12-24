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

const formText = (medication) => `${medication?.pharmaceutical_form ?? ""} ${medication?.dose_label ?? ""}`.toLowerCase();

// Cómo viene la medicina, para dibujarla. El orden importa: "polvo para solución inyectable" es una inyección.
const KINDS = [
  ["inyección", /inyec|ampolla|vial|pluma/],
  ["cápsula", /c[aá]psula/],
  ["tableta", /tableta|comprimido|gragea/],
  ["inhalador", /inhala|aerosol/],
  ["gotas", /gota|oft[aá]lmic/],
  ["crema", /crema|gel|ung[uü]ento|pomada/],
  ["jarabe", /jarabe|suspensi[oó]n|soluci[oó]n|elixir|emulsi[oó]n/]
];

export function kindOf(medication) {
  const text = formText(medication);
  return KINDS.find(([, pattern]) => pattern.test(text))?.[0] ?? "tableta";
}

// Palabra con la que se cuenta el medicamento, según su forma: "tableta", "cápsula", "dosis" o "unidad".
export function unitOf(medication) {
  const kind = kindOf(medication);
  if (kind === "cápsula") {
    return "cápsula";
  }
  if (["jarabe", "gotas", "crema", "inhalador"].includes(kind)) {
    return "dosis";
  }
  return /tableta|comprimido|gragea/.test(formText(medication)) ? "tableta" : "unidad";
}

export function pluralUnit(unit) {
  return { unidad: "unidades", dosis: "dosis" }[unit] ?? `${unit}s`;
}

export function formatUnits(quantity, unit = "unidad") {
  if (quantity === 0.5) {
    return `media ${unit}`;
  }
  if (!Number.isInteger(quantity)) {
    return `${Math.floor(quantity)} y media ${pluralUnit(unit)}`;
  }
  return `${quantity} ${quantity === 1 ? unit : pluralUnit(unit)}`;
}

// "Quedan 4 tabletas", "Queda media tableta", "No quedan tabletas".
export function leftText(quantity, unit) {
  if (quantity <= 0) {
    return `No quedan ${pluralUnit(unit)}`;
  }
  return `${quantity <= 1 ? "Queda" : "Quedan"} ${formatUnits(quantity, unit)}`;
}

// "Metformina, losartán y omeprazol". Con `max`, "Metformina, losartán y 3 más".
export function joinNames(names, max = names.length) {
  if (names.length > max) {
    return `${names.slice(0, max).join(", ")} y ${names.length - max} más`;
  }
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

export function formatCount(quantity, singular, plural) {
  return `${quantity} ${quantity === 1 ? singular : plural}`;
}

export function currentTime(now = new Date()) {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

// "14:05" -> "2:05 p. m.". Los espacios no se parten al bajar de línea.
export function formatTime(time) {
  const [hours, minutes] = time.split(":");
  const hour = Number(hours);
  return `${hour % 12 || 12}:${minutes}\u00a0${hour < 12 ? "a" : "p"}.\u00a0m.`;
}

// Hora local ("2:05 p. m.") de una fecha ISO enviada por la API.
export function formatClock(isoDate) {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? "" : formatTime(currentTime(date));
}

export function formatLongDate(isoDate) {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
}

export function formatToday(now = new Date()) {
  const text = now.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}
