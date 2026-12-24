import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { StatusBar } from "expo-status-bar";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../../components/Button";
import { PressableScale } from "../../components/PressableScale";
import { Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { CONTENT_MAX_WIDTH, makeStyles, useTheme } from "../../theme";
import { useMotion } from "../../theme/motion";
import { AlarmView } from "./AlarmView";
import { useVoiceAssistantViewModel } from "./useVoiceAssistantViewModel";
import { Pulse } from "./Pulse";
import { VoiceOrb } from "./VoiceOrb";

const GREETING = "Hola. Puedes decirme, por ejemplo, «ya me tomé la metformina» o «¿qué me toca ahora?».";

const CALL_LABELS = {
  connecting: "Conectando tu micrófono...",
  listening: "Te escucho",
  transcribing: "Entendiendo lo que dijiste...",
  thinking: "Pensando...",
  speaking: "Hablando..."
};

// Lo que el servidor confirmó que guardó, no lo que el asistente dice que hizo.
const DONE_LABELS = {
  registrar_toma: "Toma registrada",
  omitir_toma: "Toma omitida",
  deshacer_toma: "Toma corregida",
  actualizar_inventario: "Cantidad actualizada",
  crear_medicamento: "Medicina agregada",
  crear_recordatorio: "Hora agregada",
  cambiar_horario: "Horario actualizado",
  cambiar_medicamento: "Medicina corregida",
  eliminar_medicamento: "Medicina borrada",
  registrar_sintoma: "Síntoma anotado",
  posponer_alarma: "Te aviso en 10 minutos"
};

function HeaderButton({ icon, accessibilityLabel, ...props }) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityLabel={accessibilityLabel} accessibilityRole="button" contentStyle={styles.headerButton} {...props}>
      <Ionicons color={theme.colors.onInk} name={icon} size={24} />
    </PressableScale>
  );
}

// Lo que dice la persona va en una burbuja; lo que dice MediVoz, en texto grande sobre el azul.
function Message({ message, isLast, children }) {
  const theme = useTheme();
  const styles = useStyles();
  const motion = useMotion();
  const isUser = message.role === "user";
  const isWarning = !isUser && !message.success && !message.isQuestion;

  return (
    <Animated.View entering={motion.enter} style={isUser ? styles.userMessage : isWarning ? styles.warning : styles.assistantMessage}>
      {isWarning ? <Ionicons color={theme.colors.alert} name="alert-circle" size={22} /> : null}
      {message.isTranscribing ? (
        <Pulse><Text style={styles.userText}>{message.text}</Text></Pulse>
      ) : (
        <Text style={isUser ? styles.userText : isWarning ? styles.warningText : [styles.assistantText, isLast ? styles.assistantLast : null]}>{message.text}</Text>
      )}
      {(message.actions ?? []).filter((action) => DONE_LABELS[action]).map((action) => (
        <View key={action} style={styles.done}>
          <Ionicons color={theme.colors.brand} name="checkmark-circle" size={22} />
          <Text style={styles.doneText}>{DONE_LABELS[action]}</Text>
        </View>
      ))}
      {children}
    </Animated.View>
  );
}

function CallPanel({ state, level, onSend, onInterrupt, onWrite, onEnd }) {
  const theme = useTheme();
  const styles = useStyles();
  const motion = useMotion();
  const isListening = state === "listening";
  const quiet = { background: theme.colors.brand, foreground: theme.colors.onInk };

  return (
    <>
      <VoiceOrb color={theme.colors.onInk} ink={theme.colors.brandDeep} level={level} state={state} />
      <View accessibilityLiveRegion="polite">
        <Animated.Text entering={motion.fade} key={state} style={styles.panelTitle}>{CALL_LABELS[state]}</Animated.Text>
      </View>
      <View style={styles.row}>
        {isListening ? <Button accessibilityLabel="Ya terminé" icon="send" onPress={onSend} palette={quiet} style={styles.rowItem} title="Ya terminé" /> : null}
        {state === "speaking" ? <Button accessibilityLabel="Interrumpir y hablar" icon="mic" onPress={onInterrupt} palette={quiet} style={styles.rowItem} title="Interrumpir" /> : null}
        <Button accessibilityLabel="Escribir" icon="create-outline" onPress={onWrite} palette={quiet} style={styles.rowItem} title="Escribir" />
      </View>
      <Button accessibilityLabel="Terminar la conversación" onPress={onEnd} size="lg" title="Terminar" variant="inverse" />
    </>
  );
}

