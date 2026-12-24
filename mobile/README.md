# Mobile MediVoz

Aplicacion React Native con Expo para Android.

## Preparacion

```bash
npm install
```

## Ejecucion

```bash
npm start
```

Para abrir en emulador Android:

```bash
npm run android
```

## Configuracion de API

Copia `.env.example` si necesitas cambiar la URL del backend:

```text
EXPO_PUBLIC_API_URL=http://10.0.2.2:8000
```

- Emulador Android: `http://10.0.2.2:8000`.
- Telefono fisico: `http://IP_DEL_EQUIPO:8000` con FastAPI en `--host 0.0.0.0`.

## Estructura MVVM

- `src/features/health/HealthScreen.jsx`: vista accesible.
- `src/features/health/useHealthViewModel.js`: estado de presentacion y acciones.
- `src/features/health/healthService.js`: contrato con la API.
- `src/features/medications/`: listado y registro de medicamentos.
- `src/features/reminders/`: creacion de recordatorios, tomas de hoy y confirmacion de dosis.
- `src/api/client.js`: cliente HTTP compartido.

## Verificacion JavaScript

```bash
npm run check:js-only
npm run lint
npm test -- --runInBand
```

`check:js-only` confirma que el frontend no conserva archivos, configuracion o dependencias directas de TypeScript.

## Microfono Bluetooth

`modules/bluetooth-microphone` es un modulo nativo propio para Android: enciende el microfono de unos audifonos Bluetooth, algo que `setInput` de `expo-audio` no logra desde Android 12. En iPhone basta `expo-audio`. Ver ADR-021.

## Alarmas en Android

`modules/dose-alarm` es un modulo nativo propio (una clase en Kotlin) que reemplaza al receptor de `expo-notifications`:

- marca cada aviso como alarma, para que suene con el celular en silencio;
- al encender el celular, hace sonar las tomas de las ultimas dos horas que pasaron mientras estaba apagado.

Expo lo enlaza solo al ejecutar `npx expo prebuild`. En Expo Go no existe: alli los avisos llegan, pero sin esas dos cosas. Para probarlo hace falta el instalador.

## Firma del instalador de Android

`plugins/withReleaseSigning.js` firma con la llave de `~/medivoz-firma` (o `MEDIVOZ_SIGNING_DIR`): `medivoz.jks` y `firma.properties` (`storeFile`, `storePassword`, `keyAlias`). Sin esa carpeta la compilacion de publicacion falla. No va en el repositorio; guarda una copia en otro lugar, porque sin ella no se puede actualizar la app instalada.
