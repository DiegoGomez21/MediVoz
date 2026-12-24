# Bitácora de desarrollo

Registro cronológico de las iteraciones del MVP. Las fechas y hashes salen de `git log`; las cifras de pruebas, de la ejecución de pytest y Jest en cada cierre.

## 2026-04-04 · Definición del proyecto

- **Commit:** `55dab61` (first commit).
- Se versionan el plan de trabajo (`plan_tg.txt`) y el documento de funcionalidades y prototipado con UX Pilot (`funcionalidades_y_uxpilot.md`).
- Se elige el nombre **MediVoz** y se definen los 8 módulos del MVP y las 12 pantallas principales.
- Prototipo preliminar de interfaz exportado el 2026-04-07 (`diseno_preliminar_mediVoz.zip`).

## 2026-05-06 · Preparación del entorno

- **Commit:** `bb83c63`.
- Se agregan al repositorio las guías de trabajo asistido por IA (`.agents/skills/`): planificación, depuración sistemática y verificación antes de dar por terminada una tarea.

## 2026-05-14 · Fase 1, organización de la investigación

- Diseño del seguimiento de la revisión bibliográfica en ClickUp (`docs/superpowers/specs/2026-05-14-fase-1-investigacion-clickup-design.md`).

## 2026-05-27 · Sprint 0 y Sprint 1 del backend

- **Commits:** `e7c1868`, `0b35479`.
- **Sprint 0:** esqueleto FastAPI con `GET /health`, app Expo en JavaScript con la primera vista MVVM (`HealthScreen`), guías de Android y de Windows con Expo.
- **Sprint 1:** CRUD de medicamentos y de recordatorios, recordatorios del día y confirmación de toma (`DoseLog`), con SQLAlchemy y SQLite.
- Documentación del sprint: `docs/superpowers/specs/2026-05-27-backend-crud-alarmas-sprint-1-design.md` y su plan.
- Se incorpora la plantilla LaTeX ICONTEC-UIS para el documento de tesis.

## 2026-06-12 a 2026-07-08 · Planificación del MVP local-first

- **Commit:** `6d1199a`.
- Diseño y plan de implementación del MVP de extremo a extremo (`.sisyphus/specs/` y `.sisyphus/plans/`): conectar las pantallas móviles con el backend en cortes verticales.
- Decisión: dejar fuera del MVP autenticación, sincronización, multipaciente y notificaciones con la app cerrada (ver ADR-005).

## 2026-07-09 a 2026-07-10 · Sprint 2: pantallas móviles e inventario

- **Commits:** `ec4f6d2`, `bcb2936`, `1c3c5ef` (el trabajo se hizo en julio y se registró en Git el 2026-10-05).
- **Backend:** inventario en el medicamento (existencias, nivel crítico, `is_stock_low`), descuento de una unidad al confirmar toma, migración ligera para bases SQLite existentes.
- **Móvil:** navegación por pestañas; pantallas de Medicamentos, Recordatorios (tomas de hoy y confirmación) e Inventario; cliente HTTP con POST, PATCH y DELETE; Jest con jest-expo.
- **Verificación:** backend 13 pruebas, móvil 26 pruebas, lint y verificación JS-only sin errores.

## 2026-10-05 · Sprint 3: interacción por voz

- **Commits:** `2bda8d7` (backend), `bb1f514` (móvil).
- **Backend:** módulo `voice` con intérprete PLN por reglas en español (7 intenciones; entidades de medicamento y hora), endpoint `POST /voice/command` que ejecuta la acción y responde en lenguaje natural, y `GET /voice/metrics` con la eficacia por intención sin guardar el texto del usuario.
- **Móvil:** pestaña **Voz** con el asistente: sugerencias de un toque, historial, respuesta hablada con `expo-speech` (es-ES), silenciar y repetir.
- **Verificación:** backend 52 pruebas (39 nuevas de voz), móvil 35 pruebas (9 nuevas), lint y verificación JS-only sin errores.
- **Pendiente del sprint:** reconocimiento de voz (STT) integrado en la app (ver ADR-006); validar en emulador o teléfono físico.

