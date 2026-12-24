import { useCallback, useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { setOfflineEnabled } from "../../api/offline";
import { Button, ConfirmButton } from "../../components/Button";
import { SegmentedControl, SwitchRow } from "../../components/Controls";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen, Surface } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { useProfile } from "../../profile/profileStore";
import { useSettings } from "../../settings/settingsStore";
import { makeStyles, useTheme } from "../../theme";
import { formatLongDate } from "../../utils/format";
import { useHardwareBack } from "../../utils/useHardwareBack";
import { qrTextOf, readableCode } from "./inviteCode";
import { chooseRemaining, createInvite, deleteProfile, getLinkedPhones, getProfiles, PRIVACY_URL, unlinkPhone } from "./profilesService";
import { QrCode } from "./QrCode";
import { ScanScreen } from "./ScanScreen";

const ROLE_LABELS = { patient: "Celular de la persona", caregiver: "Cuidador", family: "Familiar: solo mira" };
const POLL_MS = 4000;

const invitesFor = (person) => [
  { icon: "eye-outline", title: "Un familiar", description: `Ve cómo va ${person.name}. No cambia nada.`, profileId: person.id, role: "family" },
  { icon: "heart-outline", title: "Un cuidador", description: "Ve y cambia las medicinas.", profileId: person.id, role: "caregiver" },
  { icon: "person-outline", title: `El celular de ${person.name}`, description: "Recibe las alarmas y puede hablar con MediVoz.", profileId: person.id, role: "patient" },
  { icon: "phone-portrait-outline", title: "Otro celular mío", description: "Ve todo lo mismo que este.", profileId: null, role: null }
];

function InviteCode({ invite, onClose }) {
  const styles = useStyles();
  return (
    <Surface style={styles.group}>
      <Text accessibilityRole="header" style={styles.title}>{`Para conectar: ${invite.title}`}</Text>
      <Text style={styles.text}>En el otro celular abre MediVoz, toca «Conectar con otro celular» y apunta la cámara aquí.</Text>
      <QrCode accessibilityLabel="Código para conectar otro celular" text={qrTextOf(invite.code)} />
      <Text accessibilityLabel={`Código: ${invite.code.split("").join(" ")}`} selectable style={styles.code}>{readableCode(invite.code)}</Text>
      <Text style={styles.helper}>Sirve una sola vez, durante 15 minutos. Muéstraselo solo a quien quieras conectar.</Text>
      <Button accessibilityLabel="Cerrar el código" onPress={onClose} title="Cerrar" variant="secondary" />
    </Surface>
  );
}

