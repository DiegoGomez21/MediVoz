import * as Speech from "expo-speech";

import { postJson } from "../../api/client";

export const SPEECH_LANGUAGE = "es-ES";

export function runVoiceCommand(text) {
  return postJson("/voice/command", { text });
}

export function speak(text) {
  Speech.stop();
  Speech.speak(text, { language: SPEECH_LANGUAGE, rate: 0.9 });
}

export function stopSpeaking() {
  Speech.stop();
}
