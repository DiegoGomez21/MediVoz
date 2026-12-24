# Matriz de trazabilidad

Última actualización: 2026-12-17.

Estados: **Hecho** (implementado y con pruebas), **Parcial** (implementado en parte o sin cubrir todo el requisito), **Pendiente** (sin implementar).

Fuentes de los requisitos: objetivos específicos de `plan_tg.pdf` (sección 3.2) y módulos de `funcionalidades_y_uxpilot.md` (sección 3).

## 1. Objetivos específicos → requisitos

| Objetivo específico | Requisitos asociados | Estado |
|---|---|---|
| **OE1.** Diseñar la arquitectura MVVM que integre planificación del suministro y gestión de inventario | RNF-03, RNF-04 | Hecho |
| **OE2.** Implementar interfaces multimodales (vocal, táctil y gráfica) accesibles | RF-13, RF-14, RF-16, RNF-01 | Parcial |
| **OE3.** Seguimiento terapéutico: recordatorios, alarmas, síntomas y reportes | RF-03, RF-04, RF-05, RF-06, RF-07, RF-08, RF-12 | Parcial |
| **OE4.** Gestión de inventario: existencias, alertas de nivel crítico y recordatorios de compra | RF-09, RF-10, RF-11 | Parcial |
| **OE5.** Módulo PLN que interprete instrucciones de voz y las vincule con acciones | RF-15, RF-16, RNF-02 | Hecho (por reglas) |

## 2. Requisitos → implementación → pruebas → evidencia

### Requisitos funcionales