## 2026-10-20 a 2026-10-21 · Expo SDK 57 y rediseño de la interfaz

- **Commit:** pendiente (cambios en el árbol de trabajo).
- **Actualización:** Expo SDK 52 → 57 (React Native 0.86, React 19) para que el proyecto abra en la versión de Expo Go disponible en la tienda.
- **Rediseño:** sistema de tokens en `mobile/src/theme/` (color, tipografía Bricolage Grotesque, espaciado, radios, sombras), componentes compartidos en `mobile/src/components/`, barra inferior con el micrófono del asistente en el centro y pantalla de inicio **Hoy**.
- **Verificación:** móvil 35 pruebas, lint y `expo-doctor` sin errores; revisión visual en la versión web.

## 2026-11-09 · Sprint 4: catálogo CUM, adherencia y configuración

- **Commit:** pendiente (cambios en el árbol de trabajo).
- **Catálogo CUM (RF-03):** módulo `catalog` en el backend con un subconjunto local de 1.525 productos vigentes de uso crónico, descargado del conjunto oficial del INVIMA en Datos Abiertos Colombia (`backend/scripts/update_cum_catalog.py` → `backend/app/modules/catalog/data/cum_subset.csv`). Búsqueda por nombre comercial o principio activo, sin tildes y tolerante a errores de escritura; actualización manual desde la fuente oficial. En la app, el nombre del medicamento se autocompleta y guarda el código CUM (ver ADR-007).
- **Recordatorios:** días de la semana, cantidad por toma e indicaciones; estado diario persistente de cada toma (pendiente, tomada, omitida) con un registro por recordatorio y día, de modo que confirmar dos veces no descuenta dos veces el inventario; deshacer devuelve las unidades; los recordatorios en pausa se pueden reanudar (ver ADR-008).
- **Adherencia (RF-07, RF-12):** `GET /reminders/adherence` y resumen semanal en la pantalla de inicio.
- **Inventario:** días de cobertura según los recordatorios activos y reabastecimiento desde la app.
- **Configuración (RNF-01):** pantalla de Ajustes con tamaño de texto, alto contraste, perfil de rendimiento para las animaciones, vibración, voz, estado del catálogo y de la conexión. Los ajustes se guardan en el dispositivo (ver ADR-009).
- **Interfaz:** animaciones solo de opacidad y transformación, reguladas por el perfil de rendimiento; avisos con opción de deshacer; mensajes de error en español con botón para reintentar; confirmación en dos pasos antes de eliminar; el botón "atrás" de Android vuelve al inicio; la barra inferior se oculta con el teclado abierto.
- **Voz:** respuestas con el estado real de las tomas, aviso de tomas atrasadas y corrección gramatical ("a la 1", "1 unidad").
- **Verificación:** backend 99 pruebas (47 nuevas), móvil 109 pruebas (74 nuevas), lint y verificación JS-only sin errores. Auditoría de desbordes en la versión web a 320, 375 y 1024 px, con texto "Muy grande" y alto contraste: sin elementos fuera de la pantalla.
- **Pendiente del sprint:** validar en un teléfono físico las animaciones, la vibración y el teclado; notificaciones del dispositivo (RF-06).

## 2026-12-17 · Expo SDK 58 y prueba en teléfono físico

- **Commit:** pendiente (cambios en el árbol de trabajo).
- **Motivo:** Expo Go de la tienda pasó a SDK 58 y no abre proyectos SDK 57.
- **Actualización:** Expo SDK 57 → 58 (React Native 0.88, React 19.3, Reanimated 4.7, Jest 30); se agrega `expo-font` (dependencia requerida por `@expo/vector-icons`) y el resolvedor de pruebas de Reanimated en la configuración de Jest.
- **Conexión remota:** la app se abre en el teléfono con Expo Go a través de Tailscale (red privada), sin exponer la API a internet.
- **Verificación:** móvil 109 pruebas, `expo-doctor` 20/20, lint y verificación JS-only sin errores.

