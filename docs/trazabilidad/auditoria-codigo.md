# Auditoría del código (2026-12-20)

Revisión de solo lectura del backend (`backend/app`) y de la app (`mobile/src`). Cada hallazgo cita el archivo donde se ve.

## 1. Módulos que conviene dividir

Ningún archivo pasa de unas 330 líneas; el problema es de mezcla de responsabilidades. La columna Estado dice qué se hizo.

| Archivo | Qué mezcla | División propuesta | Estado |
|---|---|---|---|
| `backend/app/modules/voice/service.py` (`execute_command`) | Interpretar, llenar datos faltantes, ejecutar y medir | `slots.py`, `handlers.py` y `service.py` solo como orquestador | Hecho: `actions.py` (acciones y frases) y `service.py` (diálogo y métricas) |
| `backend/app/modules/voice/agent_tools.py` | Usa funciones privadas de `service.py` (`_units`, `_medication_label`) | Mover las frases en español a `speech.py` | Hecho: usa `actions.py` |
| `mobile/src/features/voice/useVoiceAssistantViewModel.js` | Mensajes, grabación, llamada y voz en un solo hook | `useVoiceMessages`, `useVoiceRecorder`, `useVoiceCall` | Pendiente: los tres comparten estado de la llamada |
| `mobile/src/features/voice/VoiceAssistantScreen.jsx` | Pantalla y piezas visuales | `VoiceParts.jsx` con `CallPanel`, `Bubble`, `Pulse` | No se hizo: la pantalla y las piezas comparten los mismos estilos |
| `mobile/src/features/home/HomeScreen.jsx` | Pantalla y cinco componentes | `home/components/` | Hecho: `HomeParts.jsx` |

## 2. Trazabilidad de la información

Lo que sí queda registrado:

- `Medication` y `Reminder` guardan `created_at` y `updated_at`.
- `DoseLog` guarda cada toma con hora, estado, unidades descontadas y posposiciones.
- `VoiceInteraction` guarda intención, éxito y quién resolvió. No guarda texto ni audio, por RNF-02.

Lo que no deja rastro:

- **Inventario:** el stock se sobrescribe en `Medication.stock_quantity`. No hay tabla de movimientos, así que una edición manual o por voz no deja valor anterior, fecha ni origen.
- **Borrados:** borrar un medicamento o un recordatorio es definitivo y arrastra sus tomas (`delete-orphan`).
- **Deshacer una toma:** borra la fila; no queda constancia de que existió.
- **Cambiar una toma de tomada a omitida:** sobrescribe la misma fila.
- **Acciones del agente de voz:** crear o editar medicamentos y recordatorios solo deja la intención y el éxito.

## 3. Usuarios y perfiles

- No existe ningún modelo de usuario, cuenta o perfil, ni `user_id` en las tablas.
- El esquema se crea con `create_all` más una lista manual de columnas (`database.py`, solo SQLite). No hay Alembic.
- Agregar perfiles pide una tabla nueva, llaves foráneas en `medications`, `reminders` y `voice_interactions`, y rellenar los datos existentes. Conviene adoptar Alembic antes.

## 4. Formato y herramientas

- La app tiene ESLint (`expo lint`) y Jest. No hay Prettier ni EditorConfig.
- El backend no tiene `ruff` ni `black`.
- La indentación es consistente: no se encontraron tabulaciones ni sangrías irregulares.

## 5. Riesgos encontrados de paso

- `main.py`: CORS abierto (`allow_origins=["*"]`) y, si falta `MEDIVOZ_API_TOKEN`, todas las rutas quedan abiertas.
- `reminders/service.py`: si el stock no alcanza, descuenta menos que la dosis y marca la toma como tomada sin registrar el faltante.
- `reminders/service.py`: "hoy" usa el reloj del servidor, no la zona horaria de la persona. Falla si el servidor está en otra zona.
- `stock_quantity` es decimal en el modelo y entero en la lista manual de columnas. SQLite lo tolera; Postgres no.