| ID | Requisito | Implementación | Pruebas | Commit | Estado |
|---|---|---|---|---|---|
| RF-01 | Perfiles de paciente/cuidador y rol | `backend/app/modules/access/`, `backend/app/modules/profiles/`, `mobile/src/features/profiles/` | `test_access.py`, `linking.test.jsx`, `ProfileScreen.test.jsx` | `e746ebb`, `bfd7b5c`, ADR-022 | Hecho |
| RF-02 | Registrar, editar y eliminar medicamentos | `backend/app/modules/medications/`, `mobile/src/features/medications/`; lectura de órdenes médicas en `backend/app/modules/orders/` y `mobile/src/features/orders/` | `backend/tests/test_medications.py`, `backend/tests/test_orders.py`, `OrderScreen.test.jsx`, `mobile/src/features/medications/*.test.*` | `0b35479`, `bcb2936` | Hecho |
| RF-03 | Búsqueda de medicamentos en catálogo CUM (INVIMA) con autocompletado | `backend/app/modules/catalog/`, `backend/app/modules/catalog/data/cum_subset.csv`, `mobile/src/features/catalog/`, `MedicationNameField.jsx` | `backend/tests/test_catalog.py`, `test_medications_catalog.py`, `MedicationsScreen.test.jsx`, `catalogService.test.js` | pendiente | Hecho (subconjunto de uso crónico) |
| RF-04 | Programar recordatorios por horario y ver las tomas de hoy | `backend/app/modules/reminders/`, `mobile/src/features/reminders/` (días de la semana, cantidad por toma, indicaciones, pausar y reanudar); pauta de dosificación en el medicamento con fechas de inicio y fin (`medications/repository.py::sync_schedule_reminders`, `ScheduleFields.jsx`, `schedule.js`) | `backend/tests/test_reminders.py`, `test_reminders_schedule.py`, `test_medication_schedule.py`, `schedule.test.js`, `mobile/src/features/reminders/*.test.*` | `0b35479`, `bcb2936`, pendiente | Hecho |
| RF-05 | Confirmar toma (botón o voz) | `POST /reminders/{id}/taken`, botón en `RemindersScreen.jsx`, intent `registrar_toma` | `test_mark_reminder_taken_creates_dose_log`, `test_voice_command_registers_dose_and_decreases_stock` | `0b35479`, `2bda8d7` | Hecho |
| RF-06 | Alarmas/notificaciones del dispositivo (sonido, vibración, voz) | Notificaciones locales con `expo-notifications` para los próximos 7 días, canal Android con vibración, acciones "Ya la tomé" y "Posponer" (`mobile/src/features/notifications/doseNotifications.js`) | `doseNotifications.test.js`, `client.test.js` | pendiente | Parcial: falta probar en el teléfono; la voz en la alarma no está |
| RF-07 | Registro de adherencia (tomó / no tomó / pospuso) | `DoseLog` por recordatorio y día con estados `taken` y `skipped`, deshacer, `GET /reminders/adherence`; "pospuso" con `POST /reminders/{id}/snoozed` (`snooze_count`) desde el botón de la alarma | `test_reminders_schedule.py`, `RemindersScreen.test.jsx`, `HomeScreen.test.jsx`, `doseNotifications.test.js` | `0b35479`, pendiente | Hecho |
| RF-08 | Registro de síntomas y efectos adversos | `symptoms` (servidor), `HealthScreen` (app), herramienta de voz `registrar_sintoma` | `test_health_tracking.py`, `HealthScreen.test.jsx` | ADR-023 | Hecho; falta el reporte exportable |
| RF-09 | Existencias por medicamento y alerta de nivel crítico | `stock_quantity`, `critical_stock_quantity`, `is_stock_low` en `medications/models.py`; `InventoryScreen.jsx` | `test_create_medication_with_inventory_levels`, `InventoryScreen.test.jsx` | `ec4f6d2`, `bcb2936` | Hecho |
| RF-10 | Descuento automático del stock al confirmar una toma | `reminders/service.py::log_dose` (descuenta la cantidad por toma una sola vez al día y la devuelve al deshacer) | `test_mark_reminder_taken_decreases_inventory_by_one`, `test_taken_dose_is_remembered_and_never_discounted_twice`, `test_undo_restores_the_stock_and_the_pending_status` | `ec4f6d2`, pendiente | Hecho |
| RF-11 | Recordatorio de reclamación o compra en farmacia | Aviso al quedar en nivel crítico (inicio, inventario y voz), días de cobertura (`days_of_supply`) y reabastecimiento en `InventoryScreen.jsx` | `test_voice_command_registers_dose_and_decreases_stock`, `test_days_of_supply_follows_the_active_reminders`, `InventoryScreen.test.jsx` | `2bda8d7`, pendiente | Parcial: sin recordatorio programado |
| RF-12 | Reportes de consumo, adherencia e inventario | Adherencia de los últimos 7 días en `HomeScreen.jsx` (`GET /reminders/adherence`) | `test_adherence_counts_taken_skipped_and_missed_doses`, `HomeScreen.test.jsx` | pendiente | Parcial: falta el reporte exportable |
| RF-13 | Entrada por voz (Speech-to-Text) | Grabación con `expo-audio` en `useVoiceAssistantViewModel.js`; transcripción en `backend/app/modules/voice/stt.py` (`POST /voice/transcribe`), modelo configurable | `VoiceAssistantScreen.test.jsx`, `voiceService.test.js`, `test_voice_transcribe.py` | ADR-013 | Hecho |
| RF-14 | Salida por voz (Text-to-Speech) | `mobile/src/features/voice/voiceService.js` (`expo-speech`, es-ES) | `voiceService.test.js`, `VoiceAssistantScreen.test.jsx` | `bb1f514` | Hecho |
| RF-15 | PLN: reconocer intenciones y extraer entidades (medicamento, hora) | `backend/app/modules/voice/nlp.py`, `POST /voice/command`; preguntas por datos faltantes con `pending`; respaldo con Claude Haiku (`llm_fallback.py`, IA-1) solo si las reglas no entienden y la persona lo permite en Ajustes | `backend/tests/test_voice_nlp.py`, `backend/tests/test_voice.py`, `test_voice_clarification.py`, `test_voice_ai.py` | `2bda8d7`, pendiente | Hecho (reglas + IA opcional) |
| RF-16 | Confirmación auditiva de las acciones | `response_text` en lenguaje natural (`nlp.spoken_time`) leído por TTS | `test_spoken_time_for_text_to_speech`, `VoiceAssistantScreen.test.jsx` | `2bda8d7`, `bb1f514` | Hecho |

