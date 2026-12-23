import { formatClock, formatCount, formatDays, formatTime, formatUnits, joinNames, kindOf, leftText, unitOf } from "./format";

describe("format", () => {
  it("summarizes the days of a reminder", () => {
    expect(formatDays([1, 2, 3, 4, 5, 6, 7])).toBe("Todos los días");
    expect(formatDays([5, 4, 3, 2, 1])).toBe("Lunes a viernes");
    expect(formatDays([6, 7])).toBe("Fines de semana");
    expect(formatDays([5, 1, 3])).toBe("Lun, Mié, Vie");
    expect(formatDays()).toBe("Todos los días");
  });

  it("uses singular and plural units", () => {
    expect(formatUnits(1)).toBe("1 unidad");
    expect(formatUnits(0)).toBe("0 unidades");
    expect(formatUnits(12)).toBe("12 unidades");
    expect(formatCount(1, "toma", "tomas")).toBe("1 toma");
    expect(formatCount(3, "toma", "tomas")).toBe("3 tomas");
  });

  it("says the hour the way people do", () => {
    expect(formatTime("00:15")).toBe("12:15\u00a0a.\u00a0m.");
    expect(formatTime("12:00")).toBe("12:00\u00a0p.\u00a0m.");
    expect(formatTime("20:30")).toBe("8:30\u00a0p.\u00a0m.");
  });

  it("counts with the word of each medicine", () => {
    expect(unitOf({ pharmaceutical_form: "Tableta recubierta" })).toBe("tableta");
    expect(unitOf({ dose_label: "500 mg · Cápsula dura" })).toBe("cápsula");
    expect(unitOf({ dose_label: "500 mg" })).toBe("unidad");
    expect(formatUnits(1.5, "tableta")).toBe("1 y media tabletas");
    expect(leftText(0, "tableta")).toBe("No quedan tabletas");
    expect(leftText(0.5, "tableta")).toBe("Queda media tableta");
    expect(leftText(4, "cápsula")).toBe("Quedan 4 cápsulas");
    expect(joinNames(["Metformina", "Losartán", "Omeprazol"])).toBe("Metformina, Losartán y Omeprazol");
  });

  it("knows how each medicine comes, to draw it and to count it", () => {
    expect(kindOf({ pharmaceutical_form: "Polvo para solución inyectable" })).toBe("inyección");
    expect(kindOf({ pharmaceutical_form: "Solucion oral" })).toBe("jarabe");
    expect(kindOf({ dose_label: "Gotas" })).toBe("gotas");
    expect(kindOf({ dose_label: "50 mg" })).toBe("tableta");
    expect(unitOf({ dose_label: "Jarabe" })).toBe("dosis");
    expect(formatUnits(2, "dosis")).toBe("2 dosis");
  });

  it("shows the local time of a date sent by the API", () => {
    const local = new Date(2026, 10, 9, 8, 5);

    expect(formatClock(local.toISOString())).toBe("8:05\u00a0a.\u00a0m.");
    expect(formatClock("no es fecha")).toBe("");
  });
});
