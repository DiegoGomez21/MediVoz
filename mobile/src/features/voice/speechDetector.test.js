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

  it("adapts the threshold to a noisy room", () => {
    const detector = createSpeechDetector();
    feed(detector, 0, 500, -40);
    // Louder than the -50 dB minimum but within 12 dB of the noise: still not speech.
    expect(feed(detector, 500, 3000, -35)).toBe("waiting");
    expect(feed(detector, 3000, 3200, -20)).toBe("speaking");
  });

  it("gives up when nobody speaks", () => {
    const detector = createSpeechDetector();
    expect(feed(detector, 0, NO_SPEECH_MS - 100, -70)).toBe("waiting");
    expect(feed(detector, NO_SPEECH_MS - 100, NO_SPEECH_MS + 200, -70)).toBe("no_speech");
  });

  it("caps an utterance at the maximum length", () => {
    const detector = createSpeechDetector();
    feed(detector, 0, 500, -60);
    expect(feed(detector, 500, MAX_UTTERANCE_MS + 200, -20)).toBe("max_reached");
  });

  it("does not hang when the device gives no metering", () => {
    const detector = createSpeechDetector();
    expect(feed(detector, 0, NO_METERING_MS - 100, undefined)).toBe("waiting");
    expect(feed(detector, NO_METERING_MS - 100, NO_METERING_MS + 200, undefined)).toBe("ended");
  });
});
