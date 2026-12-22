import { ActivityIndicator, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Animated from "react-native-reanimated";

import { PressableScale } from "../../components/PressableScale";
import { TextField } from "../../components/TextField";
import { makeStyles, useTheme } from "../../theme";
import { useMotion } from "../../theme/motion";
import { MIN_SEARCH_LENGTH, useCatalogSearch } from "../catalog/useCatalogSearch";

function mentions(text, name) {
  return text.toLowerCase().includes(name.toLowerCase());
}

function Suggestion({ suggestion, onSelect }) {
  const styles = useStyles();
  const title = [suggestion.name, suggestion.concentration].filter(Boolean).join(" ");
  const details = [suggestion.pharmaceutical_form, suggestion.laboratory].filter(Boolean).join(" · ");

  return (
    <PressableScale
      accessibilityLabel={`Elegir ${title}, ${suggestion.pharmaceutical_form}`}
      accessibilityRole="button"
      contentStyle={styles.suggestion}
      onPress={() => onSelect(suggestion)}
    >
      <Text style={styles.suggestionTitle}>{title}</Text>
      <Text style={styles.suggestionDetails}>{details}</Text>
      {mentions(suggestion.active_ingredient, suggestion.name) ? null : <Text numberOfLines={2} style={styles.suggestionDetails}>{`Contiene ${suggestion.active_ingredient}`}</Text>}
    </PressableScale>
  );
}

// Campo de nombre con autocompletado del catálogo CUM (INVIMA). La lista aparece debajo del campo,
// dentro del flujo de la pantalla, para que el teclado no la tape ni se recorte en pantallas pequeñas.
export function MedicationNameField({ value, onChangeText, catalogEntry, onSelect, onClearCatalog }) {
  const theme = useTheme();
  const styles = useStyles();
  const motion = useMotion();
  const { suggestions, status } = useCatalogSearch(value, !catalogEntry);

  return (
    <View style={styles.field}>
      <TextField
        accessibilityLabel="Nombre de la medicina"
        autoCapitalize="words"
        autoCorrect={false}
        helper={!catalogEntry && status === "idle" ? `Con ${MIN_SEARCH_LENGTH} letras te mostramos opciones.` : null}
        label="Nombre"
        onChangeText={onChangeText}
        placeholder="Ej. Losartan"
        value={value}
      />

      {catalogEntry ? (
        <View style={styles.linked}>
          <Ionicons color={theme.colors.brand} name="shield-checkmark" size={22} />
          <View style={styles.linkedText}>
            <Text style={styles.linkedTitle}>De la lista del INVIMA</Text>
            <Text numberOfLines={3} style={styles.linkedDetails}>{[`Código ${catalogEntry.cum}`, catalogEntry.active_ingredient, catalogEntry.laboratory].filter(Boolean).join(" · ")}</Text>
          </View>
          <PressableScale accessibilityLabel="Quitar los datos del INVIMA" accessibilityRole="button" contentStyle={styles.unlink} onPress={onClearCatalog}>
            <Text style={styles.unlinkText}>Quitar</Text>
          </PressableScale>
        </View>
      ) : null}

      {status === "searching" ? (
        <View style={styles.statusRow}>
          <ActivityIndicator color={theme.colors.ink} size="small" />
          <Text style={styles.statusText}>Buscando...</Text>
        </View>
      ) : null}
      {status === "empty" ? <Text style={styles.statusText}>No la encontramos. Puedes escribir el nombre y la dosis a mano.</Text> : null}
      {status === "unavailable" ? <Text style={styles.statusText}>La lista no está disponible ahora. Escribe el nombre y la dosis a mano.</Text> : null}

      {status === "results" ? (
        <Animated.View accessibilityLabel="Opciones encontradas" entering={motion.fade} style={styles.suggestions}>
          {suggestions.map((suggestion) => <Suggestion key={suggestion.cum} onSelect={onSelect} suggestion={suggestion} />)}
        </Animated.View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  field: {
    gap: theme.spacing.sm
  },
  suggestions: {
    gap: theme.spacing.sm
  },
  suggestion: {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.isHighContrast ? theme.colors.ink : "transparent",
    borderCurve: "continuous",
    borderRadius: theme.radius.sm,
    borderWidth: 2,
    gap: 2,
    minHeight: 48,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.smd
  },
  suggestionTitle: theme.type.bodyStrong,
  suggestionDetails: theme.type.subhead,
  statusRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: theme.spacing.sm
  },
  statusText: theme.type.subhead,
  linked: {
    alignItems: "center",
    backgroundColor: theme.colors.brandSoft,
    borderCurve: "continuous",
    borderRadius: theme.radius.sm,
    flexDirection: "row",
    gap: theme.spacing.smd,
    padding: theme.spacing.smd
  },
  linkedText: {
    flex: 1,
    gap: 2
  },
  linkedTitle: {
    ...theme.type.label,
    color: theme.colors.brand
  },
  linkedDetails: {
    ...theme.type.caption,
    color: theme.colors.ink
  },
  unlink: {
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: theme.spacing.sm
  },
  unlinkText: {
    ...theme.type.label,
    color: theme.colors.brand,
    textDecorationLine: "underline"
  }
}));
