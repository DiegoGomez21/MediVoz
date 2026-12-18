import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated from "react-native-reanimated";

import { Button } from "../../components/Button";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen, Section, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { makeStyles, useTheme } from "../../theme";
import { useMotion } from "../../theme/motion";
import { useVoiceAssistantViewModel } from "./useVoiceAssistantViewModel";

// Latido del indicador mientras MediVoz procesa: solo cambia la opacidad.
// Es un objeto de estilo directo (no pasa por makeStyles) porque las animaciones CSS
// de Reanimated no son válidas en la hoja de estilos de react-native-web.
const PULSE_STYLE = {
  animationDirection: "alternate",
  animationDuration: "700ms",
  animationIterationCount: "infinite",
  animationName: { from: { opacity: 0.35 }, to: { opacity: 1 } },
  animationTimingFunction: "ease-in-out"
};

function ThinkingIndicator() {
  const theme = useTheme();
  const styles = useStyles();

  return (
    <View accessibilityLiveRegion="polite" style={styles.thinking}>
      <Animated.View style={[styles.thinkingDot, theme.motionLevel === "full" ? PULSE_STYLE : null]} />
      <Text style={styles.thinkingText}>MediVoz está procesando tu instrucción...</Text>
    </View>
  );
}

export function VoiceAssistantScreen() {
  const viewModel = useVoiceAssistantViewModel();
  const theme = useTheme();
  const styles = useStyles();
  const motion = useMotion();

  return (
    <Screen description="Toca el micrófono, di tu instrucción y vuelve a tocarlo. También puedes escribir. MediVoz te responde en voz alta." title="¿En qué te ayudo?">
      <Button
        accessibilityLabel={viewModel.isListening ? "Terminar de hablar y enviar" : "Hablar con MediVoz"}
        disabled={viewModel.isProcessing}
        icon={viewModel.isListening ? "stop" : "mic"}
        onPress={viewModel.isListening ? viewModel.stopListening : viewModel.startListening}
        size="lg"
        title={viewModel.isListening ? "Te escucho... toca para enviar" : "Toca para hablar"}
        variant={viewModel.isListening ? "secondary" : "primary"}
      />

      <View style={styles.suggestions}>
        {viewModel.suggestedCommands.map((command) => (
          <PressableScale
            accessibilityLabel={`Usar sugerencia: ${command}`}
            accessibilityRole="button"
            contentStyle={[styles.chip, theme.surfaceBorder]}
            disabled={viewModel.isProcessing}
            key={command}
            onPress={() => viewModel.sendCommand(command)}
            style={styles.chipItem}
          >
            <Text style={styles.chipText}>{command}</Text>
          </PressableScale>
        ))}
      </View>

      <Surface style={styles.composer}>
        <TextField
          accessibilityLabel="Instrucción para el asistente"
          label="¿Qué necesitas?"
          multiline
          onChangeText={viewModel.setCommandText}
          onSubmitEditing={() => viewModel.sendCommand(viewModel.commandText)}
          placeholder="Ej.: ya tomé la metformina"
          returnKeyType="send"
          style={styles.input}
          value={viewModel.commandText}
        />
        {viewModel.pendingQuestion ? (
          <View accessibilityLiveRegion="polite" style={styles.question}>
            <Text style={styles.questionText}>{viewModel.pendingQuestion}</Text>
            <Button accessibilityLabel="Cancelar la pregunta" icon="close" onPress={viewModel.cancelPending} title="Cancelar" variant="secondary" />
          </View>
        ) : null}
        {viewModel.errorMessage ? <Notice>{viewModel.errorMessage}</Notice> : null}
        {viewModel.isProcessing ? <ThinkingIndicator /> : null}
        <Button accessibilityLabel="Enviar instrucción" icon="send" loading={viewModel.isProcessing} onPress={() => viewModel.sendCommand(viewModel.commandText)} size="lg" title="Enviar" />
        <View style={styles.row}>
          <PressableScale
            accessibilityLabel={viewModel.isSpeechEnabled ? "Silenciar respuestas habladas" : "Activar respuestas habladas"}
            accessibilityRole="switch"
            accessibilityState={{ checked: viewModel.isSpeechEnabled }}
            contentStyle={[styles.toggle, viewModel.isSpeechEnabled ? null : styles.toggleOff]}
            onPress={viewModel.toggleSpeech}
            style={styles.rowItem}
          >
            <Ionicons color={viewModel.isSpeechEnabled ? theme.colors.teal : theme.colors.ink} name={viewModel.isSpeechEnabled ? "volume-high" : "volume-mute"} size={theme.font(20)} />
            <Text style={[styles.toggleText, viewModel.isSpeechEnabled ? null : styles.toggleTextOff]}>{viewModel.isSpeechEnabled ? "Voz: activada" : "Voz: silenciada"}</Text>
          </PressableScale>
          <Button accessibilityLabel="Repetir la última respuesta" icon="refresh" onPress={viewModel.repeatLastResponse} style={styles.rowItem} title="Repetir" variant="secondary" />
        </View>
      </Surface>

      {viewModel.messages.length > 0 ? (
        <Section title="Conversación">
          <View accessibilityLiveRegion="polite" style={styles.history}>
            {[...viewModel.messages].reverse().map((message) => (
              <Animated.View
                entering={motion.enter}
                key={message.id}
                style={[
                  styles.message,
                  message.role === "user" ? styles.userMessage : [styles.assistantMessage, theme.surfaceBorder],
                  message.role === "assistant" && !message.success && !message.isQuestion ? styles.warningMessage : null
                ]}
              >
                <Text style={[styles.messageAuthor, message.role === "user" ? styles.userText : null]}>{message.role === "user" ? "Tú" : "MediVoz"}</Text>
                <Text style={[styles.messageText, message.role === "user" ? styles.userText : null]}>{message.text}</Text>
              </Animated.View>
            ))}
          </View>
        </Section>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  // Con letra grande una sugerencia larga ocupa el ancho de la pantalla y baja de línea.
  chipItem: { maxWidth: "100%" },
  chip: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.full, justifyContent: "center", minHeight: 48, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
  chipText: theme.type.label,
  composer: { gap: theme.spacing.md, padding: theme.spacing.mdl },
  input: { fontSize: theme.font(20), minHeight: 88, paddingVertical: theme.spacing.smd, textAlignVertical: "top" },
  thinking: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
  thinkingDot: { backgroundColor: theme.colors.coral, borderRadius: theme.radius.full, height: 12, width: 12 },
  thinkingText: { ...theme.type.subhead, flex: 1 },
  question: { backgroundColor: theme.colors.tealSoft, borderRadius: theme.radius.md, gap: theme.spacing.sm, padding: theme.spacing.md },
  questionText: { ...theme.type.label, color: theme.colors.teal },
  row: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  rowItem: { flexBasis: 132, flexGrow: 1 },
  toggle: {
    alignItems: "center",
    backgroundColor: theme.colors.tealSoft,
    borderColor: theme.isHighContrast ? theme.colors.teal : "transparent",
    borderRadius: theme.radius.full,
    borderWidth: 2,
    flexDirection: "row",
    gap: theme.spacing.sm,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm
  },
  toggleOff: { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.isHighContrast ? theme.colors.ink : "transparent" },
  toggleText: { ...theme.type.label, color: theme.colors.teal, flexShrink: 1 },
  toggleTextOff: { color: theme.colors.ink },
  history: { gap: theme.spacing.smd },
  message: { borderCurve: "continuous", borderRadius: theme.radius.md, gap: theme.spacing.xs, maxWidth: "90%", padding: theme.spacing.md },
  userMessage: { alignSelf: "flex-end", backgroundColor: theme.colors.ink, borderBottomRightRadius: theme.spacing.xs },
  assistantMessage: { alignSelf: "flex-start", backgroundColor: theme.colors.surface, borderBottomLeftRadius: theme.spacing.xs },
  warningMessage: { backgroundColor: theme.colors.coralSoft },
  messageAuthor: theme.type.caption,
  messageText: { ...theme.type.body, fontSize: theme.font(19), lineHeight: theme.font(27) },
  userText: { color: theme.colors.onInk }
}));