## 2026-12-17 · Sprint 5: pauta de dosificación y voz que pregunta

- **Commit:** pendiente (cambios en el árbol de trabajo).
- **Pauta de dosificación (RF-04):** el formulario del medicamento incluye "¿Cómo lo tomas?": varias veces al día, cada X horas, días de la semana, cada X días o solo cuando lo necesite; cantidad por toma con medias tabletas; inicio y duración (continuo, por N días o hasta una fecha); indicaciones. Al guardar se generan los recordatorios; al terminar el tratamiento dejan de sonar y la adherencia y los días de cobertura respetan las fechas (ver ADR-010). El modelo se inspira en el tipo `Timing` de HL7 FHIR.
- **Voz que pregunta (RF-15):** si a un comando le falta la hora o el medicamento, el asistente lo pregunta y completa la acción con la siguiente respuesta; "cancelar" descarta la pregunta. El backend sigue sin guardar el texto (ver ADR-011).
- **Inventario:** existencias con medias unidades (9,5).
- **IA:** propuesta de puntos de integración con Claude Haiku 5.5 en `docs/architecture/puntos-ia.md` (sin implementar).
- **Backlog:** se registra el inicio de sesión con Google (US26).
- **Notificaciones (RF-06):** con `expo-notifications` (funciona en Expo Go para avisos locales; los push remotos requieren una build propia desde el SDK 53). La app programa los avisos de los próximos 7 días respetando fechas, días e intervalos, omite las tomas de hoy ya registradas y los reprograma al abrir la app o al cambiar cualquier dato. Cada aviso trae "Ya la tomé" (registra la toma) y "Posponer 10 min".
- **Verificación:** backend 123 pruebas, móvil 132 pruebas, lint y verificación JS-only sin errores, expo-doctor 20/20; migración probada sobre una copia de la base real.
- **Pendiente del sprint:** probar en el teléfono el formulario, la voz y las notificaciones; registrar "pospuso" en la adherencia (RF-07).

### 2026-12-17 (tarde) · "Pospuso" y respaldo de voz con IA

- **Pospuso (RF-07):** el botón "Posponer 10 min" de la alarma ahora queda registrado (`POST /reminders/{id}/snoozed`, columna `snooze_count`). El inicio muestra "Pospusiste N alarmas".
- **Fallo corregido:** al posponer, la app se abría, se volvían a programar los avisos y se borraba la alarma pospuesta. Ahora la sincronización conserva las alarmas pospuestas hasta que la toma se registra.
- **IA-1:** si las reglas no entienden un comando nuevo, el backend consulta a Claude Haiku 5.5 (`llm_fallback.py`) con salida estructurada, 256 tokens, 5 s sin reintentos y un tope diario. Hay doble interruptor: `MEDIVOZ_AI_ENABLED` + `ANTHROPIC_API_KEY` en el servidor y "Usar IA para entender mejor" en Ajustes (apagado por defecto). La respuesta de la IA se valida (medicamento existente, hora válida) y `GET /voice/metrics` cuenta `resolved_by_ai`. Ver ADR-012.
- **Verificación:** backend 132 y móvil 136 pruebas en verde; lint limpio. Las pruebas usan un cliente falso: aún no se ha hecho una llamada real a la API.

## 2026-12-18 · Voz completa y despliegue

- **Escuchar (US21):**
  - Botón "Toca para hablar": graba con `expo-audio` y el servidor transcribe en `POST /voice/transcribe`.
  - Probado con audio real: unos 3 s por frase.
