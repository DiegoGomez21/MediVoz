// Reanimated 4 corre sobre react-native-worklets, que no existe fuera del dispositivo:
// se usa su mock oficial y Reanimated activa su modo de pruebas.
jest.mock("react-native-worklets", () => require("react-native-worklets/lib/module/mock"));
jest.mock("@react-native-async-storage/async-storage", () => require("@react-native-async-storage/async-storage/jest/async-storage-mock"));
require("react-native-reanimated").setUpTests();
// The dose alerts start with the app; screen tests don't need the native module.
jest.mock("./src/features/notifications/doseNotifications", () => ({ startDoseNotifications: () => () => {} }));
