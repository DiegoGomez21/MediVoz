import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { colors } from "../../theme/colors";
import { spacing } from "../../theme/spacing";
import { useVoiceAssistantViewModel } from "./useVoiceAssistantViewModel";

export function VoiceAssistantScreen() {
  const viewModel = useVoiceAssistantViewModel();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Text style={styles.kicker}>MediVoz</Text>
          <Text style={styles.title}>Asistente de voz</Text>
          <Text style={styles.description}>
            Dicta con el micrófono del teclado o escribe tu instrucción. MediVoz te responde en voz alta.
          </Text>
        </View>

        <View style={styles.suggestions}>
          {viewModel.suggestedCommands.map((command) => (
            <Pressable
              accessibilityLabel={`Usar sugerencia: ${command}`}
              accessibilityRole="button"
              disabled={viewModel.isProcessing}
              key={command}
              onPress={() => viewModel.sendCommand(command)}
              style={({ pressed }) => [styles.chip, pressed ? styles.buttonPressed : null]}
            >
              <Text style={styles.chipText}>{command}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.formCard}>
          <Text style={styles.fieldLabel}>¿Qué necesitas?</Text>
          <TextInput
            accessibilityLabel="Instrucción para el asistente"
            multiline
            onChangeText={viewModel.setCommandText}
            onSubmitEditing={() => viewModel.sendCommand(viewModel.commandText)}
            placeholder="Ej.: ya tomé la metformina"
            placeholderTextColor={colors.mutedText}
            returnKeyType="send"
            style={styles.input}
            value={viewModel.commandText}
          />
          {viewModel.errorMessage ? <Text accessibilityRole="alert" style={styles.errorText}>{viewModel.errorMessage}</Text> : null}
          <Pressable
            accessibilityLabel="Enviar instrucción"
            accessibilityRole="button"
            disabled={viewModel.isProcessing}
            onPress={() => viewModel.sendCommand(viewModel.commandText)}
            style={({ pressed }) => [styles.sendButton, pressed ? styles.buttonPressed : null, viewModel.isProcessing ? styles.buttonDisabled : null]}
          >
            {viewModel.isProcessing ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.sendButtonText}>Enviar</Text>}
          </Pressable>
          <View style={styles.row}>
            <Pressable
              accessibilityLabel={viewModel.isSpeechEnabled ? "Silenciar respuestas habladas" : "Activar respuestas habladas"}
              accessibilityRole="switch"
              accessibilityState={{ checked: viewModel.isSpeechEnabled }}
              onPress={viewModel.toggleSpeech}
              style={({ pressed }) => [styles.secondaryButton, pressed ? styles.buttonPressed : null]}
            >
              <Text style={styles.secondaryButtonText}>{viewModel.isSpeechEnabled ? "Voz: activada" : "Voz: silenciada"}</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Repetir la última respuesta"
              accessibilityRole="button"
              onPress={viewModel.repeatLastResponse}
              style={({ pressed }) => [styles.secondaryButton, pressed ? styles.buttonPressed : null]}
            >
              <Text style={styles.secondaryButtonText}>Repetir</Text>
            </Pressable>
          </View>
        </View>

        <View accessibilityLiveRegion="polite" style={styles.history}>
          {[...viewModel.messages].reverse().map((message) => (
            <View
              key={message.id}
              style={[
                styles.message,
                message.role === "user" ? styles.userMessage : styles.assistantMessage,
                message.role === "assistant" && !message.success ? styles.warningMessage : null
              ]}
            >
              <Text style={styles.messageAuthor}>{message.role === "user" ? "Tú" : "MediVoz"}</Text>
              <Text style={styles.messageText}>{message.text}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  container: { gap: spacing.lg, padding: spacing.xl },
  hero: { gap: spacing.sm },
  kicker: { color: colors.primary, fontSize: 18, fontWeight: "700", letterSpacing: 0.5 },
  title: { color: colors.text, fontSize: 34, fontWeight: "800", lineHeight: 40 },
  description: { color: colors.mutedText, fontSize: 18, lineHeight: 27 },
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { borderColor: colors.primary, borderRadius: 24, borderWidth: 1, justifyContent: "center", minHeight: 48, paddingHorizontal: spacing.md },
  chipText: { color: colors.primary, fontSize: 16, fontWeight: "700" },
  formCard: { backgroundColor: colors.onPrimary, borderColor: colors.primary, borderRadius: 20, borderWidth: 1, gap: spacing.sm, padding: spacing.lg },
  fieldLabel: { color: colors.text, fontSize: 18, fontWeight: "800" },
  input: { borderColor: colors.mutedText, borderRadius: 12, borderWidth: 1, color: colors.text, fontSize: 20, minHeight: 72, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, textAlignVertical: "top" },
  errorText: { color: colors.danger, fontSize: 16, fontWeight: "700" },
  sendButton: { alignItems: "center", backgroundColor: colors.primary, borderRadius: 16, justifyContent: "center", minHeight: 56 },
  sendButtonText: { color: colors.onPrimary, fontSize: 19, fontWeight: "800" },
  row: { flexDirection: "row", gap: spacing.sm },
  secondaryButton: { alignItems: "center", borderColor: colors.primary, borderRadius: 14, borderWidth: 1, flex: 1, justifyContent: "center", minHeight: 48 },
  secondaryButtonText: { color: colors.primary, fontSize: 16, fontWeight: "800" },
  history: { gap: spacing.md },
  message: { borderRadius: 16, gap: 4, padding: spacing.md },
  userMessage: { alignSelf: "flex-end", backgroundColor: colors.onPrimary, borderColor: colors.mutedText, borderWidth: 1, maxWidth: "90%" },
  assistantMessage: { alignSelf: "flex-start", backgroundColor: colors.successBackground, maxWidth: "95%" },
  warningMessage: { backgroundColor: colors.warningBackground },
  messageAuthor: { color: colors.mutedText, fontSize: 14, fontWeight: "800" },
  messageText: { color: colors.text, fontSize: 19, lineHeight: 27 },
  buttonPressed: { opacity: 0.8 },
  buttonDisabled: { opacity: 0.6 }
});
