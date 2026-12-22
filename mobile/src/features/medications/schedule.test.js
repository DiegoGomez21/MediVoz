import { describeSchedule, emptyScheduleForm, scheduleFormFor, scheduleFormOf, schedulePayload, spreadEveryHours, suggestedTimes, toggleMoment } from "./schedule";

const TODAY = new Date(2026, 11, 17);

describe("schedule helpers", () => {
  it("suggests evenly spaced daytime hours", () => {
    expect(suggestedTimes(1)).toEqual(["08:00"]);
    expect(suggestedTimes(2)).toEqual(["08:00", "20:00"]);
    expect(suggestedTimes(3)).toEqual(["08:00", "14:00", "20:00"]);
    expect(suggestedTimes(4)).toEqual(["08:00", "12:00", "16:00", "20:00"]);
  });

  it("spreads every-N-hours doses from the first one like the API", () => {
    expect(spreadEveryHours("06:00", 8)).toEqual(["06:00", "14:00", "22:00"]);
    expect(spreadEveryHours("20:00", 12)).toEqual(["08:00", "20:00"]);
  });

  it("builds the API payload for a treatment of N days", () => {
    const form = { ...emptyScheduleForm(TODAY), type: "every_hours", everyHours: 8, firstTime: "06:00", dose: 0.5, duration: "days", durationDays: 7, instructions: " Con comida " };

    expect(schedulePayload(form, TODAY)).toEqual({
      schedule: {
        frequency_type: "every_hours",
        frequency_value: 8,
        times: ["06:00", "14:00", "22:00"],
        days_of_week: [1, 2, 3, 4, 5, 6, 7],
        dose_quantity: 0.5,
        start_date: "2026-12-17",
        end_date: "2026-12-23",
        instructions: "Con comida"
      }
    });
  });

  it("asks for what is missing instead of sending an incomplete regimen", () => {
    const base = emptyScheduleForm(TODAY);
    expect(schedulePayload({ ...base, times: [], timesPerDay: 0 }).error).toMatch(/momento del día/);
    expect(schedulePayload({ ...base, times: ["08:00", "08:00"], timesPerDay: 2 }).error).toMatch(/misma hora/);
    expect(schedulePayload({ ...base, type: "weekdays", days: [] }).error).toMatch(/día/);
    expect(schedulePayload({ ...base, startText: "31/02/2026", startChoice: "other" }).error).toMatch(/fecha de inicio/);
    expect(schedulePayload({ ...base, duration: "until", endText: "01/12/2026" }).error).toMatch(/fecha final/);
  });

  it("sends no times for as-needed medications", () => {
    expect(schedulePayload({ ...emptyScheduleForm(TODAY), type: "as_needed" }).schedule).toMatchObject({ frequency_type: "as_needed", times: [], end_date: null });
  });

  it("restores the form from a saved regimen", () => {
    const saved = { frequency_type: "every_days", frequency_value: 3, times: ["09:00"], days_of_week: [1, 2, 3, 4, 5, 6, 7], dose_quantity: 1, start_date: "2026-12-01", end_date: "2026-12-31", instructions: null };
    const form = scheduleFormOf(saved, TODAY);

    expect(form).toMatchObject({ type: "every_days", everyDays: 3, times: ["09:00"], startChoice: "other", startText: "01/12/2026", duration: "until", endText: "31/12/2026" });
    expect(schedulePayload(form).schedule).toMatchObject(saved);
  });

  it("turns a moment of the day on and off", () => {
    const base = emptyScheduleForm(TODAY);
    const withNight = toggleMoment(base, "night");
    expect(withNight).toMatchObject({ times: ["08:00", "20:00"], timesPerDay: 2 });
    expect(toggleMoment(withNight, "morning")).toMatchObject({ times: ["20:00"], timesPerDay: 1 });
  });

  describe("medicines whose reminders were created by voice", () => {
    const spoken = (overrides) => ({ time_of_day: "08:00", is_active: true, days_of_week: [1, 2, 3, 4, 5, 6, 7], dose_quantity: 1, instructions: null, start_date: null, end_date: null, interval_days: null, ...overrides });

    it("shows equal reminders as one regimen", () => {
      const form = scheduleFormFor({ schedule: null }, [spoken(), spoken({ time_of_day: "20:00" })], TODAY);
      expect(form).toMatchObject({ enabled: true, type: "times_per_day", timesPerDay: 2, times: ["08:00", "20:00"] });
    });

    it("leaves different ones as they are", () => {
      expect(scheduleFormFor({ schedule: null }, [spoken(), spoken({ dose_quantity: 2 })], TODAY).enabled).toBe(false);
      expect(scheduleFormFor({ schedule: null }, [], TODAY).enabled).toBe(false);
    });
  });

  it("describes the regimen in plain Spanish", () => {
    expect(describeSchedule({ frequency_type: "times_per_day", frequency_value: 2, dose_quantity: 1, end_date: null }, "tableta")).toBe("1 tableta, 2 veces al día");
    expect(describeSchedule({ frequency_type: "every_hours", frequency_value: 8, dose_quantity: 0.5, end_date: "2026-12-23" })).toBe("Media unidad cada 8 horas · hasta el 23/12/2026");
    expect(describeSchedule({ frequency_type: "as_needed", dose_quantity: 2, end_date: null })).toBe("2 unidades, solo cuando la necesite");
    expect(describeSchedule(null)).toBeNull();
  });
});
