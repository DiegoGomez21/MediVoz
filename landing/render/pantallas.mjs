// Prepara las capturas de la app: les agrega la barra de estado del celular (hora y batería).
// Uso: node render/pantallas.mjs <carpeta con capturas de 1179 x 2424>
import { join } from "node:path";
import sharp from "sharp";

const BAR = 132;
const SCREENS = {
  alarma: "8:00", "alarma-escucha": "8:00", hoy: "8:00", "hoy-tomada": "8:01", "hoy-grande": "8:00", cuidador: "8:05",
  "hablar-respuesta": "12:40", detalle: "8:00", "hoy-noche": "20:00", "alarma-noche": "20:00"
};

for (const [name, time] of Object.entries(SCREENS)) {
  const file = join(process.argv[2], `${name}.png`);
  const { data } = await sharp(file).removeAlpha().extract({ left: 4, top: 4, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  const [r, g, b] = data;
  const ink = 0.299 * r + 0.587 * g + 0.114 * b > 140 ? "#13204A" : "#FFFFFF";
  const bar = `<svg width="1179" height="${BAR}" xmlns="http://www.w3.org/2000/svg"><text x="92" y="88" font-family="Arial" font-weight="700" font-size="46" fill="${ink}">${time}</text><rect x="1010" y="54" width="72" height="36" rx="11" fill="none" stroke="${ink}" stroke-width="5"/><rect x="1018" y="62" width="46" height="20" rx="4" fill="${ink}"/><rect x="1086" y="65" width="6" height="14" rx="3" fill="${ink}"/><path d="M948 62a40 40 0 0 1 44 0l-22 28z" fill="${ink}"/></svg>`;
  await sharp(file).removeAlpha().extend({ top: BAR, background: { r, g, b } }).composite([{ input: Buffer.from(bar), top: 0, left: 0 }]).png({ compressionLevel: 9, palette: true, quality: 95 }).toFile(`src/assets/capturas/${name}.png`);
}
