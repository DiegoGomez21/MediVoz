import { useEffect, useRef } from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated from "react-native-reanimated";

import { Button } from "../../components/Button";
import { PressableScale } from "../../components/PressableScale";
import { Screen, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { makeStyles, useTheme } from "../../theme";
import { useMotion } from "../../theme/motion";
import { useVoiceAssistantViewModel } from "./useVoiceAssistantViewModel";

// Latido de "pensando" y "transcribiendo": solo cambia la opacidad.
// Es un objeto de estilo directo (no pasa por makeStyles) porque las animaciones CSS
// de Reanimated no son válidas en la hoja de estilos de react-native-web.
const PULSE_STYLE = {
  animationDirection: "alternate",
  animationDuration: "700ms",
  animationIterationCount: "infinite",
  animationName: { from: { opacity: 0.35 }, to: { opacity: 1 } },
  animationTimingFunction: "ease-in-out"
};

// Alturas relativas de las barras: el centro sube más, como un ecualizador.
const BAR_SHAPE = [0.45, 0.75, 1, 0.75, 0.45];

function formatSeconds(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function Pulse({ children, style }) {
  const theme = useTheme();
  return <Animated.View style={[style, theme.motionLevel === "full" ? PULSE_STYLE : null]}>{children}</Animated.View>;
}

// Texto, icono y aviso de cada etapa de la llamada.
const CALL_STATES = {
  listening: { label: "Te escucho...", icon: "mic" },
  transcribing: { label: "Entendiendo lo que dijiste...", icon: "ellipsis-horizontal" },
  thinking: { label: "Pensando...", icon: "ellipsis-horizontal" },
  speaking: { label: "Hablando...", icon: "volume-high" }
};

// Llamada en vivo: con el micrófono abierto el círculo crece y las barras suben con la voz.
function CallPanel({ state, level, seconds, onSend, onEnd }) {
  const theme = useTheme();
  const styles = useStyles();
  const { label, icon } = CALL_STATES[state];
  const isListening = state === "listening";
  const isAnimated = theme.motionLevel !== "none";

  return (
    <Surface style={styles.listening}>
      <View accessibilityLabel={`MediVoz: ${label}`} accessibilityLiveRegion="polite" accessibilityRole="image" style={styles.listeningVisual}>
        <View style={[styles.halo, isAnimated ? { transform: [{ scale: 1 + level * 0.45 }] } : null]} />
        <Pulse style={styles.micCircle}>
          <Ionicons color={theme.colors.onInk} name={icon} size={theme.font(34)} />
        </Pulse>
      </View>
      <View style={styles.bars}>
        {BAR_SHAPE.map((shape, index) => (
          <View key={index} style={[styles.bar, { height: 8 + (isAnimated ? Math.round(level * 44 * shape) : 0) }]} />
        ))}
      </View>
      <Text accessibilityLiveRegion="polite" style={styles.listeningTitle}>{label}</Text>
      {isListening ? <Text style={styles.listeningHint}>{level > 0.05 ? "Cuando termines de hablar, te respondo." : "Habla cerca del teléfono."} {formatSeconds(seconds)}</Text> : null}
      <Button accessibilityLabel="Terminar la conversación" icon="call" onPress={onEnd} size="lg" title="Terminar" />
      {isListening ? <Button accessibilityLabel="Enviar ya" icon="send" onPress={onSend} title="Enviar ya" variant="secondary" /> : null}
    </Surface>
  );
}

function Bubble({ message, children }) {
  const theme = useTheme();
  const styles = useStyles();
  const motion = useMotion();
  const isUser = message.role === "user";
  const isWarning = message.role === "assistant" && !message.success && !message.isQuestion;

  return (
    <Animated.View
      entering={motion.enter}
      style={[
        styles.message,
        isUser ? styles.userMessage : [styles.assistantMessage, theme.surfaceBorder],
        message.isQuestion ? styles.questionMessage : null,
        isWarning ? styles.warningMessage : null
      ]}
    >
      <View style={styles.messageHeader}>
        <Ionicons
          color={isUser ? theme.colors.onInk : theme.colors.teal}
          name={isUser ? (message.viaVoice || message.isTranscribing ? "mic" : "person") : message.isQuestion ? "help-circle" : "medkit"}
          size={theme.font(16)}
        />
        <Text style={[styles.messageAuthor, isUser ? styles.userText : null]}>{isUser ? "Tú" : message.isQuestion ? "MediVoz pregunta" : "MediVoz"}</Text>
      </View>
      {message.isTranscribing ? (
        <Pulse>
          <Text style={[styles.messageText, styles.userText]}>{message.text}</Text>
        </Pulse>
      ) : (
        <Text style={[styles.messageText, isUser ? styles.userText : null]}>{message.text}</Text>
      )}
      {children}
    </Animated.View>
  );
}

// `startRequest` lo pide el botón central "Hablar" (true) o una alarma ({ text }): se atiende una sola vez y se avisa con `onStartHandled`.
export function VoiceAssistantScreen({ startRequest = false, onStartHandled }) {
  const viewModel = useVoiceAssistantViewModel();
  const theme = useTheme();
  const styles = useStyles();
  const scrollRef = useRef(null);
  const lastQuestionId = viewModel.pendingQuestion ? [...viewModel.messages].reverse().find((message) => message.isQuestion)?.id : null;
  const isBusy = viewModel.isProcessing || viewModel.isTranscribing;

  const { startConversation } = viewModel;
  useEffect(() => {
    if (startRequest) {
      onStartHandled?.();
      startConversation(startRequest === true ? undefined : startRequest);
    }
  }, [onStartHandled, startConversation, startRequest]);

  // Como en un chat, lo último siempre queda a la vista.
  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [viewModel.messages.length, viewModel.inCall, viewModel.callState, viewModel.isProcessing, viewModel.errorMessage]);

  return (
    <Screen description="Toca el micrófono y dime qué necesitas. Te respondo aquí y en voz alta." scrollRef={scrollRef} title="Habla con MediVoz">
      <View accessibilityLiveRegion="polite" style={styles.chat}>
        <View style={[styles.message, styles.assistantMessage, theme.surfaceBorder]}>
          <View style={styles.messageHeader}>
            <Ionicons color={theme.colors.teal} name="medkit" size={theme.font(16)} />
            <Text style={styles.messageAuthor}>MediVoz</Text>
          </View>
          <Text style={styles.messageText}>Hola. Puedes decirme, por ejemplo, "ya me tomé la metformina" o "¿qué me toca ahora?".</Text>
        </View>

        {viewModel.messages.length === 0 ? (
          <View style={styles.suggestions}>
            {viewModel.suggestedCommands.map((command) => (
              <PressableScale
                accessibilityLabel={`Usar sugerencia: ${command}`}
                accessibilityRole="button"
                contentStyle={[styles.chip, theme.surfaceBorder]}
                disabled={isBusy}
                key={command}
                onPress={() => viewModel.sendCommand(command)}
                style={styles.chipItem}
              >
                <Text style={styles.chipText}>{command}</Text>
              </PressableScale>
            ))}
          </View>
        ) : null}

        {viewModel.messages.map((message) => (
          <Bubble key={message.id} message={message}>
            {message.id === lastQuestionId ? (
              <Button accessibilityLabel="Cancelar la pregunta" icon="close" onPress={viewModel.cancelPending} title="Cancelar pregunta" variant="secondary" />
            ) : null}
          </Bubble>
        ))}

        {viewModel.isProcessing && !viewModel.inCall ? (
          <Pulse style={[styles.message, styles.assistantMessage, styles.thinking, theme.surfaceBorder]}>
            <Ionicons color={theme.colors.teal} name="ellipsis-horizontal" size={theme.font(22)} />
            <Text style={styles.thinkingText}>MediVoz está pensando...</Text>
          </Pulse>
        ) : null}

        {viewModel.errorMessage ? (
          <View accessibilityRole="alert" style={[styles.message, styles.assistantMessage, styles.warningMessage]}>
            <View style={styles.messageHeader}>
              <Ionicons color={theme.colors.coral} name="alert-circle" size={theme.font(16)} />
              <Text style={styles.messageAuthor}>MediVoz</Text>
            </View>
            <Text style={styles.messageText}>{viewModel.errorMessage}</Text>
          </View>
        ) : null}
      </View>

      {viewModel.inCall ? (
        <CallPanel level={viewModel.audioLevel} onEnd={viewModel.endConversation} onSend={viewModel.sendNow} seconds={viewModel.listeningSeconds} state={viewModel.callState} />
      ) : (
        <Surface style={styles.composer}>
          <Button
            accessibilityLabel="Hablar con MediVoz"
            disabled={isBusy}
            icon="mic"
            onPress={viewModel.startConversation}
            size="lg"
            title="Hablar"
          />
          <View style={styles.typeRow}>
            <TextField
              accessibilityLabel="Instrucción para el asistente"
              label="O escribe tu instrucción"
              onChangeText={viewModel.setCommandText}
              onSubmitEditing={() => viewModel.sendCommand(viewModel.commandText)}
              placeholder="Ej.: ya tomé la metformina"
              returnKeyType="send"
              style={styles.input}
              value={viewModel.commandText}
            />
            <Button accessibilityLabel="Enviar instrucción" icon="send" loading={viewModel.isProcessing} onPress={() => viewModel.sendCommand(viewModel.commandText)} title="Enviar" variant="secondary" />
          </View>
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
      )}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  chat: { gap: theme.spacing.smd },
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  // Con letra grande una sugerencia larga ocupa el ancho de la pantalla y baja de línea.
  chipItem: { maxWidth: "100%" },
  chip: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.full, justifyContent: "center", minHeight: 48, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
  chipText: theme.type.label,
  message: { borderCurve: "continuous", borderRadius: theme.radius.md, gap: theme.spacing.xs, maxWidth: "88%", padding: theme.spacing.md },
  messageHeader: { alignItems: "center", flexDirection: "row", gap: theme.spacing.xs },
  userMessage: { alignSelf: "flex-end", backgroundColor: theme.colors.ink, borderBottomRightRadius: theme.spacing.xs },
  assistantMessage: { alignSelf: "flex-start", backgroundColor: theme.colors.surface, borderBottomLeftRadius: theme.spacing.xs },
  questionMessage: { backgroundColor: theme.colors.tealSoft, gap: theme.spacing.sm },
  warningMessage: { backgroundColor: theme.colors.coralSoft },
  messageAuthor: theme.type.caption,
  messageText: { ...theme.type.body, fontSize: theme.font(16), lineHeight: theme.font(23) },
  userText: { color: theme.colors.onInk },
  thinking: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
  thinkingText: { ...theme.type.subhead, flexShrink: 1 },
  listening: { alignItems: "stretch", gap: theme.spacing.md, padding: theme.spacing.mdl },
  listeningVisual: { alignItems: "center", alignSelf: "center", height: 132, justifyContent: "center", width: 132 },
  halo: { backgroundColor: theme.colors.tealSoft, borderRadius: theme.radius.full, height: 112, position: "absolute", width: 112 },
  micCircle: { alignItems: "center", backgroundColor: theme.colors.teal, borderRadius: theme.radius.full, height: 72, justifyContent: "center", width: 72 },
  bars: { alignItems: "center", alignSelf: "center", flexDirection: "row", gap: theme.spacing.sm, height: 56 },
  bar: { backgroundColor: theme.colors.teal, borderRadius: theme.radius.full, width: 10 },
  listeningTitle: { ...theme.type.label, fontSize: theme.font(18), textAlign: "center" },
  listeningHint: { ...theme.type.subhead, textAlign: "center" },
  composer: { gap: theme.spacing.md, padding: theme.spacing.mdl },
  typeRow: { gap: theme.spacing.sm },
  input: { fontSize: theme.font(16), minHeight: 48, paddingVertical: theme.spacing.smd },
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
  toggleTextOff: { color: theme.colors.ink }
}));
