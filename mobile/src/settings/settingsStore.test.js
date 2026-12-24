import AsyncStorage from "@react-native-async-storage/async-storage";

import { buildTheme } from "../theme";
import { DEFAULT_SETTINGS, getSettings, loadSettings, resetSettings, speechRateOf, subscribe, textScaleOf, updateSetting } from "./settingsStore";

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe("settingsStore", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    resetSettings();
    await flush();
  });

  it("starts with the default settings", () => {
    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(textScaleOf(getSettings())).toBe(1);
    expect(speechRateOf(getSettings())).toBe(0.9);
  });

  it("updates a setting, notifies the screens and saves it on the device", async () => {
    const listener = jest.fn();
    const unsubscribe = subscribe(listener);

    updateSetting("textSize", "muy-grande");
    await flush();
    unsubscribe();

    expect(getSettings().textSize).toBe("muy-grande");
    expect(textScaleOf(getSettings())).toBe(1.3);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(JSON.parse(await AsyncStorage.getItem("medivoz.settings.v1")).textSize).toBe("muy-grande");
  });

  it("ignores values that are not valid options", () => {
    updateSetting("textSize", "enorme");
    updateSetting("desconocido", true);
    updateSetting("speechVoice", 7);

    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps the strong contrast of whoever had it on in an earlier version", async () => {
    await AsyncStorage.setItem("medivoz.settings.v1", JSON.stringify({ highContrast: true }));

    await loadSettings();

    expect(getSettings()).toEqual({ ...DEFAULT_SETTINGS, theme: "contraste" });
  });

  it("loads saved settings and discards anything unknown or corrupted", async () => {
    await AsyncStorage.setItem("medivoz.settings.v1", JSON.stringify({ theme: "azul", darkBackground: true, performance: "turbo", speechRate: "lenta", extra: 1 }));

    await loadSettings();

    expect(getSettings()).toEqual({ ...DEFAULT_SETTINGS, theme: "azul", darkBackground: true, speechRate: "lenta" });

    await AsyncStorage.setItem("medivoz.settings.v1", "{no es json");
    resetSettings();
    await flush();
    await AsyncStorage.setItem("medivoz.settings.v1", "{no es json");

    await expect(loadSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });
});

describe("buildTheme", () => {
  it("scales the type ramp with the text size", () => {
    const normal = buildTheme(DEFAULT_SETTINGS);
    const large = buildTheme({ ...DEFAULT_SETTINGS, textSize: "muy-grande" });

    expect(normal.type.body.fontSize).toBe(17);
    expect(large.type.body.fontSize).toBe(22);
    expect(large.type.body.lineHeight).toBe(31);
    expect(large.font(20)).toBe(26);
  });

  it("scales headings half as much as the reading text", () => {
    const normal = buildTheme(DEFAULT_SETTINGS);
    const large = buildTheme({ ...DEFAULT_SETTINGS, textSize: "muy-grande" });

    expect(normal.type.display.fontSize).toBe(28);
    expect(large.type.display.fontSize).toBe(32);
    expect(large.type.title.fontSize).toBe(23);
    expect(large.headingFont(31)).toBe(36);
  });

  it("darkens the background and keeps the cards light", () => {
    const light = buildTheme({ ...DEFAULT_SETTINGS, theme: "azul" });
    const dark = buildTheme({ ...DEFAULT_SETTINGS, theme: "azul", darkBackground: true });

    expect([light.isDark, dark.isDark]).toEqual([false, true]);
    expect(dark.colors.canvas).not.toBe(light.colors.canvas);
    expect(dark.colors.surface).toBe(light.colors.surface);
    expect(dark.type.body.color).toBe(dark.colors.ink);
  });

  it("switches to the strong contrast palette with visible borders", () => {
    const theme = buildTheme({ ...DEFAULT_SETTINGS, theme: "contraste" });

    expect(theme.colors.ink).toBe("#000000");
    expect(theme.type.subhead.color).toBe(theme.colors.inkMuted);
    expect(theme.surfaceBorder).toEqual({ borderColor: "#000000", borderWidth: 2 });
    expect(buildTheme(DEFAULT_SETTINGS).surfaceBorder).toBeNull();
  });

  it("maps the performance profile to a motion level", () => {
    expect(buildTheme(DEFAULT_SETTINGS).motionLevel).toBe("full");
    expect(buildTheme({ ...DEFAULT_SETTINGS, performance: "equilibrado" }).motionLevel).toBe("reduced");
    expect(buildTheme({ ...DEFAULT_SETTINGS, performance: "ahorro" }).motionLevel).toBe("none");
  });

  it("respects the reduced motion setting of the phone", () => {
    expect(buildTheme(DEFAULT_SETTINGS, true).motionLevel).toBe("reduced");
    expect(buildTheme({ ...DEFAULT_SETTINGS, performance: "ahorro" }, true).motionLevel).toBe("none");
  });

  it("starts without movement or shadows on a phone with little memory", () => {
    const startsWith = (gigabytes) => {
      let performance;
      jest.isolateModules(() => {
        jest.doMock("expo-device", () => ({ totalMemory: gigabytes && gigabytes * 1024 ** 3 }));
        performance = require("./settingsStore").DEFAULT_SETTINGS.performance;
      });
      return performance;
    };

    expect(startsWith(1.9)).toBe("equilibrado");
    expect(startsWith(2.8)).toBe("equilibrado");
    expect(startsWith(3.7)).toBe("fluido");
    // La versión web no conoce la memoria.
    expect(startsWith(null)).toBe("fluido");
  });

  it("drops the shadows outside the full profile", () => {
    expect(buildTheme({ ...DEFAULT_SETTINGS, performance: "equilibrado" }).shadows.card).toBeUndefined();
    expect(buildTheme(DEFAULT_SETTINGS).shadows.card).toBeDefined();
    expect(buildTheme({ ...DEFAULT_SETTINGS, performance: "ahorro" }).shadows).toEqual({ card: undefined, bar: undefined, raised: undefined });
  });

  it("reuses the same theme object for equal settings", () => {
    expect(buildTheme({ ...DEFAULT_SETTINGS })).toBe(buildTheme({ ...DEFAULT_SETTINGS }));
  });
});
