import { Platform } from "react-native";
import { setAudioModeAsync } from "expo-audio";

import { updateSetting } from "../../settings/settingsStore";
import { closeMicrophone, headsetInUse, openMicrophone } from "./microphone";

const mockNative = { start: jest.fn(), stop: jest.fn() };
jest.mock("expo", () => ({
  // Delegates on each call because the module is read when microphone.js loads, before the mock exists.
  requireOptionalNativeModule: () => ({ start: () => mockNative.start(), stop: () => mockNative.stop() })
}));
jest.mock("expo-audio", () => ({ setAudioModeAsync: jest.fn(() => Promise.resolve()) }));

const PHONE = { uid: "Built-In Microphone" };
const HEADSET = { uid: "AA:BB-tsco" };

function createRecorder(inputs = [PHONE, HEADSET]) {
  const steps = [];
  return {
    steps,
    prepareToRecordAsync: async () => steps.push("prepare"),
    getAvailableInputs: () => inputs,
    setInput: (uid) => steps.push(uid),
    record: () => steps.push("record"),
    getCurrentInput: jest.fn()
  };
}

describe("microphone", () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    Platform.OS = originalOS;
    jest.restoreAllMocks();
  });

  describe("iPhone", () => {
    beforeEach(() => {
      Platform.OS = "ios";
    });

    it("picks the chosen microphone once the audio is ready and before recording", async () => {
      updateSetting("microphone", "bluetooth");
      const recorder = createRecorder();

      expect(await openMicrophone(recorder)).toEqual({ usesChosen: true });
      expect(recorder.steps).toEqual(["prepare", HEADSET.uid, "record"]);
      expect(mockNative.start).not.toHaveBeenCalled();
    });

    it("keeps the phone microphone when that is the choice, even with a headset connected", async () => {
      const recorder = createRecorder([HEADSET, PHONE]);

      expect(await openMicrophone(recorder)).toEqual({ usesChosen: true });
      expect(recorder.steps).toEqual(["prepare", PHONE.uid, "record"]);
    });

    it("records with the phone when the headset is not connected", async () => {
      updateSetting("microphone", "bluetooth");
      const recorder = createRecorder([PHONE]);

      expect(await openMicrophone(recorder)).toEqual({ usesChosen: false });
      expect(recorder.steps).toEqual(["prepare", "record"]);
    });
  });

  describe("Android", () => {
    beforeEach(() => {
      Platform.OS = "android";
    });

    it("connects the headset before recording", async () => {
      updateSetting("microphone", "bluetooth");
      const recorder = createRecorder();
      mockNative.start.mockImplementation(async () => {
        recorder.steps.push("connect");
        return true;
      });

      expect(await openMicrophone(recorder)).toEqual({ usesChosen: true });
      expect(recorder.steps).toEqual(["connect", "prepare", "record"]);
    });

    it("leaves Bluetooth alone when the phone microphone is the choice", async () => {
      expect(await openMicrophone(createRecorder())).toEqual({ usesChosen: true });
      expect(mockNative.start).not.toHaveBeenCalled();
    });

    it("still records with the phone when the headset is missing or fails", async () => {
      updateSetting("microphone", "bluetooth");
      const recorder = createRecorder();

      mockNative.start.mockResolvedValueOnce(false);
      expect(await openMicrophone(recorder)).toEqual({ usesChosen: false });
      mockNative.start.mockRejectedValueOnce(new Error("no link"));
      expect(await openMicrophone(recorder)).toEqual({ usesChosen: false });
      expect(recorder.steps).toEqual(["prepare", "record", "prepare", "record"]);
    });

    it("does not record when the person hung up while the headset was connecting", async () => {
      updateSetting("microphone", "bluetooth");
      const recorder = createRecorder();
      mockNative.start.mockResolvedValueOnce(true);

      expect(await openMicrophone(recorder, () => false)).toBeNull();
      expect(recorder.steps).toEqual([]);
    });
  });

  it("releases the headset when recording cannot start, and when closing", async () => {
    const recorder = createRecorder();
    recorder.prepareToRecordAsync = () => Promise.reject(new Error("busy"));

    await expect(openMicrophone(recorder)).rejects.toThrow("busy");
    expect(mockNative.stop).toHaveBeenCalledTimes(1);

    await closeMicrophone();
    expect(mockNative.stop).toHaveBeenCalledTimes(2);
    expect(setAudioModeAsync).toHaveBeenLastCalledWith({ allowsRecording: false, playsInSilentMode: true });
  });

  it("names the headset in use, and nothing for the phone", async () => {
    const recorder = createRecorder();
    recorder.getCurrentInput.mockResolvedValueOnce({ name: "JBL", type: "BluetoothSCO" });
    expect(await headsetInUse(recorder)).toBe("JBL");
    recorder.getCurrentInput.mockResolvedValueOnce({ name: "Pixel", type: "MicrophoneBuiltIn" });
    expect(await headsetInUse(recorder)).toBeNull();
  });
});
