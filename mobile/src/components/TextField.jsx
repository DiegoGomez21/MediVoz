import { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { makeStyles, useTheme } from "../theme";

export function TextField({ label, helper, style, onBlur, onFocus, ...inputProps }) {
  const [focused, setFocused] = useState(false);
  const theme = useTheme();
  const styles = useStyles();

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={inputProps.accessibilityLabel ?? label}
        placeholderTextColor={theme.colors.inkMuted}
        {...inputProps}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        style={[styles.input, focused ? styles.inputFocused : null, style]}
      />
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  field: {
    gap: theme.spacing.sm
  },
  label: theme.type.label,
  helper: theme.type.caption,
  input: {
    backgroundColor: theme.colors.surfaceMuted,
    // En alto contraste el campo se reconoce por su borde, no solo por el fondo.
    borderColor: theme.isHighContrast ? theme.colors.ink : "transparent",
    borderCurve: "continuous",
    borderRadius: theme.radius.sm,
    borderWidth: 2,
    color: theme.colors.ink,
    fontFamily: theme.fonts.regular,
    fontSize: theme.font(17),
    minHeight: 54,
    paddingHorizontal: theme.spacing.md
  },
  inputFocused: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.brand
  }
}));
