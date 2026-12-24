import { createSpeechDetector, NO_METERING_MS, NO_SPEECH_MS, MAX_UTTERANCE_MS, SILENCE_END_MS } from "./speechDetector";

// Feeds one sample every 100 ms from `from` to `to` (exclusive) and returns the last state.
function feed(detector, from, to, metering) {
  let state;
  for (let elapsed = from; elapsed < to; elapsed += 100) {
    state = detector.update(metering, elapsed);
  }
  return state;
}

describe("createSpeechDetector", () => {
  it("waits while it measures the room noise", () => {
    expect(feed(createSpeechDetector(), 0, 400, -60)).toBe("waiting");
  });

  it("hears speech above the noise floor and ends after the silence", () => {
    const detector = createSpeechDetector();
    feed(detector, 0, 500, -60);
    expect(feed(detector, 500, 1500, -25)).toBe("speaking");
    // A pause shorter than the silence window is not the end.
    expect(feed(detector, 1500, 1500 + SILENCE_END_MS - 100, -60)).toBe("speaking");
    expect(feed(detector, 1500 + SILENCE_END_MS - 100, 1500 + SILENCE_END_MS + 200, -60)).toBe("ended");
  });

  it("answers about a second sooner than before when the person speaks without stopping", () => {
    const detector = createSpeechDetector();
    feed(detector, 0, 500, -60);
    feed(detector, 500, 2500, -25);
    expect(feed(detector, 2500, 4300, -60)).toBe("ended");
  });

  it("waits through a two-second breath once the person has shown they pause", () => {
    // Older adults short of breath stop mid-sentence; that pause must not send half the instruction.
    const detector = createSpeechDetector();
    feed(detector, 0, 500, -60);
    feed(detector, 500, 1500, -25);
    feed(detector, 1500, 2500, -60);
    feed(detector, 2500, 3500, -25);
    expect(feed(detector, 3500, 5600, -60)).toBe("speaking");
    expect(feed(detector, 5600, 6400, -60)).toBe("ended");
  });

  it("waits as long as the person chose in the settings", () => {
    const detector = createSpeechDetector({ silenceMs: 2500 });
    feed(detector, 0, 500, -60);
    feed(detector, 500, 1500, -25);
    expect(feed(detector, 1500, 3500, -60)).toBe("speaking");
  });

  it("listens to a long instruction for up to a minute", () => {
    // A voice rises and falls with every syllable.
    const detector = createSpeechDetector();
    feed(detector, 0, 500, -60);
    for (let start = 500; start < 55000; start += 600) {
      feed(detector, start, start + 400, -25);
      expect(feed(detector, start + 400, start + 600, -42)).toBe("speaking");
    }
  });

  it("adapts the threshold to a noisy room", () => {
    const detector = createSpeechDetector();
    feed(detector, 0, 500, -40);
    // A little louder than the noise: still not speech.
    expect(feed(detector, 500, 3000, -37)).toBe("waiting");
    expect(feed(detector, 3000, 3300, -20)).toBe("speaking");
  });

  it("gives up when nobody speaks", () => {
    const detector = createSpeechDetector();
    expect(feed(detector, 0, NO_SPEECH_MS - 100, -70)).toBe("waiting");
    expect(feed(detector, NO_SPEECH_MS - 100, NO_SPEECH_MS + 200, -70)).toBe("no_speech");
  });

  it("waits longer for the first word after an alarm", () => {
    const detector = createSpeechDetector({ noSpeechMs: 30000 });
    expect(feed(detector, 0, NO_SPEECH_MS + 200, -70)).toBe("waiting");
    expect(feed(detector, NO_SPEECH_MS + 200, 30200, -70)).toBe("no_speech");
  });

  it("hears a short yes after a long wait next to a fan", () => {
    const detector = createSpeechDetector({ noSpeechMs: 30000 });
    for (let elapsed = 0; elapsed < 20000; elapsed += 200) {
      feed(detector, elapsed, elapsed + 100, -28);
      feed(detector, elapsed + 100, elapsed + 200, -26);
    }
    expect(feed(detector, 20000, 20400, -16)).toBe("speaking");
    expect(feed(detector, 20400, 20400 + SILENCE_END_MS + 200, -27)).toBe("ended");
  });

  it("caps an utterance at the maximum length", () => {
    const detector = createSpeechDetector();
    expect(detector.update(-20, MAX_UTTERANCE_MS)).toBe("max_reached");
  });

  it("treats a meter stuck at silence as no metering and still sends the recording", () => {
    // Some Android phones report -160 dB forever even while recording: it must not read as "nobody spoke".
    const detector = createSpeechDetector();
    expect(feed(detector, 0, NO_SPEECH_MS + 200, -160)).toBe("waiting");
    expect(feed(detector, NO_SPEECH_MS + 200, NO_METERING_MS + 200, -160)).toBe("ended");
  });

  it("does not hang when the device gives no metering", () => {
    const detector = createSpeechDetector();
    expect(feed(detector, 0, NO_METERING_MS - 100, undefined)).toBe("waiting");
    expect(feed(detector, NO_METERING_MS - 100, NO_METERING_MS + 200, undefined)).toBe("ended");
  });
});
