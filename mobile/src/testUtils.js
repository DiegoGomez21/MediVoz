import { TextInput } from "react-native";
import { act } from "react-test-renderer";

// Pressable es un wrapper memo en React Native 0.86+, así que findAllByType(Pressable) ya no lo encuentra.
export const isPressable = (node) => typeof node.props.onPress === "function" && node.props.accessibilityLabel !== undefined;

export function findButton(screen, label) {
  return screen.root.findAll(isPressable).find((button) => button.props.accessibilityLabel === label);
}

export function findInput(screen, label) {
  return screen.root.findAllByType(TextInput).find((input) => input.props.accessibilityLabel === label);
}

export function visibleText(screen) {
  return screen.root.findAllByType("Text").map((node) => node.props.children);
}

export async function press(screen, label) {
  const button = findButton(screen, label);
  if (!button) {
    throw new Error(`No hay un botón con la etiqueta "${label}"`);
  }
  await act(async () => {
    await button.props.onPress();
  });
}

export async function typeInto(screen, label, text) {
  await act(async () => {
    findInput(screen, label).props.onChangeText(text);
  });
}
