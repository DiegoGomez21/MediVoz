// Los tres compartimientos del pastillero. La madrugada cuenta como mañana ("las 2 de la mañana").
export const MOMENTS = [
  { key: "morning", label: "Mañana", icon: "sunny-outline", defaultTime: "08:00" },
  { key: "afternoon", label: "Tarde", icon: "partly-sunny-outline", defaultTime: "14:00" },
  { key: "night", label: "Noche", icon: "moon-outline", defaultTime: "20:00" }
];

/** Fondo, texto y tono suave de cada momento del día. */
export function momentPalette(key, colors) {
  return {
    morning: { background: colors.morning, foreground: colors.ink, soft: colors.morningSoft },
    afternoon: { background: colors.afternoon, foreground: colors.ink, soft: colors.afternoonSoft },
    night: { background: colors.night, foreground: colors.onInk, soft: colors.nightSoft }
  }[key];
}

const LATE_AFTER_MINUTES = 30;
const EARLY_BEFORE_MINUTES = 60;

export function momentOf(time) {
  if (time < "12:00") {
    return "morning";
  }
  return time < "19:00" ? "afternoon" : "night";
}

function minutesOf(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** Una toma está atrasada media hora después de su hora, no al minuto siguiente. */
export function isLate(time, now) {
  return minutesOf(now) - minutesOf(time) >= LATE_AFTER_MINUTES;
}

/** Falta más de una hora: registrarla ahora puede ser un toque sin querer. */
export function isEarly(time, now) {
  return minutesOf(time) - minutesOf(now) > EARLY_BEFORE_MINUTES;
}