- **Alarmas con voz:** con la app abierta, o al tocar la notificación, MediVoz lee la alarma en voz alta.
- **Modelos:** un modelo por tarea, configurado por variables de entorno (ADR-013). IA-1 queda con Claude Haiku y la transcripción con OpenCode Go.
- **Seguridad:** token de API para cuando el servidor sea público.
- **Despliegue:** Dockerfile y docker-compose para el VPS.
- **Pruebas:** 141 en el backend y 145 en el móvil.

## 2026-12-23 · Conversación guiada y órdenes médicas (0.6.0)

- **Asistente:** pregunta lo que falta de a un dato, no inventa horas ni medicinas, corrige y borra medicinas con confirmación.
- **Medicinas:** se guardan aunque no estén en el catálogo o no se sepa la dosis; se elige cómo vienen (tableta, cápsula, jarabe, gotas, inyección, crema, inhalador), con dibujo propio.
- **Órdenes médicas:** foto, galería o PDF desde «Medicinas»; la persona revisa cada medicina antes de guardarla. Ver ADR-019.
- **Pruebas:** 262 en el backend y 267 en el móvil.
- **Micrófono y modelo de voz:** comparación de dispositivos económicos y de modelos de transcripción; el servidor ya acepta los modelos solo de transcripción (268 pruebas en el backend). Ver ADR-020 y `docs/propuesta-microfono-y-voz.md`.

## 2026-12-23 · Micrófono Bluetooth en Android y iPhone (0.7.0)

- **Ajustes:** se elige por dónde escucha MediVoz, y la prueba dice qué audífono oyó.
- **Si no hay audífonos:** la conversación sigue por el celular, con un aviso.
- **Pruebas:** 279 en el móvil. Falta probar con audífonos reales y en un iPhone. Ver ADR-021.

## 2026-12-24 · Familias separadas, QR y salud (0.8.0)

- **Acceso:** cada celular ve solo a sus personas; se conecta otro con un código QR. Ver ADR-022.
- **Salud:** síntomas y datos médicos de cada persona, también del cuidador. Ver ADR-023.
- **Voz:** un círculo animado distinto al escuchar, pensar y hablar, y la frase se envía cerca de un segundo antes. Ver ADR-024.
- **Publicación:** consentimiento, política de privacidad, borrado de datos, copias y firma propia. Ver ADR-025.
- **Pruebas:** 304 en el móvil y 461 en el backend.

## 2026-12-24 · Casos límite y rendimiento (0.8.1)

- **Hora del servidor:** usaba la hora universal y desde las 7 p. m. registraba las tomas en el día siguiente. Ahora usa la de Colombia.
- **Datos imposibles:** números enormes o texto dañado daban un error del servidor; ahora se rechazan. Los errores ya no repiten los datos enviados y el inventario tiene un tope de 100.000 unidades.
- **Sin conexión:** Hoy, la vista del cuidador y Salud vuelven a cargar solas cada 15 segundos. Si una toma no se guarda, el aviso sale donde la persona está mirando.
- **Rendimiento:** medido en un emulador de dos núcleos sin tarjeta gráfica, en segundos de procesador que gasta la app:

| Acción | 40 medicinas, Fluido | 8 medicinas, Fluido | 8 medicinas, Ahorro |
| --- | --- | --- | --- |
| Abrir la app (14 s) | 8,1 | 5,7 | 4,9 |
| Abrir Medicinas | 5,6 | 0,8 a 1,3 | 0,7 a 1,5 |
| Pantalla de voz, saludo y escucha (10 s) | 1,7 a 6,2 | 4,5 a 4,9 | 0,7 |

- **Celulares modestos:** con 3 GB de memoria o menos, MediVoz empieza en «Equilibrado», sin movimiento ni sombras: ya escuchando gasta 0,4 s de cada 10, frente a 2,6 s en «Fluido»; durante el saludo hablado gasta casi igual. La mayor parte es dibujo, que en un celular real hace la tarjeta gráfica. Las pantallas ya no se vuelven a dibujar si llegó lo mismo.
- **Pruebas:** 309 en el móvil y 471 en el backend. Falta medir en un celular real de gama baja.

