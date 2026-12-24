// Reanimated 4 corre sobre react-native-worklets, que no existe fuera del dispositivo:
// se usa su mock oficial y Reanimated activa su modo de pruebas.
jest.mock("react-native-worklets", () => require("react-native-worklets/lib/module/mock"));
jest.mock("@react-native-async-storage/async-storage", () => require("@react-native-async-storage/async-storage/jest/async-storage-mock"));
require("react-native-reanimated").setUpTests();
// Sin medición nativa: márgenes del sistema en cero.
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
// La clave del celular ya existe: sin ella, cada petición de prueba pediría una antes.
jest.mock("./src/api/deviceToken", () => ({ deviceToken: () => Promise.resolve("clave-de-prueba"), forgetDeviceToken: jest.fn(() => Promise.resolve()) }));
// The dose alerts start with the app; screen tests don't need the native module.
jest.mock("./src/features/notifications/doseNotifications", () => ({
  startDoseNotifications: () => () => {},
  canSnooze: () => true,
  TEST_ALERT_SECONDS: 15,
  scheduleTestAlert: jest.fn(() => Promise.resolve(true)),
  snoozeAlarm: jest.fn(() => Promise.resolve(true)),
  snoozeDoses: jest.fn(() => Promise.resolve(true))
}));