/** «Mis datos y celulares»: quién ve los datos de cada persona, conectar otro celular y borrar todo. */
export function DataScreen({ onBack }) {
  const theme = useTheme();
  const styles = useStyles();
  const { profileId } = useProfile();
  const { offlineEnabled } = useSettings();
  const [selectedId, setSelectedId] = useState(profileId);
  const [people, setPeople] = useState([]);
  const [phones, setPhones] = useState(null);
  const [invite, setInvite] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const person = people.find((item) => item.id === selectedId);
  const canChange = Boolean(person) && person.role !== "family";
  useHardwareBack(isScanning, () => setIsScanning(false));

  // Al cambiar de persona, la respuesta de la anterior ya no cuenta: nunca se ofrecen sus celulares.
  const load = useCallback((isCurrent = () => true) => Promise.all([getProfiles(), getLinkedPhones(selectedId)]).then(([nextPeople, nextPhones]) => {
    if (isCurrent()) {
      setPeople(nextPeople);
      setPhones(nextPhones);
      setErrorMessage(null);
    }
  }).catch((error) => isCurrent() && setErrorMessage(error.message)), [selectedId]);

  useEffect(() => {
    let active = true;
    setPhones(null);
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  // Mientras se muestra el código, avisa apenas el otro celular se conecta.
  useEffect(() => {
    if (!invite) {
      return undefined;
    }
    let active = true;
    const timer = setInterval(async () => {
      const next = await getLinkedPhones(selectedId).catch(() => null);
      if (active && next && next.length > invite.phoneCount) {
        setPhones(next);
        setInvite(null);
        notifySuccess();
        showToast({ message: "Celular conectado", tone: "success" });
      }
    }, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [invite, selectedId]);

  const run = async (action) => {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      await action();
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setIsBusy(false);
    }
  };

  const show = (option) => run(async () => {
    const { code } = await createInvite(option.profileId, option.role);
    setInvite({ title: option.title, code, phoneCount: phones?.length ?? 0 });
  });

  const leave = async (message) => {
    showToast({ message });
    const [first] = await chooseRemaining();
    if (first) {
      setSelectedId(first.id);
    }
  };

  const remove = (phone) => run(async () => {
    await unlinkPhone(selectedId, phone.id);
    if (phone.is_this_device) {
      await leave(`Este celular ya no ve a ${person.name}`);
    } else {
      setPhones((current) => current.filter((item) => item.id !== phone.id));
      showToast({ message: "Celular desconectado" });
    }
  });

  const erase = () => run(async () => {
    await deleteProfile(selectedId);
    await leave(`Se borraron los datos de ${person.name}`);
  });

  if (isScanning) {
    return (
      <ScanScreen
        onBack={() => setIsScanning(false)}
        onDone={() => {
          setIsScanning(false);
          void load();
        }}
      />
    );
  }

  return (
    <Screen backLabel="Ajustes" hideSettings onBack={onBack} title="Mis datos y celulares">
      {errorMessage ? <Notice onRetry={person ? null : () => load()}>{errorMessage}</Notice> : null}
      {people.length > 1 ? (
        <SegmentedControl
          accessibilityLabel="De quién son los datos"
          onChange={(value) => {
            setInvite(null);
            setSelectedId(value);
          }}
          options={people.map((item) => ({ value: item.id, label: item.name }))}
          value={selectedId}
        />
      ) : null}

      {invite ? <InviteCode invite={invite} onClose={() => setInvite(null)} /> : null}

      {canChange && phones && !invite ? (
        <Surface style={styles.group}>
          <Text accessibilityRole="header" style={styles.title}>¿Qué celular quieres conectar?</Text>
          {invitesFor(person).map((option) => (
            <PressableScale accessibilityLabel={`Conectar: ${option.title}`} accessibilityRole="button" contentStyle={[styles.option, theme.surfaceBorder]} disabled={isBusy} key={option.icon} onPress={() => show(option)}>
              <Ionicons color={theme.colors.brand} name={option.icon} size={26} />
              <View style={styles.flex}>
                <Text style={styles.title}>{option.title}</Text>
                <Text style={styles.helper}>{option.description}</Text>
              </View>
              <Ionicons color={theme.colors.inkMuted} name="qr-code-outline" size={24} />
            </PressableScale>
          ))}
        </Surface>
      ) : null}

      {invite ? null : <Button accessibilityLabel="Leer el código de otro celular" icon="scan" onPress={() => setIsScanning(true)} title="Leer el código de otro celular" variant="inverse" />}

      {person && phones ? (
        <Surface style={styles.group}>
          <Text accessibilityRole="header" style={styles.title}>{`Celulares que ven a ${person.name}`}</Text>
          {phones.map((phone) => (
            <View key={phone.id} style={styles.phone}>
              <Text style={styles.text}>{phone.is_this_device ? `${ROLE_LABELS[phone.role]} (este celular)` : ROLE_LABELS[phone.role]}</Text>
              <Text style={styles.helper}>{`Conectado el ${formatLongDate(phone.linked_at)}`}</Text>
              {canChange || phone.is_this_device ? (
                <ConfirmButton
                  accessibilityLabel={phone.is_this_device ? "Desconectar este celular" : `Quitar: ${ROLE_LABELS[phone.role]}`}
                  confirmTitle="Sí, quitar"
                  disabled={isBusy}
                  icon="close-circle-outline"
                  onConfirm={() => remove(phone)}
                  title={phone.is_this_device ? "Desconectar este celular" : "Quitar"}
                />
              ) : null}
            </View>
          ))}
        </Surface>
      ) : null}

      <Surface style={styles.group}>
        <SwitchRow
          description={offlineEnabled ? "Las medicinas y las tomas quedan guardadas en este celular. Puedes verlas y registrar tomas sin conexión." : "En este celular no se guarda nada. Sin internet no verás las tomas."}
          label="Usar sin internet"
          onValueChange={setOfflineEnabled}
          value={offlineEnabled}
        />
      </Surface>

      <Surface style={styles.group}>
        <Button accessibilityLabel="Leer la política de privacidad" icon="document-text-outline" onPress={() => Linking.openURL(PRIVACY_URL)} title="Privacidad" variant="secondary" />
        {canChange ? (
          <>
            <Text style={styles.helper}>{`Borra para siempre las medicinas, las tomas, los síntomas y los datos médicos de ${person.name}, en todos los celulares.`}</Text>
            <ConfirmButton accessibilityLabel="Borrar todos los datos" confirmTitle={`Sí, borrar todo de ${person.name}`} disabled={isBusy} icon="trash-outline" onConfirm={erase} title="Borrar todos los datos" />
          </>
        ) : null}
      </Surface>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, gap: 2 },
  group: { boxShadow: theme.shadows.card, gap: theme.spacing.md },
  title: theme.type.bodyStrong,
  text: theme.type.body,
  helper: theme.type.subhead,
  code: { ...theme.type.display, letterSpacing: 2, textAlign: "center" },
  option: { alignItems: "center", backgroundColor: theme.colors.surfaceMuted, borderCurve: "continuous", borderRadius: theme.radius.sm, flexDirection: "row", gap: theme.spacing.smd, minHeight: 72, padding: theme.spacing.smd },
  phone: { borderTopColor: theme.colors.separator, borderTopWidth: 1, gap: theme.spacing.sm, paddingTop: theme.spacing.md }
}));
