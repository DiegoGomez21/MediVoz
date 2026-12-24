// El cuadro (QR) lleva este comienzo para distinguirlo de cualquier otro que vea la cámara.
const PREFIX = "MEDIVOZ:";
const CODE = /^[A-Z0-9]{8}$/;

export function qrTextOf(code) {
  return `${PREFIX}${code}`;
}

/** Más fácil de leer en voz alta y de copiar: «ABCD-2345». */
export function readableCode(code) {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** El código de 8 signos que escribió la persona, o null. */
export function codeFrom(text) {
  const code = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return CODE.test(code) ? code : null;
}

/** El código de un cuadro de MediVoz, o null si es de otra cosa. */
export function codeFromQr(text) {
  return text.startsWith(PREFIX) ? codeFrom(text.slice(PREFIX.length)) : null;
}
