import { describeSchedule, emptyScheduleForm, scheduleFormOf, schedulePayload, spreadEveryHours, suggestedTimes } from "./schedule";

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
    expect(schedulePayload({ ...base, times: ["08:00", ""] , timesPerDay: 2 }).error).toMatch(/hora de cada toma/);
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

  it("describes the regimen in plain Spanish", () => {
    expect(describeSchedule({ frequency_type: "times_per_day", frequency_value: 2, dose_quantity: 1, end_date: null })).toBe("1 unidad, 2 veces al día");
    expect(describeSchedule({ frequency_type: "every_hours", frequency_value: 8, dose_quantity: 0.5, end_date: "2026-12-23" })).toBe("Media unidad cada 8 horas · hasta el 23/12/2026");
    expect(describeSchedule({ frequency_type: "as_needed", dose_quantity: 2, end_date: null })).toBe("2 unidades, solo cuando lo necesite");
    expect(describeSchedule(null)).toBeNull();
  });
});
