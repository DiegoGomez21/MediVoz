import { useState } from "react";
import { Linking, Text } from "react-native";

import { Button } from "../../components/Button";
import { Notice } from "../../components/Screen";
import { makeStyles } from "../../theme";
import { canSnooze, scheduleTestAlert, TEST_ALERT_SECONDS } from "../notifications/doseNotifications";

/** Programa una alarma de verdad para comprobar que suena con la pantalla apagada. */
export function LockedAlarmTest() {
  const styles = useStyles();
  const [result, setResult] = useState(null);

  // La versión web no tiene alarmas.
  if (!canSnooze()) return null;

  const test = async () => setResult((await scheduleTestAlert().catch(() => false)) ? "scheduled" : "denied");

  return (
    <>
      <Button accessibilityLabel="Probar con el celular bloqueado" icon="lock-closed-outline" onPress={test} title="Probar con el celular bloqueado" variant="secondary" />
      {result === "scheduled" ? (
        <>
          <Notice tone="info">{`Bloquea el celular ya. La alarma suena en ${TEST_ALERT_SECONDS} segundos.`}</Notice>
          <Text style={styles.helper}>¿No sonó? Abre los ajustes del celular, permite las notificaciones y quita el ahorro de batería a MediVoz. En Xiaomi o Redmi activa también «Inicio automático».</Text>
        </>
      ) : null}
      {result === "denied" ? <Notice>MediVoz no tiene permiso para avisarte. Activa las notificaciones en los ajustes del celular.</Notice> : null}
      {result ? <Button accessibilityLabel="Abrir los ajustes del celular" icon="settings-outline" onPress={() => Linking.openSettings()} title="Abrir los ajustes del celular" variant="secondary" /> : null}
    </>
  );
}

const useStyles = makeStyles((theme) => ({ helper: theme.type.subhead }));
