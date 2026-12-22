import { Pressable, Switch, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { tapLight } from "../feedback/haptics";
import { makeStyles, useTheme } from "../theme";
import { PressableScale } from "./PressableScale";

// Selector de una opción entre pocas. Las opciones bajan de línea si no caben.
export function SegmentedControl({ options, value, onChange, accessibilityLabel }) {
  const styles = useStyles();

  return (
    <View accessibilityLabel={accessibilityLabel} accessibilityRole="radiogroup" style={styles.segments}>
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <PressableScale
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
            contentStyle={[styles.segment, isSelected ? styles.segmentSelected : null]}
            key={option.value}
            onPress={() => {
              if (!isSelected) {
                tapLight();
                onChange(option.value);
              }
            }}
            style={styles.segmentItem}
          >
            <Text style={[styles.segmentText, isSelected ? styles.segmentTextSelected : null]}>{option.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

// Toda la fila cambia el interruptor: el control nativo es pequeño para un dedo con temblor.
export function SwitchRow({ label, description, value, onValueChange, accessibilityLabel }) {
  const theme = useTheme();
  const styles = useStyles();

  return (
    <Pressable accessible={false} onPress={() => onValueChange(!value)} style={styles.switchRow}>
      <View style={styles.switchText}>
        <Text style={styles.label}>{label}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      <Switch
        activeThumbColor={theme.colors.surface} // Solo lo usa la versión web.
        accessibilityLabel={accessibilityLabel ?? label}
        onValueChange={onValueChange}
        thumbColor={theme.colors.surface}
        trackColor={{ false: theme.colors.control, true: theme.colors.brand }}
        value={value}
      />
    </Pressable>
  );
}

// Cantidad entera con botones grandes: más fácil que escribir un número.
export function Stepper({ label, value, onChange, min = 1, max = 99, step = 1, formatValue }) {
  const theme = useTheme();
  const styles = useStyles();
  const change = (delta) => {
    const nextValue = Math.min(max, Math.max(min, value + delta));
    if (nextValue !== value) {
      tapLight();
      onChange(nextValue);
    }
  };

  return (
    <View style={styles.stepperField}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.stepper}>
        <PressableScale accessibilityLabel={`Disminuir ${label.toLowerCase()}`} accessibilityRole="button" contentStyle={[styles.stepButton, value <= min ? styles.stepDisabled : null]} disabled={value <= min} onPress={() => change(-step)}>
          <Ionicons color={theme.colors.ink} name="remove" size={24} />
        </PressableScale>
        <Text accessibilityLiveRegion="polite" style={styles.stepValue}>{formatValue ? formatValue(value) : value}</Text>
        <PressableScale accessibilityLabel={`Aumentar ${label.toLowerCase()}`} accessibilityRole="button" contentStyle={[styles.stepButton, value >= max ? styles.stepDisabled : null]} disabled={value >= max} onPress={() => change(step)}>
          <Ionicons color={theme.colors.ink} name="add" size={24} />
        </PressableScale>
      </View>
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  label: theme.type.label,
  description: theme.type.subhead,
  segments: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing.sm
  },
  // Tres opciones caben en una fila en un celular de 360 px; en pantallas más angostas bajan de línea.
  segmentItem: {
    flexBasis: 84,
    flexGrow: 1
  },
  segment: {
    alignItems: "center",
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.isHighContrast ? theme.colors.ink : "transparent",
    borderCurve: "continuous",
    borderRadius: theme.radius.sm,
    borderWidth: 2,
    justifyContent: "center",
    minHeight: 52,
    paddingHorizontal: theme.spacing.smd,
    paddingVertical: theme.spacing.sm
  },
  segmentSelected: {
    backgroundColor: theme.colors.brand,
    borderColor: theme.colors.brand
  },
  segmentText: {
    ...theme.type.label,
    textAlign: "center"
  },
  segmentTextSelected: {
    color: theme.colors.onInk
  },
  switchRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: theme.spacing.md,
    minHeight: 44
  },
  switchText: {
    flex: 1,
    gap: 2
  },
  stepperField: {
    gap: theme.spacing.sm
  },
  stepper: {
    alignItems: "center",
    flexDirection: "row",
    gap: theme.spacing.smd
  },
  stepButton: {
    alignItems: "center",
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.isHighContrast ? theme.colors.ink : "transparent",
    borderRadius: theme.radius.full,
    borderWidth: 2,
    height: 52,
    justifyContent: "center",
    width: 52
  },
  stepDisabled: {
    opacity: 0.4
  },
  stepValue: {
    ...theme.type.bodyStrong,
    flexShrink: 1,
    minWidth: 96,
    textAlign: "center"
  }
}));
