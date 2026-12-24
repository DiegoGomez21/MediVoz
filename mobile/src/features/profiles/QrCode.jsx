import { useMemo } from "react";
import { View } from "react-native";
import qrcode from "qrcode-generator";

const CELL = 8;
// El borde blanco de cuatro cuadros es parte del código: sin él muchas cámaras no lo encuentran.
const QUIET = 4 * CELL;

// Tramos del mismo color de cada fila: unas 250 vistas en vez de 441.
function rowsOf(text) {
  const qr = qrcode(0, "M");
  qr.addData(text, "Alphanumeric");
  qr.make();
  const size = qr.getModuleCount();
  return Array.from({ length: size }, (_, row) => {
    const runs = [];
    for (let column = 0; column < size; column += 1) {
      const isDark = qr.isDark(row, column);
      const last = runs[runs.length - 1];
      if (last?.isDark === isDark) {
        last.length += 1;
      } else {
        runs.push({ isDark, length: 1 });
      }
    }
    return runs;
  });
}

/** Siempre negro sobre blanco, en todos los temas: así lo lee cualquier cámara. */
export function QrCode({ text, accessibilityLabel }) {
  const rows = useMemo(() => rowsOf(text), [text]);

  return (
    <View accessibilityLabel={accessibilityLabel} accessibilityRole="image" accessible style={{ alignSelf: "center", backgroundColor: "#FFFFFF", padding: QUIET }}>
      {rows.map((runs, row) => (
        <View key={row} style={{ flexDirection: "row" }}>
          {runs.map((run, index) => <View key={index} style={{ backgroundColor: run.isDark ? "#000000" : "#FFFFFF", height: CELL, width: run.length * CELL }} />)}
        </View>
      ))}
    </View>
  );
}
