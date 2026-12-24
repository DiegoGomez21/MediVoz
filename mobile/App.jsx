import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Keyboard, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "@expo-google-fonts/wix-madefor-text/useFonts";
import { WixMadeforText_400Regular } from "@expo-google-fonts/wix-madefor-text/400Regular";
import { WixMadeforText_600SemiBold } from "@expo-google-fonts/wix-madefor-text/600SemiBold";
import { WixMadeforText_700Bold } from "@expo-google-fonts/wix-madefor-text/700Bold";
import { initialWindowMetrics, SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { ToastHost } from "./src/components/Toast";
import { CaregiverScreen } from "./src/features/home/CaregiverScreen";
import { HomeScreen } from "./src/features/home/HomeScreen";
import { MedicationsScreen } from "./src/features/medications/MedicationsScreen";
import { onAlarmCall } from "./src/features/notifications/alarmCall";
import { startDoseNotifications } from "./src/features/notifications/doseNotifications";
import { OwnProfileScreen } from "./src/features/profiles/OwnProfileScreen";
import { ProfileScreen } from "./src/features/profiles/ProfileScreen";
import { ConsentScreen } from "./src/features/settings/ConsentScreen";
import { SettingsScreen } from "./src/features/settings/SettingsScreen";
import { HealthScreen } from "./src/features/symptoms/HealthScreen";
import { discardOldRecordings, prepareSound } from "./src/features/voice/voiceService";
import { VoiceAssistantScreen } from "./src/features/voice/VoiceAssistantScreen";
import { ScreenActionsProvider } from "./src/navigation/ScreenActions";
import { TabBar } from "./src/navigation/TabBar";
import { isReadOnly, loadProfile, setProfile, useProfile } from "./src/profile/profileStore";
import { CONSENT_VERSION, loadSettings, useSettings } from "./src/settings/settingsStore";
import { palettes, TAB_BAR_CLEARANCE, useTheme } from "./src/theme";

// La pantalla de inicio de Android se queda hasta que hay letra y ajustes: sin parpadeo en blanco.
SplashScreen.preventAutoHideAsync().catch(() => {});

const HOME_TAB = { key: "home", label: "Hoy", icon: "today", accessibilityLabel: "Abrir hoy" };
const MEDICATIONS_TAB = { key: "medications", label: "Medicinas", icon: "medkit", accessibilityLabel: "Abrir medicinas" };

const VOICE_TAB = { key: "voice", label: "Hablar", accessibilityLabel: "Abrir asistente de voz" };
const HOME = "home";
const MEDICATIONS = "medications";
const VOICE = "voice";
// El día de una sola persona, abierto desde el inicio del cuidador.
const PERSON = "person";
const SETTINGS = "settings";
// Síntomas y datos médicos de la persona elegida; "own" crea la persona del propio cuidador.
const HEALTH = "health";
const OWN = "own";
// "profile" pregunta quién usa el celular; "people" solo cambia la persona atendida.
const PROFILE = "profile";
const PEOPLE = "people";

// En pruebas no hay medición nativa del área segura; se parte de insets en cero.
const FALLBACK_METRICS = { frame: { x: 0, y: 0, width: 0, height: 0 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const showSubscription = Keyboard.addListener("keyboardDidShow", () => setVisible(true));
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => setVisible(false));
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  return visible;
}

function AppContent() {
  const [activeSection, setActiveSection] = useState(HOME);
  // Medicina que se abre desde Hoy: un id, "new" o null para la lista.
  const [medicationView, setMedicationView] = useState(null);
  // Cambia con cada visita: tocar "Medicinas" dentro de una medicina vuelve a la lista.
  const [medicationVisit, setMedicationVisit] = useState(0);
  const sectionBeforeSettings = useRef(HOME);
  // El botón central "Hablar" abre la pantalla de voz y pide iniciar la llamada una sola vez.
  const [voiceStartRequested, setVoiceStartRequested] = useState(false);
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const isKeyboardVisible = useKeyboardVisible();
  const profile = useProfile();
  const isCaregiver = profile.role === "caregiver";
  const goHome = useCallback(() => setActiveSection(HOME), []);
  // Hoy es el día de la persona: el cuidador llega ahí desde la lista de personas.
  const goToDay = useCallback(() => setActiveSection(isCaregiver ? PERSON : HOME), [isCaregiver]);

  const openSettings = useCallback(() => {
    setActiveSection((current) => {
      if (current !== SETTINGS) {
        sectionBeforeSettings.current = current;
      }
      return SETTINGS;
    });
  }, []);

  const selectSection = useCallback((key) => {
    setVoiceStartRequested(key === VOICE);
    setMedicationView(null);
    setMedicationVisit((visit) => visit + 1);
    setActiveSection(key);
  }, []);
  const openMedication = useCallback((view = null) => {
    setMedicationView(view);
    setActiveSection(MEDICATIONS);
  }, []);
  const openPerson = useCallback((person) => {
    setProfile("caregiver", person);
    setActiveSection(PERSON);
  }, []);
  const clearVoiceStart = useCallback(() => setVoiceStartRequested(false), []);

  const closeSettings = useCallback(() => setActiveSection(sectionBeforeSettings.current), []);

  // El botón "atrás" de Android vuelve a la pantalla anterior en vez de cerrar la app.
  // Se registra una sola vez: así las pantallas que abren algo encima (una medicina) responden primero.
  const activeSectionRef = useRef(activeSection);
  activeSectionRef.current = activeSection;
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (activeSectionRef.current === HOME) {
        return false;
      }
      setActiveSection(activeSectionRef.current === SETTINGS ? sectionBeforeSettings.current : HOME);
      return true;
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    prepareSound();
    discardOldRecordings();
  }, []);
  useEffect(() => startDoseNotifications(), []);
  // La alarma de una toma abre la pantalla de voz y arranca la llamada con el anuncio.
  useEffect(() => onAlarmCall((alarm) => {
    setVoiceStartRequested(alarm);
    setActiveSection(VOICE);
  }), []);

  const screenActions = useMemo(() => ({ openSettings }), [openSettings]);
  // Con el teclado abierto la barra se oculta: en Android quedaría flotando sobre el teclado y tapando el formulario.
  // El familiar solo consulta la pantalla de hoy: sin barra no llega a donde se cambian los datos.
  const showTabBar = !isKeyboardVisible && !isReadOnly(profile) && ![VOICE, PROFILE, PEOPLE, OWN].includes(activeSection);

  if (!profile.role) {
    return (
      <View style={{ backgroundColor: theme.colors.canvas, flex: 1, paddingTop: insets.top }}>
        <ProfileScreen onDone={goHome} />
        <StatusBar style={theme.isDark ? "light" : "dark"} />
      </View>
    );
  }

  return (
    <ScreenActionsProvider value={screenActions}>
      <View style={{ backgroundColor: theme.colors.canvas, flex: 1, paddingTop: activeSection === VOICE ? 0 : insets.top }}>
        {activeSection === HOME && isCaregiver ? <CaregiverScreen onAddPerson={() => setActiveSection(PEOPLE)} onOpenPerson={openPerson} onStartOwnHealth={() => setActiveSection(OWN)} /> : null}
        {activeSection === PERSON || (activeSection === HOME && !isCaregiver) ? (
          <HomeScreen onBack={isCaregiver ? goHome : undefined} onNavigate={selectSection} onOpenMedication={openMedication} />
        ) : null}
        {activeSection === MEDICATIONS ? (
          <MedicationsScreen initialView={medicationView} key={`${profile.profileId}-${medicationView}-${medicationVisit}`} onExit={goToDay} onVoice={() => selectSection(VOICE)} />
        ) : null}
        {activeSection === VOICE ? <VoiceAssistantScreen onBack={goHome} onStartHandled={clearVoiceStart} startRequest={voiceStartRequested} /> : null}
        {activeSection === SETTINGS ? <SettingsScreen onBack={closeSettings} onChangeProfile={() => setActiveSection(PROFILE)} /> : null}
        {activeSection === HEALTH ? <HealthScreen onBack={goToDay} /> : null}
        {activeSection === OWN ? <OwnProfileScreen onBack={goHome} onDone={() => setActiveSection(HEALTH)} /> : null}
        {activeSection === PROFILE ? <ProfileScreen onBack={goHome} onDone={goHome} /> : null}
        {activeSection === PEOPLE ? <ProfileScreen onBack={goHome} onDone={goToDay} startAtPeople /> : null}
        <ToastHost bottomOffset={showTabBar ? TAB_BAR_CLEARANCE - 24 : 16} />
        {showTabBar ? <TabBar activeKey={[PERSON, HEALTH].includes(activeSection) ? HOME : activeSection} onSelect={selectSection} tabs={[HOME_TAB, MEDICATIONS_TAB]} voiceTab={VOICE_TAB} /> : null}
        {activeSection === VOICE ? null : <StatusBar style={theme.isDark ? "light" : "dark"} />}
      </View>
    </ScreenActionsProvider>
  );
}

