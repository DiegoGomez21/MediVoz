import { forgetProfile, setProfile } from "../profile/profileStore";
import { recall, remember, seenKey } from "./lastSeen";

afterEach(() => {
  jest.useRealTimers();
  forgetProfile();
});

it("shows again what a screen had, but only to the same person", () => {
  setProfile("caregiver", { id: 1, name: "Ana" });
  remember("today", seenKey(), ["losartán"]);
  expect(recall("today")).toEqual(["losartán"]);
  expect(recall("medications")).toBeNull();

  setProfile("caregiver", { id: 2, name: "Luis" });
  expect(recall("today")).toBeNull();
});

it("does not show yesterday's doses", () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 22, 23, 0) });
  remember("today", seenKey(), ["losartán"]);
  jest.setSystemTime(new Date(2026, 11, 23, 0, 5));

  expect(recall("today")).toBeNull();
});
