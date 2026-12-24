import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../../components/Button";
import { PillArt } from "../../components/PillArt";
import { Notice } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { useProfile } from "../../profile/profileStore";
import { CONTENT_MAX_WIDTH, makeStyles, useTheme } from "../../theme";
import { currentTime, formatTime, kindOf } from "../../utils/format";
import { momentOf, momentPalette } from "../../utils/moments";
import { doseIdsOf } from "../notifications/alarmCall";
import { snoozeAlarm } from "../notifications/doseNotifications";
import { markReminderTaken } from "../reminders/remindersService";
import { VoiceOrb } from "./VoiceOrb";

const PROMPTS = {
  listening: "Te escucho. Di «ya me la tomé».",
  transcribing: "Entendiendo lo que dijiste...",
  thinking: "Pensando...",
  speaking: "Hablando..."
};

/** Hora de una toma: el color del momento del día, la medicina y dos botones grandes, además de la voz. */
export function AlarmView({ alarm, callState, inCall, level, errorMessage, onStop, onTalk, onDone }) {
  const theme = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { name } = useProfile();
  // La hora de la alarma no cambia mientras se responde.
  const [time] = useState(() => currentTime());
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const moment = momentOf(time);
  const palette = momentPalette(moment, theme.colors);
  const isNight = moment === "night";
  const strong = isNight ? { background: theme.colors.onInk, foreground: theme.colors.night } : { background: theme.colors.ink, foreground: theme.colors.onInk };
  const color = { color: palette.foreground };
  // La alarma de prueba de Ajustes no tiene toma: los botones solo la cierran.
  const doseIds = doseIdsOf(alarm);
  const isSample = doseIds.length === 0;
  const takenTitle = doseIds.length > 1 ? "Ya me las tomé" : "Ya me la tomé";
  const title = alarm.title ?? "Hora de tu medicina";

  const answer = (action, message) => async () => {
    onStop();
    setSaveError(null);
    setIsSaving(true);
    try {
      const done = isSample ? true : await action();
      notifySuccess();
      showToast(isSample ? { message: "Así sonará a la hora de cada toma" } : done === false ? { message: "Activa los avisos de MediVoz en los ajustes del celular" } : message);
      onDone();
    } catch (error) {
      setSaveError(error.message);
      setIsSaving(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.background, paddingBottom: Math.max(insets.bottom, theme.spacing.md), paddingTop: insets.top }]}>
      <StatusBar style={isNight ? "light" : "dark"} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.time, color]}>{formatTime(time)}</Text>
        {/* Durante la llamada el dibujo se encoge: el círculo de voz es lo que se mira. */}
        <View style={[styles.art, inCall ? styles.artSmall : null, { backgroundColor: palette.soft }]}>
          <PillArt size={inCall ? 64 : 132} unit={kindOf({ dose_label: alarm.body })} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, color]}>{`${name ? `${name}, es` : "Es"} ${title.charAt(0).toLowerCase()}${title.slice(1)}`}</Text>
        {alarm.body && doseIds.length < 2 ? <Text style={[styles.body, color]}>{alarm.body}</Text> : null}
        {doseIds.length > 1 ? (
          <View style={styles.list}>
            {alarm.body.split("\n").map((dose, index) => <Text key={index} style={[styles.listItem, color]}>{dose}</Text>)}
          </View>
        ) : null}
        {inCall ? (
          <View style={styles.voice}>
            <VoiceOrb color={palette.foreground} ink={palette.background} level={level} state={callState} />
            <Text accessibilityLiveRegion="polite" style={[styles.prompt, color]}>{PROMPTS[callState]}</Text>
          </View>
        ) : null}
        {saveError || errorMessage ? <Notice>{saveError ?? errorMessage}</Notice> : null}
      </ScrollView>
      <View style={styles.actions}>
        <Button accessibilityLabel={takenTitle} disabled={isSaving} icon="checkmark" onPress={answer(() => Promise.all(doseIds.map((id) => markReminderTaken(id))), { message: doseIds.length > 1 ? "Tomas registradas" : "Toma registrada", tone: "success" })} palette={strong} size="lg" title={isSaving ? "Guardando..." : takenTitle} />
        <Button accessibilityLabel="Recuérdame en 10 minutos" disabled={isSaving} onPress={answer(() => snoozeAlarm(alarm), { message: "Te aviso otra vez en 10 minutos" })} palette={{ background: palette.soft, foreground: palette.foreground }} size="lg" title="Recuérdame en 10 minutos" />
        {inCall ? null : <Button accessibilityLabel="Responder hablando" icon="mic" onPress={onTalk} palette={{ background: palette.soft, foreground: palette.foreground }} title="Responder hablando" />}
      </View>
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  screen: { flex: 1 },
  content: { alignItems: "center", alignSelf: "center", flexGrow: 1, gap: theme.spacing.md, justifyContent: "center", maxWidth: CONTENT_MAX_WIDTH, padding: theme.spacing.mdl, width: "100%" },
  time: theme.type.title,
  art: { alignItems: "center", borderRadius: theme.radius.full, height: 188, justifyContent: "center", width: 188 },
  artSmall: { height: 96, width: 96 },
  title: { ...theme.type.display, fontSize: theme.headingFont(34), lineHeight: theme.headingFont(41), textAlign: "center" },
  body: { ...theme.type.title, fontFamily: theme.fonts.regular, textAlign: "center" },
  list: { alignSelf: "stretch", gap: theme.spacing.smd },
  listItem: theme.type.bodyStrong,
  voice: { alignItems: "center", gap: theme.spacing.sm },
  prompt: { ...theme.type.bodyStrong, textAlign: "center" },
  actions: { alignSelf: "center", gap: theme.spacing.smd, maxWidth: CONTENT_MAX_WIDTH, paddingHorizontal: theme.spacing.mdl, width: "100%" }
}));
