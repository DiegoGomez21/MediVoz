import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";

import { InventoryScreen } from "./src/features/inventory/InventoryScreen";
import { MedicationsScreen } from "./src/features/medications/MedicationsScreen";
import { RemindersScreen } from "./src/features/reminders/RemindersScreen";
import { VoiceAssistantScreen } from "./src/features/voice/VoiceAssistantScreen";

export default function App() {
  const [activeSection, setActiveSection] = useState("medications");

  return (
    <View style={styles.app}>
      <View style={styles.navigation}>
        <Pressable
          accessibilityLabel="Abrir medicamentos"
          accessibilityRole="tab"
          accessibilityState={{ selected: activeSection === "medications" }}
          onPress={() => setActiveSection("medications")}
          style={[styles.tab, activeSection === "medications" ? styles.activeTab : null]}
        >
          <Text style={[styles.tabText, activeSection === "medications" ? styles.activeTabText : null]}>Medicamentos</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Abrir recordatorios"
          accessibilityRole="tab"
          accessibilityState={{ selected: activeSection === "reminders" }}
          onPress={() => setActiveSection("reminders")}
          style={[styles.tab, activeSection === "reminders" ? styles.activeTab : null]}
        >
          <Text style={[styles.tabText, activeSection === "reminders" ? styles.activeTabText : null]}>Recordatorios</Text>
        </Pressable>
        <Pressable accessibilityLabel="Abrir inventario" accessibilityRole="tab" accessibilityState={{ selected: activeSection === "inventory" }} onPress={() => setActiveSection("inventory")} style={[styles.tab, activeSection === "inventory" ? styles.activeTab : null]}>
          <Text style={[styles.tabText, activeSection === "inventory" ? styles.activeTabText : null]}>Inventario</Text>
        </Pressable>
        <Pressable accessibilityLabel="Abrir asistente de voz" accessibilityRole="tab" accessibilityState={{ selected: activeSection === "voice" }} onPress={() => setActiveSection("voice")} style={[styles.tab, activeSection === "voice" ? styles.activeTab : null]}>
          <Text style={[styles.tabText, activeSection === "voice" ? styles.activeTabText : null]}>Voz</Text>
        </Pressable>
      </View>
      {activeSection === "medications" ? <MedicationsScreen /> : activeSection === "reminders" ? <RemindersScreen /> : activeSection === "inventory" ? <InventoryScreen /> : <VoiceAssistantScreen />}
      <StatusBar style="dark" />
    </View>
  );
}

const styles = StyleSheet.create({
  app: {
    flex: 1
  },
  navigation: {
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingTop: 44
  },
  tab: {
    alignItems: "center",
    borderBottomColor: "transparent",
    borderBottomWidth: 3,
    flex: 1,
    minHeight: 48,
    justifyContent: "center"
  },
  activeTab: {
    borderBottomColor: "#147D73"
  },
  tabText: {
    color: "#475467",
    fontSize: 16,
    fontWeight: "700"
  },
  activeTabText: {
    color: "#147D73"
  }
});