// Nada se guarda ni se envía antes de aceptar cómo se usan los datos.
function ConsentGate({ children }) {
  const { acceptedConsent } = useSettings();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  if (acceptedConsent === CONSENT_VERSION) {
    return children;
  }
  return (
    <View style={{ backgroundColor: theme.colors.canvas, flex: 1, paddingTop: insets.top }}>
      <ConsentScreen />
      <StatusBar style={theme.isDark ? "light" : "dark"} />
    </View>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ WixMadeforText_400Regular, WixMadeforText_600SemiBold, WixMadeforText_700Bold });
  const [settingsReady, setSettingsReady] = useState(false);

  useEffect(() => {
    // Los ajustes guardados (tamaño de texto, contraste) se aplican antes del primer dibujo.
    Promise.all([loadSettings(), loadProfile()]).finally(() => setSettingsReady(true));
  }, []);

  const isReady = settingsReady && (fontsLoaded || Boolean(fontError));
  useEffect(() => {
    if (isReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isReady]);

  if (!isReady) {
    return <View style={{ backgroundColor: palettes.verde.light.canvas, flex: 1 }} />;
  }

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics ?? FALLBACK_METRICS}>
      <ConsentGate>
        <AppContent />
      </ConsentGate>
    </SafeAreaProvider>
  );
}