function WritePanel({ viewModel, isBusy, isWriting, onWrite }) {
  const theme = useTheme();
  const styles = useStyles();

  return (
    <>
      {isWriting ? (
        <Surface style={styles.writeBox}>
          <TextField
            accessibilityLabel="Instrucción para el asistente"
            label="Escríbele a MediVoz"
            onChangeText={viewModel.setCommandText}
            onSubmitEditing={() => viewModel.sendCommand(viewModel.commandText)}
            placeholder="Ej. Ya me tomé la metformina"
            returnKeyType="send"
            value={viewModel.commandText}
          />
          <Button accessibilityLabel="Enviar instrucción" icon="send" loading={viewModel.isProcessing} onPress={() => viewModel.sendCommand(viewModel.commandText)} title="Enviar" />
        </Surface>
      ) : null}
      <Button accessibilityLabel="Hablar con MediVoz" disabled={isBusy} icon="mic" onPress={() => viewModel.startConversation()} size="lg" title="Hablar" variant="inverse" />
      {isWriting ? null : <Button accessibilityLabel="Escribir" icon="create-outline" onPress={onWrite} palette={{ background: theme.colors.brand, foreground: theme.colors.onInk }} title="Escribir" />}
    </>
  );
}

// `startRequest` lo pide el botón central "Hablar" (true) o una alarma ({ text }): se atiende una sola vez y se avisa con `onStartHandled`.
export function VoiceAssistantScreen({ startRequest = false, onStartHandled, onBack }) {
  const viewModel = useVoiceAssistantViewModel();
  const theme = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const [isWriting, setIsWriting] = useState(false);
  // Alarma en pantalla y cuántos mensajes había al llegar: cuando la persona responde hablando, sigue la conversación.
  const [alarm, setAlarm] = useState(null);
  const { messages, startConversation } = viewModel;
  const messageCount = useRef(0);
  messageCount.current = messages.length;
  const lastQuestionId = viewModel.pendingQuestion ? [...messages].reverse().find((message) => message.isQuestion)?.id : null;
  const lastMessageId = messages[messages.length - 1]?.id;
  const isBusy = viewModel.isProcessing || viewModel.isTranscribing;

  useEffect(() => {
    if (startRequest) {
      onStartHandled?.();
      const isAlarm = startRequest !== true;
      setAlarm(isAlarm ? { ...startRequest, from: messageCount.current } : null);
      startConversation(isAlarm ? startRequest : undefined);
    }
  }, [onStartHandled, startConversation, startRequest]);

  // Como en un chat, lo último siempre queda a la vista.
  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [messages.length, viewModel.inCall, viewModel.callState, viewModel.isProcessing, viewModel.errorMessage, isWriting]);

  if (alarm && !messages.slice(alarm.from).some((message) => message.role === "user" && !message.isTranscribing)) {
    return (
      <AlarmView
        alarm={alarm}
        callState={viewModel.callState}
        errorMessage={viewModel.errorMessage}
        inCall={viewModel.inCall}
        level={viewModel.audioLevel}
        onDone={onBack}
        onStop={viewModel.endConversation}
        onTalk={() => startConversation({ ...alarm, text: undefined })}
      />
    );
  }

  const write = () => {
    viewModel.endConversation();
    setIsWriting(true);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <PressableScale accessibilityLabel="Volver" accessibilityRole="button" contentStyle={styles.back} onPress={onBack}>
          <Ionicons color={theme.colors.onInk} name="chevron-back" size={24} />
          <Text style={styles.backText}>Hoy</Text>
        </PressableScale>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{viewModel.inCall ? "Hablando con MediVoz" : "MediVoz"}</Text>
        {!viewModel.inCall && messages.length > 0 ? <HeaderButton accessibilityLabel="Repetir la última respuesta" icon="refresh" onPress={viewModel.repeatLastResponse} /> : null}
        <HeaderButton
          accessibilityLabel={viewModel.isSpeechEnabled ? "Silenciar respuestas habladas" : "Activar respuestas habladas"}
          icon={viewModel.isSpeechEnabled ? "volume-high" : "volume-mute"}
          onPress={viewModel.toggleSpeech}
        />
      </View>

      <ScrollView contentContainerStyle={styles.chat} keyboardShouldPersistTaps="handled" ref={scrollRef} style={styles.flex}>
        <View accessibilityLiveRegion="polite" style={styles.messages}>
          {messages.length === 0 ? (
            <>
              <Text style={[styles.assistantText, styles.assistantLast]}>{GREETING}</Text>
              <View style={styles.suggestions}>
                {viewModel.suggestedCommands.map((command) => (
                  <PressableScale
                    accessibilityLabel={`Usar sugerencia: ${command}`}
                    accessibilityRole="button"
                    contentStyle={styles.chip}
                    disabled={isBusy || viewModel.inCall}
                    key={command}
                    onPress={() => viewModel.sendCommand(command)}
                    style={styles.chipItem}
                  >
                    <Text style={styles.chipText}>{command}</Text>
                  </PressableScale>
                ))}
              </View>
            </>
          ) : null}

          {messages.map((message) => (
            <Message isLast={message.id === lastMessageId} key={message.id} message={message}>
              {message.id === lastQuestionId ? <Button accessibilityLabel="Cancelar la pregunta" icon="close" onPress={viewModel.cancelPending} title="Cancelar pregunta" variant="inverse" /> : null}
            </Message>
          ))}

          {viewModel.isProcessing && !viewModel.inCall ? <Pulse><Text style={styles.assistantText}>Pensando...</Text></Pulse> : null}

          {viewModel.errorMessage ? (
            <View accessibilityRole="alert" style={styles.warning}>
              <Ionicons color={theme.colors.alert} name="alert-circle" size={22} />
              <Text style={styles.warningText}>{viewModel.errorMessage}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.panel, { paddingBottom: Math.max(insets.bottom, theme.spacing.mdl) }]}>
        <View style={styles.panelContent}>
          {viewModel.inCall ? (
            <CallPanel level={viewModel.audioLevel} onEnd={viewModel.endConversation} onInterrupt={viewModel.interrupt} onSend={viewModel.sendNow} onWrite={write} state={viewModel.callState} />
          ) : (
            <WritePanel isBusy={isBusy} isWriting={isWriting} onWrite={() => setIsWriting(true)} viewModel={viewModel} />
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((theme) => {
  const onBlue = { color: theme.colors.onInk };
  return {
    flex: { flex: 1 },
    screen: { backgroundColor: theme.isDark ? theme.colors.canvas : theme.colors.brand, flex: 1 },
    header: { alignItems: "center", alignSelf: "center", flexDirection: "row", gap: theme.spacing.sm, maxWidth: CONTENT_MAX_WIDTH, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm, width: "100%" },
    headerButton: { alignItems: "center", backgroundColor: theme.colors.brandDeep, borderRadius: theme.radius.full, height: 48, justifyContent: "center", width: 48 },
    back: { alignItems: "center", flexDirection: "row", gap: theme.spacing.xs, minHeight: 48, paddingRight: theme.spacing.sm },
    backText: { ...theme.type.body, ...onBlue, fontFamily: theme.fonts.semibold },
    title: { ...theme.type.bodyStrong, ...onBlue, flex: 1, textAlign: "center" },
    chat: { alignSelf: "center", flexGrow: 1, justifyContent: "flex-end", maxWidth: CONTENT_MAX_WIDTH, padding: theme.spacing.mdl, width: "100%" },
    messages: { gap: theme.spacing.mdl },
    suggestions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
    // Con letra grande una sugerencia larga ocupa el ancho de la pantalla y baja de línea.
    chipItem: { maxWidth: "100%" },
    chip: { backgroundColor: theme.colors.brandDeep, borderRadius: theme.radius.sm, justifyContent: "center", minHeight: 48, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
    chipText: { ...theme.type.label, ...onBlue },
    userMessage: { alignSelf: "flex-end", backgroundColor: theme.colors.surface, borderBottomRightRadius: theme.spacing.xs, borderCurve: "continuous", borderRadius: theme.radius.md, maxWidth: "88%", paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.smd },
    userText: theme.type.body,
    assistantMessage: { gap: theme.spacing.smd },
    assistantText: { ...theme.type.body, ...onBlue },
    assistantLast: { fontFamily: theme.fonts.semibold, fontSize: theme.headingFont(24), lineHeight: theme.headingFont(32) },
    done: { alignItems: "center", alignSelf: "flex-start", backgroundColor: theme.colors.brandSoft, borderRadius: theme.radius.full, flexDirection: "row", gap: theme.spacing.xs, paddingHorizontal: theme.spacing.smd, paddingVertical: theme.spacing.xs },
    doneText: { ...theme.type.label, color: theme.colors.brandDeep },
    warning: { alignItems: "center", backgroundColor: theme.colors.alertSoft, borderCurve: "continuous", borderRadius: theme.radius.md, flexDirection: "row", gap: theme.spacing.sm, padding: theme.spacing.md },
    warningText: { ...theme.type.bodyStrong, color: theme.colors.alert, flex: 1 },
    panel: { backgroundColor: theme.colors.brandDeep, borderCurve: "continuous", borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg, paddingHorizontal: theme.spacing.mdl, paddingTop: theme.spacing.mdl },
    panelContent: { alignSelf: "center", gap: theme.spacing.smd, maxWidth: CONTENT_MAX_WIDTH, width: "100%" },
    panelTitle: { ...theme.type.title, ...onBlue, textAlign: "center" },
    row: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
    rowItem: { flexBasis: 130, flexGrow: 1 },
    writeBox: { gap: theme.spacing.smd }
  };
});
