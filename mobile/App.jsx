import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Keyboard, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold, useFonts } from "@expo-google-fonts/bricolage-grotesque";
import { initialWindowMetrics, SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { ToastHost } from "./src/components/Toast";
import { HomeScreen } from "./src/features/home/HomeScreen";
import { InventoryScreen } from "./src/features/inventory/InventoryScreen";
import { MedicationsScreen } from "./src/features/medications/MedicationsScreen";
import { onAlarmCall } from "./src/features/notifications/alarmCall";
import { startDoseNotifications } from "./src/features/notifications/doseNotifications";
import { RemindersScreen } from "./src/features/reminders/RemindersScreen";
import { SettingsScreen } from "./src/features/settings/SettingsScreen";
import { VoiceAssistantScreen } from "./src/features/voice/VoiceAssistantScreen";
import { ScreenActionsProvider } from "./src/navigation/ScreenActions";
import { TabBar } from "./src/navigation/TabBar";
import { loadSettings } from "./src/settings/settingsStore";
import { colors, TAB_BAR_CLEARANCE, useTheme } from "./src/theme";

const TABS = [
  { key: "home", label: "Hoy", icon: "home", accessibilityLabel: "Abrir inicio" },
  { key: "medications", label: "Medicinas", icon: "medkit", accessibilityLabel: "Abrir medicamentos" },
  { key: "reminders", label: "Alarmas", icon: "alarm", accessibilityLabel: "Abrir recordatorios" },
  { key: "inventory", label: "Inventario", icon: "cube", accessibilityLabel: "Abrir inventario" }
];

const VOICE_TAB = { key: "voice", label: "Hablar", accessibilityLabel: "Abrir asistente de voz" };
const HOME = "home";
const SETTINGS = "settings";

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
  const sectionBeforeSettings = useRef(HOME);
  // El botón central "Hablar" abre la pantalla de voz y pide iniciar la llamada una sola vez.
  const [voiceStartRequested, setVoiceStartRequested] = useState(false);
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const isKeyboardVisible = useKeyboardVisible();

  const openSettings = useCallback(() => {
    setActiveSection((current) => {
      if (current !== SETTINGS) {
        sectionBeforeSettings.current = current;
      }
      return SETTINGS;
    });
  }, []);

  const selectSection = useCallback((key) => {
    setVoiceStartRequested(key === "voice");
    setActiveSection(key);
  }, []);
  const clearVoiceStart = useCallback(() => setVoiceStartRequested(false), []);

  const closeSettings = useCallback(() => setActiveSection(sectionBeforeSettings.current), []);

  // El botón "atrás" de Android vuelve a la pantalla anterior en vez de cerrar la app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (activeSection === HOME) {
        return false;
      }
      setActiveSection(activeSection === SETTINGS ? sectionBeforeSettings.current : HOME);
      return true;
    });
    return () => subscription.remove();
  }, [activeSection]);

  useEffect(() => startDoseNotifications(), []);
  // La alarma de una toma abre la pantalla de voz y arranca la llamada con el anuncio.
  useEffect(() => onAlarmCall((alarm) => {
    setVoiceStartRequested(alarm);
    setActiveSection("voice");
  }), []);

  const screenActions = useMemo(() => ({ openSettings }), [openSettings]);
  // Con el teclado abierto la barra se oculta: en Android quedaría flotando sobre el teclado y tapando el formulario.
  const showTabBar = !isKeyboardVisible;

  return (
    <ScreenActionsProvider value={screenActions}>
      <View style={{ backgroundColor: theme.colors.canvas, flex: 1, paddingTop: insets.top }}>
        {activeSection === HOME ? <HomeScreen onNavigate={setActiveSection} /> : null}
        {activeSection === "medications" ? <MedicationsScreen /> : null}
        {activeSection === "reminders" ? <RemindersScreen /> : null}
        {activeSection === "inventory" ? <InventoryScreen /> : null}
        {activeSection === "voice" ? <VoiceAssistantScreen onStartHandled={clearVoiceStart} startRequest={voiceStartRequested} /> : null}
        {activeSection === SETTINGS ? <SettingsScreen onBack={closeSettings} /> : null}
        <ToastHost bottomOffset={showTabBar ? TAB_BAR_CLEARANCE - 24 : 16} />
        {showTabBar ? <TabBar activeKey={activeSection} onSelect={selectSection} tabs={TABS} voiceTab={VOICE_TAB} /> : null}
        <StatusBar style="dark" />
      </View>
    </ScreenActionsProvider>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold });
  const [settingsReady, setSettingsReady] = useState(false);

  useEffect(() => {
    // Los ajustes guardados (tamaño de texto, contraste) se aplican antes del primer dibujo.
    loadSettings().finally(() => setSettingsReady(true));
  }, []);

  if (!settingsReady || (!fontsLoaded && !fontError)) {
    return <View style={{ backgroundColor: colors.canvas, flex: 1 }} />;
  }

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics ?? FALLBACK_METRICS}>
      <AppContent />
    </SafeAreaProvider>
  );
}