## 2026-12-24 · Hoy sin internet (0.9.0)

- **Hoy, Medicinas y la vista del cuidador** se abren sin conexión con lo último guardado y dicen a qué hora se guardó.
- **Registrar sin internet:** «Ya me la tomé», «No la tomo hoy», posponer y deshacer funcionan sin conexión, también desde la alarma. Se envían solos al volver el internet, con la hora real. Ver ADR-026.
- **Elegir:** «Usar sin internet», en «Mis datos y celulares», guarda la copia en el celular o la borra.
- **Pruebas:** 329 en el móvil y 492 en el backend.

### Carga: muchas personas, medicinas y celulares

Servidor con 300 personas, 3.360 medicinas y 1,56 millones de tomas, en el computador de desarrollo:

| Medición | Antes | Después |
|---|---|---|
| 80 celulares a la vez, respuestas por segundo | 28 | 157 |
| 80 celulares a la vez, errores | 105 | 0 |
| 80 celulares a la vez, Hoy (mediana) | 31,3 s | 0,6 s |
| 200 celulares a la vez | no se midió | 0 errores, Hoy en 1,8 s |
| Consultas a la base para 40 medicinas | 43 | 4 |

- **Conexiones:** con más de 15 solicitudes a la vez el servidor se bloqueaba a sí mismo. Ya no hay ese límite, y leer no espera a quien escribe.
- **Descuento doble:** la misma toma registrada desde varios celulares a la vez podía descontarse dos veces. Ahora se descuenta una. Solo vale con un proceso de la API, como está desplegada.
- **Alarmas:** sonaba una por medicina. Con muchas personas el celular llenaba su cupo de 200 y quedaba cubierto solo unos dos días. Ahora suena una por persona y hora (ADR-027).
- **Textos:** el cuidador ve «9 personas tienen tomas atrasadas» y «Falta Losartán, Metformina y 12 más», no la lista completa.
- **Síntomas:** con 300 anotados, abrir Salud costaba 8,4 s de procesador en el emulador. Ahora muestra los 10 más recientes y «Ver más».

## 2026-12-24 · Código más ordenado (0.9.1)

- **Punto de partida:** el código repetido era poco (0,4 % de las líneas). Se trabajó solo en lo repetido y en los archivos que mezclaban tareas.
- **Servidor:** la conexión con la IA está en un solo módulo (`app/ai_client.py`), que usan la voz, la transcripción y las órdenes médicas. Las reglas de una medicina se escriben una vez y sirven para crear y para editar. El intérprete de comandos se dividió en entender, preguntar lo que falta y actuar.
- **App:** todos los formularios guardan y muestran errores con `useSave`. El plan de alarmas (`dosePlan.js`), los mensajes de la conversación (`useConversationMessages.js`) y los ajustes de grabación (`speechRecording.js`) quedaron en archivos propios.
- **Posponer:** si ya registraste una de las medicinas de una alarma, posponer repite solo las que faltan (ADR-027).
- **Comprobación:** la descripción de la API es idéntica a la anterior, así que la app 0.9.0 sigue funcionando. Pruebas: 330 en el móvil y 492 en el backend.

## Próximos pasos

1. Levantar backend y app en el dispositivo y hacer la QA manual del flujo completo, incluida la voz.
2. Integrar STT en la app (ADR-006) y medir la eficacia con `GET /voice/metrics`.
3. Notificaciones del dispositivo a la hora de cada toma, con posponer (RF-06, RF-07).
4. Registro de síntomas y reporte exportable de adherencia y consumo (RF-08, RF-12).
5. Fases 2, 5 y 6 del plan: encuestas, pruebas SUS y análisis.
