import { completeTime, formatClock, formatCount, formatDays, formatTimeInput, formatUnits, greeting, isValidTime } from "./format";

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

  it("adds the colon while the user types the time", () => {
    expect(formatTimeInput("0")).toBe("0");
    expect(formatTimeInput("08")).toBe("08");
    expect(formatTimeInput("083")).toBe("08:3");
    expect(formatTimeInput("0830")).toBe("08:30");
    expect(formatTimeInput("08305")).toBe("08:30");
    expect(formatTimeInput("8:3")).toBe("8:3");
    expect(formatTimeInput("08:")).toBe("08:");
    expect(formatTimeInput("a8h30")).toBe("83:0");
  });

  it("completes a partial time when the user finishes", () => {
    expect(completeTime("8:30")).toBe("08:30");
    expect(completeTime("8")).toBe("08:00");
    expect(completeTime("20:3")).toBe("20:30");
    expect(completeTime("20:00")).toBe("20:00");
    expect(completeTime("ocho")).toBe("ocho");
  });

  it("validates 24-hour times", () => {
    expect(isValidTime("00:00")).toBe(true);
    expect(isValidTime("23:59")).toBe(true);
    expect(isValidTime("24:00")).toBe(false);
    expect(isValidTime("08:60")).toBe(false);
    expect(isValidTime("8:30")).toBe(false);
  });

  it("greets according to the time of day", () => {
    expect(greeting(new Date(2026, 10, 9, 7))).toBe("Buenos días");
    expect(greeting(new Date(2026, 10, 9, 15))).toBe("Buenas tardes");
    expect(greeting(new Date(2026, 10, 9, 21))).toBe("Buenas noches");
  });

  it("shows the local time of a date sent by the API", () => {
    const local = new Date(2026, 10, 9, 8, 5);

    expect(formatClock(local.toISOString())).toBe("08:05");
    expect(formatClock("no es fecha")).toBe("");
  });
});