### Requisitos no funcionales

| ID | Requisito | Implementación | Evidencia | Estado |
|---|---|---|---|---|
| RNF-01 | Accesibilidad: texto grande, áreas táctiles ≥ 48 px, etiquetas de accesibilidad | Estilos y `accessibilityLabel` en todas las pantallas; tamaño de texto, temas de color (ADR-018), fondo oscuro y perfil de movimiento en `SettingsScreen.jsx` (`settingsStore.js`, `theme/index.js`) | `settingsStore.test.js`, `SettingsScreen.test.jsx`; contrastes medidos en `colors.test.js`; auditoría de desbordes a 320 px con texto "Muy grande" | Hecho (falta validar con usuarios) |
| RNF-02 | Privacidad: no almacenar audio ni transcripciones | `voice/models.py::VoiceInteraction` guarda solo intención y éxito | `test_voice_metrics_count_interactions_without_storing_text` | Hecho |
| RNF-03 | Arquitectura MVVM en móvil y modular en backend | `docs/architecture/mvvm.md`, `mobile/src/features/<feature>/`, `backend/app/modules/<modulo>/` | `npm run check:js-only`, estructura de carpetas | Hecho |
| RNF-04 | Persistencia local SQLite | `backend/app/database.py` | `test_lifespan_adds_inventory_columns_to_legacy_sqlite_database` | Hecho |
| RNF-05 | Pruebas automatizadas por incremento | pytest (backend), Jest con jest-expo (móvil) | 132 pruebas backend, 136 móvil al 2026-12-17 | Hecho |

## 3. Intenciones de voz soportadas (RF-15)

| Intención | Ejemplo de frase | Acción del sistema | Entidades |
|---|---|---|---|
| `registrar_toma` | "Ya me tomé la metformina" | Registra la toma del recordatorio más cercano y descuenta stock | medicamento |
| `consultar_inventario` | "¿Cuántas pastillas de losartán me quedan?" | Informa existencias y nivel crítico | medicamento (opcional) |
| `crear_recordatorio` | "Recuérdame tomar el ibuprofeno a las 8 de la noche" | Crea el recordatorio | medicamento, hora |
| `proxima_toma` | "¿Qué medicamento sigue?" | Informa la toma atrasada, si la hay, y la siguiente pendiente del día | — |
| `recordatorios_hoy` | "¿Qué recordatorios tengo hoy?" | Lista las tomas del día y cuáles ya están registradas | — |
| `ayuda` | "Ayuda" | Explica qué se puede decir | — |
| `desconocido` | cualquier otra | Responde con ayuda; cuenta como fallo en métricas | — |

## 4. Fases del plan de trabajo

| Fase | Entregable esperado | Evidencia en el repositorio | Estado |
|---|---|---|---|
| 1. Revisión y antecedentes | Informe bibliográfico y benchmarking, requisitos priorizados | `plan_tg.pdf`, `funcionalidades_y_uxpilot.md`, `docs/superpowers/specs/2026-05-14-fase-1-investigacion-clickup-design.md` | Parcial: falta el informe consolidado |
| 2. Requisitos con usuarios | Entrevistas, encuestas, historias de usuario, backlog | `Plantilla_Encuestas_GradoUIS.xlsx` | Pendiente: aplicar y tabular |
| 3. Arquitectura y UX | Documento MVVM, prototipo accesible | `docs/architecture/`, `diseno_preliminar_mediVoz.zip` | Parcial: faltan diagramas UML formales |
| 4. Desarrollo del MVP | MVP funcional por sprints | Esta matriz y `bitacora-desarrollo.md` | En curso |
| 5. Pruebas de usabilidad | Resultados SUS, tasas de éxito, tiempos | `GET /voice/metrics` como métrica de apoyo | Pendiente |
| 6. Análisis de resultados | Informe cuantitativo y cualitativo | — | Pendiente |
