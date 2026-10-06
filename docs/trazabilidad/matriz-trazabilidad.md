# Matriz de trazabilidad

Última actualización: 2026-10-05.

Estados: **Hecho** (implementado y con pruebas), **Parcial** (implementado en parte o sin cubrir todo el requisito), **Pendiente** (sin implementar).

Fuentes de los requisitos: objetivos específicos de `plan_tg.pdf` (sección 3.2) y módulos de `funcionalidades_y_uxpilot.md` (sección 3).

## 1. Objetivos específicos → requisitos

| Objetivo específico | Requisitos asociados | Estado |
|---|---|---|
| **OE1.** Diseñar la arquitectura MVVM que integre planificación del suministro y gestión de inventario | RNF-03, RNF-04 | Hecho |
| **OE2.** Implementar interfaces multimodales (vocal, táctil y gráfica) accesibles | RF-13, RF-14, RF-16, RNF-01 | Parcial |
| **OE3.** Seguimiento terapéutico: recordatorios, alarmas, síntomas y reportes | RF-04, RF-05, RF-06, RF-07, RF-08, RF-12 | Parcial |
| **OE4.** Gestión de inventario: existencias, alertas de nivel crítico y recordatorios de compra | RF-09, RF-10, RF-11 | Parcial |
| **OE5.** Módulo PLN que interprete instrucciones de voz y las vincule con acciones | RF-15, RF-16, RNF-02 | Hecho (por reglas) |

## 2. Requisitos → implementación → pruebas → evidencia

### Requisitos funcionales

| ID | Requisito | Implementación | Pruebas | Commit | Estado |
|---|---|---|---|---|---|
| RF-01 | Perfiles de paciente/cuidador y rol | — | — | — | Pendiente |
| RF-02 | Registrar, editar y eliminar medicamentos | `backend/app/modules/medications/`, `mobile/src/features/medications/` | `backend/tests/test_medications.py`, `mobile/src/features/medications/*.test.*` | `0b35479`, `bcb2936` | Hecho |
| RF-03 | Búsqueda de medicamentos en catálogo CUM (INVIMA) con autocompletado | — | — | — | Pendiente |
| RF-04 | Programar recordatorios por horario y ver las tomas de hoy | `backend/app/modules/reminders/`, `mobile/src/features/reminders/` | `backend/tests/test_reminders.py`, `mobile/src/features/reminders/*.test.*` | `0b35479`, `bcb2936` | Hecho |
| RF-05 | Confirmar toma (botón o voz) | `POST /reminders/{id}/taken`, botón en `RemindersScreen.jsx`, intent `registrar_toma` | `test_mark_reminder_taken_creates_dose_log`, `test_voice_command_registers_dose_and_decreases_stock` | `0b35479`, `2bda8d7` | Hecho |
| RF-06 | Alarmas/notificaciones del dispositivo (sonido, vibración, voz) | — | — | — | Pendiente |
| RF-07 | Registro de adherencia (tomó / no tomó / pospuso) | `DoseLog` con estado `taken` | `test_reminders.py` | `0b35479` | Parcial: solo "tomó" |
| RF-08 | Registro de síntomas y efectos adversos | — | — | — | Pendiente |
| RF-09 | Existencias por medicamento y alerta de nivel crítico | `stock_quantity`, `critical_stock_quantity`, `is_stock_low` en `medications/models.py`; `InventoryScreen.jsx` | `test_create_medication_with_inventory_levels`, `InventoryScreen.test.jsx` | `ec4f6d2`, `bcb2936` | Hecho |
| RF-10 | Descuento automático del stock al confirmar una toma | `reminders/service.py::mark_taken` | `test_mark_reminder_taken_decreases_inventory_by_one` | `ec4f6d2` | Hecho |
| RF-11 | Recordatorio de reclamación o compra en farmacia | Aviso en texto al quedar en nivel crítico (pantalla y respuesta de voz) | `test_voice_command_registers_dose_and_decreases_stock` | `2bda8d7` | Parcial: sin recordatorio programado |
| RF-12 | Reportes de consumo, adherencia e inventario | — | — | — | Pendiente |
| RF-13 | Entrada por voz (Speech-to-Text) | Campo de texto compatible con dictado del teclado Android en `VoiceAssistantScreen.jsx` | `VoiceAssistantScreen.test.jsx` | `bb1f514` | Parcial: falta STT integrado en la app |
| RF-14 | Salida por voz (Text-to-Speech) | `mobile/src/features/voice/voiceService.js` (`expo-speech`, es-ES) | `voiceService.test.js`, `VoiceAssistantScreen.test.jsx` | `bb1f514` | Hecho |
| RF-15 | PLN: reconocer intenciones y extraer entidades (medicamento, hora) | `backend/app/modules/voice/nlp.py`, `POST /voice/command` | `backend/tests/test_voice_nlp.py`, `backend/tests/test_voice.py` | `2bda8d7` | Hecho (por reglas) |
| RF-16 | Confirmación auditiva de las acciones | `response_text` en lenguaje natural (`nlp.spoken_time`) leído por TTS | `test_spoken_time_for_text_to_speech`, `VoiceAssistantScreen.test.jsx` | `2bda8d7`, `bb1f514` | Hecho |

### Requisitos no funcionales

| ID | Requisito | Implementación | Evidencia | Estado |
|---|---|---|---|---|
| RNF-01 | Accesibilidad: texto grande, áreas táctiles ≥ 48 px, etiquetas de accesibilidad | Estilos y `accessibilityLabel` en todas las pantallas | Pruebas de pantallas localizan controles por `accessibilityLabel` | Parcial: falta ajuste de tamaño de texto y alto contraste |
| RNF-02 | Privacidad: no almacenar audio ni transcripciones | `voice/models.py::VoiceInteraction` guarda solo intención y éxito | `test_voice_metrics_count_interactions_without_storing_text` | Hecho |
| RNF-03 | Arquitectura MVVM en móvil y modular en backend | `docs/architecture/mvvm.md`, `mobile/src/features/<feature>/`, `backend/app/modules/<modulo>/` | `npm run check:js-only`, estructura de carpetas | Hecho |
| RNF-04 | Persistencia local SQLite | `backend/app/database.py` | `test_lifespan_adds_inventory_columns_to_legacy_sqlite_database` | Hecho |
| RNF-05 | Pruebas automatizadas por incremento | pytest (backend), Jest con jest-expo (móvil) | 52 pruebas backend, 35 móvil al 2026-10-05 | Hecho |

## 3. Intenciones de voz soportadas (RF-15)

| Intención | Ejemplo de frase | Acción del sistema | Entidades |
|---|---|---|---|
| `registrar_toma` | "Ya me tomé la metformina" | Registra la toma del recordatorio más cercano y descuenta stock | medicamento |
| `consultar_inventario` | "¿Cuántas pastillas de losartán me quedan?" | Informa existencias y nivel crítico | medicamento (opcional) |
| `crear_recordatorio` | "Recuérdame tomar el ibuprofeno a las 8 de la noche" | Crea el recordatorio | medicamento, hora |
| `proxima_toma` | "¿Qué medicamento sigue?" | Informa la siguiente toma del día | — |
| `recordatorios_hoy` | "¿Qué recordatorios tengo hoy?" | Lista las tomas del día | — |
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
