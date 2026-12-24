# Decisiones técnicas (ADR)

Cada decisión registra el contexto, las alternativas consideradas, lo elegido y sus consecuencias. Formato basado en *Architecture Decision Records*.

## ADR-001 · Patrón MVVM en la app móvil

- **Contexto:** el objetivo específico 1 exige una arquitectura MVVM que integre los módulos de planificación e inventario.
- **Decisión:** cada funcionalidad vive en `mobile/src/features/<feature>/` con tres piezas: la **Vista** (`<Feature>Screen.jsx`, solo presentación), el **ViewModel** (hook `use<Feature>ViewModel.js`, estado y acciones) y el **Modelo/servicio** (`<feature>Service.js`, acceso a la API).
- **Consecuencias:** las vistas se prueban simulando el servicio y los ViewModels se prueban sin interfaz. Ver `docs/architecture/mvvm.md`.

## ADR-002 · FastAPI + SQLite con módulos por funcionalidad

- **Contexto:** se necesita una API simple, tipada y fácil de probar para un MVP local.
- **Alternativas:** SQLite sin ORM (más simple, pero con SQL manual repetido) o SQLAlchemy (más estructura y migración futura a otro motor).
- **Decisión:** FastAPI + SQLAlchemy + SQLite; cada módulo con `router → service → repository → models/schemas`.
- **Consecuencias:** las reglas de negocio quedan en `service.py` y se prueban de extremo a extremo con `TestClient` y una base temporal por prueba.

## ADR-003 · JavaScript en lugar de TypeScript en el móvil

- **Contexto:** reducir la curva de aprendizaje del equipo.
- **Decisión:** solo JavaScript; el script `npm run check:js-only` impide que se cuelen archivos o dependencias de TypeScript.

## ADR-004 · PLN por reglas en el backend

- **Contexto:** el objetivo específico 5 pide interpretar instrucciones de voz y vincularlas con acciones. El plan menciona PLN en la nube sin almacenar datos personales.
- **Alternativas:**
  1. *LLM o servicio de NLU en la nube* (Dialogflow, un modelo de lenguaje): más flexible, pero con costo, dependencia de red y envío de datos de salud a terceros.
  2. *Modelo estadístico propio* (Rasa, spaCy): requiere un corpus de entrenamiento que aún no existe.
  3. *Reglas deterministas en español* (expresiones regulares y coincidencia aproximada).
- **Decisión:** opción 3 en `backend/app/modules/voice/nlp.py`. Normaliza el texto (minúsculas, sin tildes), detecta la intención por patrones ordenados, extrae la hora en lenguaje natural ("8 y media de la noche" → `20:30`) y el medicamento comparando contra los registrados, tolerando errores típicos del STT (`difflib`, similitud ≥ 0,8).
- **Consecuencias:** es explicable, sin costo, sin red y verificable con pruebas unitarias. La función `interpret()` es el contrato, así que se puede reemplazar por un modelo estadístico o un LLM si las pruebas con usuarios muestran frases no cubiertas; las métricas de `GET /voice/metrics` indican cuándo hace falta.

## ADR-005 · Alcance local-first del MVP

- **Contexto:** el plan completo incluye sincronización, multipaciente y notificaciones confiables, lo que no cabe en el tiempo disponible.
- **Decisión:** primero un MVP local con un solo usuario; autenticación, sincronización y notificaciones con la app cerrada quedan diferidas.
- **Consecuencias:** se puede demostrar el flujo completo y hacer pruebas de usabilidad antes; las funciones diferidas se documentan como trabajo futuro.

## ADR-006 · Síntesis y reconocimiento de voz en el dispositivo

- **Contexto:** el plan proponía Google Speech-to-Text y Text-to-Speech en la nube, con un costo estimado de $31.475 al mes.
- **Decisión (TTS):** `expo-speech`, que usa el motor de voz del propio Android. Funciona en Expo Go, sin costo y sin enviar datos.
- **Decisión (STT), provisional:** mientras se integra el reconocimiento en la app, el campo de texto del asistente acepta el dictado del teclado de Android (Gboard), que ya transcribe en el dispositivo.
- **Opciones para el STT integrado:**
  1. `expo-speech-recognition`: reconocimiento nativo del sistema, gratis, pero exige una *development build* (no funciona en Expo Go).
  2. Grabar audio con `expo-av` y enviarlo al backend para transcribirlo con Google Speech-to-Text: más control, pero con costo y envío de audio a la nube.
- **Consecuencias:** el backend recibe solo texto, así que cualquiera de las dos opciones se conecta sin cambiar el PLN.

## ADR-007 · Catálogo CUM como subconjunto local con autocompletado

- **Contexto:** el plan (sección 5.7) pide registrar y buscar medicamentos con la base oficial del CUM del INVIMA, con búsqueda local por autocompletado y actualización manual.
- **Alternativas:**
  1. *Consultar la API de Datos Abiertos en cada búsqueda:* siempre actualizado, pero depende de internet y es lento para autocompletar.
  2. *Empaquetar el catálogo dentro de la app móvil:* funciona sin backend, pero duplica datos y obliga a publicar la app para actualizarlo.
  3. *Subconjunto local en la base SQLite del backend,* sembrado desde un CSV versionado y actualizable a petición.
- **Decisión:** opción 3. `backend/app/modules/catalog/` guarda 1.525 productos vigentes de 34 principios activos de uso crónico. El importador agrupa las filas oficiales (una por principio activo y por rol) en un producto y deja un solo registro por producto, concentración, forma y titular, porque muchos códigos CUM solo difieren en el empaque. La búsqueda ignora tildes, coincide al inicio de palabra, corrige errores de escritura con la palabra más frecuente del catálogo y reúne en una sola sugerencia el mismo genérico de varios laboratorios.
- **Elemento de interfaz:** campo de texto con lista de sugerencias debajo, dentro del flujo de la pantalla. Se prefirió a un selector desplegable o a una pantalla de búsqueda aparte porque el teclado no la tapa, no se recorta en pantallas pequeñas y deja escribir el medicamento a mano cuando no está en el subconjunto.
- **Privacidad:** la búsqueda viaja por `POST`, así lo que el usuario escribe no queda en las URL ni en los registros del servidor, igual que los comandos de voz (RNF-02).
- **Consecuencias:** el autocompletado responde en milisegundos y sin internet. El subconjunto no cubre todos los medicamentos; por eso el texto libre sigue permitido y el medicamento guarda el código CUM solo cuando se eligió del catálogo. Los nombres y concentraciones conservan las inconsistencias de la fuente oficial.

## ADR-008 · Un registro de toma por recordatorio y día

- **Contexto:** la app recordaba las tomas confirmadas solo en memoria; al reabrirla se podía confirmar otra vez y descontar el inventario dos veces. Además, un recordatorio en pausa desaparecía sin forma de reanudarlo.
- **Decisión:** `DoseLog` guarda el día local al que pertenece la toma (`scheduled_date`) y las unidades descontadas (`units_deducted`). Hay un registro por recordatorio y día con estado `taken` o `skipped`; `GET /reminders/today` devuelve cada recordatorio con su estado. Confirmar es idempotente, cambiar de omitida a tomada reutiliza el registro, y deshacer lo borra y devuelve las unidades.
- **Adherencia:** `GET /reminders/adherence` divide las tomas confirmadas entre las que debían hacerse. Como no se versiona el historial de horarios, cada día pasado se evalúa con los recordatorios actuales (activos y creados ese día o antes) más las tomas registradas; las de hoy que aún no llegan a su hora no cuentan.
- **Consecuencias:** el estado sobrevive a reinicios y es el mismo por botón y por voz. El "día" es el del equipo que ejecuta la API, válido para el MVP local (ADR-005). La adherencia de días anteriores a un cambio de horario es aproximada; el reporte formal necesitará historial de horarios.

## ADR-009 · Ajustes en el dispositivo y perfil de rendimiento

- **Contexto:** el plan pide accesibilidad con texto ajustable y contraste (RNF-01); las pruebas se harán en teléfonos de gama baja de adultos mayores, donde las animaciones pueden recargar la app.
- **Decisión:** los ajustes viven en `mobile/src/settings/settingsStore.js`, un almacén externo leído con `useSyncExternalStore` y guardado con AsyncStorage. `useTheme()` deriva de ellos el tema: escala tipográfica (los títulos crecen la mitad que el texto de lectura), paleta de alto contraste con bordes, sombras y nivel de movimiento. El perfil de rendimiento tiene tres niveles: **Fluido** (animaciones completas), **Equilibrado** (solo atenuaciones) y **Ahorro** (sin animaciones ni sombras); si el teléfono pide reducir movimiento, Fluido se comporta como Equilibrado.
- **Reglas de animación:** solo se animan opacidad y transformaciones, que no recalculan el diseño; no se anima el cambio de pestaña ni la entrada de las listas al abrir una pantalla, solo los elementos que el usuario agrega o quita. Los valores salen de la guía `expo-animation`.
- **Consecuencias:** no hace falta un proveedor de contexto, los servicios (voz, vibración) leen los ajustes sin hooks y las pruebas no necesitan envoltorios. Los estilos se generan una vez por tema con `makeStyles`.

## ADR-010 · Pauta de dosificación en el medicamento

- **Contexto:** el usuario pidió registrar la frecuencia de uso con fechas de inicio y fin. Antes, "3 veces al día" exigía crear 3 recordatorios a mano y un tratamiento de 7 días seguía sonando indefinidamente.
- **Alternativas:**
  1. *Pauta en el formulario de recordatorios:* sin cambios de modelo, pero sigue obligando a crear una toma por hora.
  2. *Tabla nueva de pautas:* más normalizada, pero duplica lo que ya guardan los recordatorios.
  3. *Pauta como JSON en el medicamento y recordatorios generados a partir de ella.*
- **Decisión:** opción 3. `Medication.schedule` guarda la pauta tal como se escribió (inspirada en el tipo `Timing` de HL7 FHIR: frecuencia, horas, cantidad y límites). Al guardar, `sync_schedule_reminders` actualiza en su lugar los recordatorios cuya hora se mantiene, desactiva los que sobran si tienen tomas registradas (para conservar la adherencia) y borra los demás. Los recordatorios tienen `start_date`, `end_date` e `interval_days`; `is_scheduled_on` los respeta. Cantidades y existencias admiten medias unidades.
- **Consecuencias:** un paso para el usuario y un solo origen de verdad para las horas. Los recordatorios creados antes o por voz siguen funcionando como tratamiento continuo; si luego se edita la pauta del medicamento, la pauta manda. "Cada X horas" solo acepta intervalos que dividen el día (4, 6, 8, 12, 24).

## ADR-011 · El asistente de voz pregunta lo que falta sin guardar estado

- **Contexto:** "Recuérdame tomar el ibuprofeno" sin hora fallaba. Pedir el dato que falta hace al asistente más natural, pero recordar la conversación en el servidor contradice RNF-02.
- **Decisión:** la respuesta incluye un objeto `pending` (intención, dato que falta, lo ya conocido y el número de intento); la app lo guarda en memoria y lo reenvía con la siguiente frase. El backend lo valida y lo combina con lo que extrae de la nueva frase. Se pregunta como máximo dos veces; "cancelar", "no" u "olvídalo" descartan la pregunta.
- **Consecuencias:** el servidor sigue sin estado y sin texto del usuario. Una pregunta no cuenta como fallo en las métricas; la acción completada cuenta una vez.

## ADR-012 · La IA solo respalda a las reglas de voz, con permiso y en el servidor

> Actualizado por ADR-014 (2026-12-18): la app conversa con el agente de `POST /voice/chat`, y IA-1 usa `muse-ember-1.1` por OpenCode Go en lugar de Claude.

- **Contexto:** las reglas de `nlp.py` no entienden frases fuera de sus patrones. Hay créditos de la API de Claude y se quiere un uso barato y acotado.
- **Decisión:** si las reglas devuelven `desconocido` en un comando nuevo, el backend consulta a Claude Haiku 5.5 (`llm_fallback.py`) con salida estructurada (intención, `medication_id`, hora), 256 tokens, sin razonamiento extendido, 5 s de espera, sin reintentos y un tope diario (`MEDIVOZ_AI_DAILY_LIMIT`, 200 por defecto). Solo actúa con `MEDIVOZ_AI_ENABLED=true`, `ANTHROPIC_API_KEY` en el servidor y el permiso de la persona (`allow_ai`, interruptor de Ajustes apagado por defecto). La respuesta se valida contra los medicamentos reales y el formato de hora; cualquier error deja la respuesta de las reglas.
- **Consecuencias:** la clave nunca llega a la app; con la IA apagada el sistema funciona igual. La frase sí viaja a Anthropic (se informa en Ajustes) pero MediVoz no la guarda (RNF-02). `resolved_by` en las métricas permite comparar reglas e IA en la evaluación. El tope diario vive en memoria y se reinicia con el servidor.

## ADR-013 · Un modelo por tarea, configurado en el servidor (2026-12-18)

**Contexto:** la app debía escuchar, entender y hablar desde Expo Go, sin compilar módulos nativos y con poco gasto.
**Decisión:**
- **Escuchar:** el teléfono graba (`expo-audio`) y el servidor transcribe con un modelo de audio detrás de cualquier endpoint con formato de OpenAI (`MEDIVOZ_STT_*`).
  El modelo es `mimo-v2.6-flash`, sin razonamiento y con los nombres de los medicamentos de la persona como pista.
- **Entender:** las reglas primero y, si no entienden, Claude Haiku 5.5 (`MEDIVOZ_AI_*`).
- **Hablar:** la voz del teléfono (`expo-speech`), también para leer las alarmas.
- **Gasto:** cada tarea tiene su tope diario.
- **Exposición pública:** con dominio, la API exige un token (`MEDIVOZ_API_TOKEN`) hasta tener login (US26).

**Alternativas:** el reconocedor nativo de Android con `expo-speech-recognition` no funciona en Expo Go. `gemini-4-argon` también transcribe bien, pero tarda 3,5 s, cuesta 250 veces más y guarda los datos 55 días. La primera prueba de MiMo pareció fallar porque el dictado llega en `reasoning_content` y no en `content`.
**Consecuencias:**
- El audio sale del teléfono hacia el proveedor elegido, y Ajustes lo explica. Con MiMo por OpenCode Go no hay retención de datos (ZDR).
- Con la app cerrada, la alarma suena pero no habla: para eso hace falta una compilación nativa.

## ADR-014 · Conversación manos libres con un agente que usa herramientas (2026-12-18)

**Contexto:** el usuario objetivo es un adulto mayor poco acostumbrado a pantallas. Tocar para hablar, tocar para enviar y leer cada respuesta era demasiado. Además, las reglas solo cubrían siete intenciones: no podían sumar inventario comprado, crear un medicamento ni responder fuera de su tema.
**Decisión:**
- **Llamada:** un toque en "Hablar" abre el micrófono. El teléfono mide el ruido del cuarto en los primeros 400 ms y toma como voz lo que suba 12 dB sobre ese nivel. Envía la frase tras 1,4 s de silencio. Responde en voz y vuelve a escuchar sin otro toque, hasta "Terminar", una despedida o 7 s sin hablar. Nunca graba mientras habla.
- **Agente:** `POST /voice/chat` recibe la conversación que guarda la app y responde con un modelo que usa herramientas sobre los servicios existentes: tomas, inventario, medicamentos, recordatorios, próxima toma y adherencia. Toma todo dato de una herramienta, confirma los cambios grandes o ambiguos, da solo información general de salud y manda al 123 ante una emergencia. Dos reglas no dependen del modelo, porque a veces las saltaba: la llamada solo termina si la persona se despidió, y bajar un inventario a menos de la mitad exige que la persona lo confirme.
- **Proveedor:** el autor decidió usar solo la suscripción de OpenCode Go, sin Claude. El agente, la transcripción e IA-1 usan la misma clave de OpenCode Go.
- **Modelo:** se eligió midiendo con `scripts/agent_bench.py` sobre 11 escenarios y una base temporal. Es `gpt-6-luna` sin pensar: acertó 44/44 en 4 corridas, con una mediana de 2,1–3,1 s y unos 0,0002 USD por turno.
- **Voz:** la del teléfono, en este orden: Colombia, Latinoamérica, EE. UU. y México. Se descartó la de España.

**Alternativas:**
- `glm-5.3-flash` (33/33, 1,8–2,3 s) y `muse-ember-1.1` (22/22, 2,1–2,3 s) son igual de buenos. El primero cuesta el doble; el segundo no acepta `none` y pide `MEDIVOZ_AGENT_THINKING=adaptive` con esfuerzo `minimal`.
- Los modelos grandes de OpenCode (`mimo-v2.6-pro`, `deepseek-v4-pro`, `glm-5.4`, `qwen3.7-plus`) acertaron 11/11, pero tardan más y cuestan de 3 a 20 veces más. En estas tareas un modelo pequeño con herramientas basta.
- `deepseek-v4.1-flash` omitió dos veces el 123 ante un síntoma.
- Claude Sonnet 5.5 (32/33, 3,4 s) y Haiku 5.5 (33/33, 1,8 s) también sirven, pero quedaron fuera por la decisión de proveedor.
- Una voz del servidor (Deepgram Aura-2 `es-co`, Azure `es-CO`) suena mejor, pero necesita una cuenta del proveedor (US29).

**Consecuencias:**
- El servidor sigue sin guardar texto ni historial (RNF-02). La conversación viaja a OpenCode Go solo con el permiso de IA activo, y Ajustes lo dice.
- Cualquier fallo, negativa, demora de más de 12 s o el tope diario devuelve la respuesta de las reglas.
- Los umbrales de silencio no se han probado en un cuarto ruidoso. "Enviar ya" y el tope de 60 s son la salida.
- Los adultos mayores con poco aliento hacen pausas para respirar a mitad de frase. Con 1,4 s de silencio la app cortaba la instrucción, así que la frase ahora termina tras 2,5 s de silencio. El servidor acepta hasta un minuto de audio, que en wav ocupa unos 2,6 MB en base64.

## ADR-015 · El servidor protege la conversación de lo que el modelo olvida o supone (2026-12-22)

**Contexto:** al probar conversaciones largas aparecieron cinco fallos que ponían en riesgo el registro. Decir dos veces "ya me tomé el losartán" a las 8:05 gastaba también la toma de las 8 de la noche. El modelo se confirmaba a sí mismo una toma extra. Al preguntar otra cosa, repetía una compra ya anotada: pasó en 19 de 20 intentos con la misma conversación. Al contestar una alarma, no sabía de qué medicina se hablaba. Y si el proveedor fallaba después de guardar, las reglas volvían a ejecutar la misma frase.
**Decisión:**
- Una toma se asigna primero a las que ya tocaban (hasta 60 minutos antes de su hora). Si ya hay una registrada y la siguiente aún no toca, no se registra sin confirmación.
- Una confirmación solo vale si MediVoz acaba de preguntar y la persona responde que sí. Lo comprueba el servidor.
- El modelo recibe una sola petición abierta: la última frase. Lo anterior va en las instrucciones como conversación ya atendida.
- Cada turno incluye la situación de ahora: medicinas, cantidades, horas, tomas de hoy y la alarma que se contesta. Las cuatro herramientas que solo consultaban esos datos se quitaron.
- Si el proveedor falla después de guardar algo, la respuesta es lo que se guardó.
- Herramientas nuevas: `omitir_toma`, `deshacer_toma`, `cambiar_horario` y `posponer_alarma` (esta la ejecuta el teléfono).
- En la llamada, MediVoz pide que le repitan hasta dos veces, insiste una vez si nadie contesta, dice "Dame un momento" a los 4 s, se puede interrumpir y muestra lo que el servidor confirmó que guardó.

**Medición:** `scripts/agent_bench.py`, 19 escenarios, `gpt-6-luna`: 57/57 en 3 corridas, con una mediana de 2,2–2,3 s. La repetición de la compra bajó de 19/20 a 0/20.
**Consecuencias:** borrar medicinas y cambiar la dosis siguen siendo solo de pantalla, a propósito. Con las reglas (sin permiso de IA o sin proveedor), una frase con dos pedidos puede entenderse a medias.

## ADR-016 · Escuchar en una casa real: voz sin aliento, ruido y foco (2026-12-22)

**Contexto:** las pruebas de voz usaban frases limpias. `backend/scripts/voice_bench.py` crea grabaciones difíciles (voz mayor, sin aliento, muy baja, con ventilador, calle, cocina, música, televisor o familia) con voces sintéticas y mide cuántas quedan útiles. Mostró cuatro problemas: con ruido, el micrófono de Android casi nunca detectaba el final de la frase; el servidor transcribía el televisor; el modelo de audio escribía medicinas que nadie dijo, copiadas de la lista de ayuda; y a veces perdía el «no».
**Decisión:**
- El fin de la frase se decide comparando con el ruido del cuarto y con la voz de quien habla, sin niveles fijos. Sirve con el pico que mide Android y con el promedio que mide iPhone.
- El servidor quita el ruido constante (12 dB), sube la voz con una sola ganancia y baja el cuarto en las pausas. Todo relativo a cada grabación.
- La instrucción del modelo pide a la persona más cercana al teléfono e ignorar televisor y otras voces.
- Una respuesta que solo enumera medicinas de la lista («Losartán, Metformina.») se descarta y se pide repetir.
- **Una toma solo se registra si la persona dijo que la tomó o contestó a esa pregunta.** Lo comprueba el servidor, no el modelo. Una pregunta («¿cuántas me quedan?») no puede cambiar ningún dato.
- El teléfono borra cada grabación al terminar la frase, aunque falle el envío, y al abrir la app borra las que hayan quedado (RNF-02).

**Medición:**
- Fin de la frase, 192 escuchas con grabaciones que no se usaron para ajustar: las que nunca terminaban bajaron de 67 a 8, y las cortadas antes de tiempo, de 5 a 2.
- Transcripción útil: 133 de 192 frente a 128 antes, una diferencia que está dentro de la variación entre corridas. La mejora clara es en voz muy baja (de 10 a 14 de 16) y en no transcribir un televisor solo.
- Al preguntar «¿cuántas pastillas de losartán me quedan?», el modelo registraba una toma en 4 de 14 intentos; ahora, 0 de 14.
- `agent_bench.py`, ahora con 24 escenarios: 24/24.

**Consecuencias:** un televisor tan fuerte como la voz sigue sin entenderse (0 de 16): MediVoz pide repetir. Los golpes de cocina seguidos pueden alargar la escucha; queda el botón «Ya terminé». Quitar la lista de medicinas empeoró los nombres (88 de 192) y el modelo grande no fue mejor y rechazó peticiones por límite de uso. Las voces son sintéticas: falta probar con personas mayores.

## ADR-017 · Voces colombianas reales y alarmas con el celular bloqueado (2026-12-22)

**Contexto:** las pruebas de ADR-016 usaban voces sintéticas. Con 19 grabaciones reales de colombianos (`ylacombe/google-colombian-spanish`, 10 mujeres y 9 hombres, frases leídas) apareció un fallo que aquellas escondían: el servidor contestaba «no hay voz» en 7 de 19 grabaciones limpias. Además, las alarmas dependían de que Android no hubiera cerrado la app, no sonaban en silencio y se perdían si el celular estaba apagado a la hora de la toma.
**Decisión:**
- La instrucción para transcribir ya no pide juzgar primero si hay alguien cerca. Transcribe la voz más cercana y solo contesta «sin voz» cuando no hay ninguna.
- Un televisor solo ahora sí se transcribe. Lo descarta el agente: responde «No te entendí», no cambia ningún dato y, a la tercera frase seguida que no es para él, cuelga. Sin ese tope la llamada quedaría abierta gastando turnos.
- Las alarmas de 14 días (antes 7) se programan como las del reloj de Android, que el ahorro de batería no retrasa, con un sonido de 17 segundos.
- Un módulo nativo propio, `mobile/modules/dose-alarm`, marca cada aviso como alarma (sin eso, Android 17 lo calla en silencio) y, al encender el celular, hace sonar las tomas de las últimas dos horas. Las más antiguas quedan como atrasadas en la app: avisar tarde podría juntar dos dosis.
- Ajustes permite elegir la voz, el tono, la velocidad y el volumen, y probar la alarma con el celular bloqueado.

**Medición:**

| Voces reales, mismo audio | Antes (1 corrida) | Ahora (2 corridas) |
|---|---|---|
| Limpias | 12 de 19 | 36 de 38 |
| Limpias y con siete dificultades (volumen bajo, sin aliento, ruidos) | 44 de 152 | 189 de 304 |

- Voces sintéticas: 129 de 192, frente a 133 antes; está dentro de la variación entre corridas.
- Pedir una segunda transcripción cuando contesta «sin voz» no se usó: gastaba más y terminaba transcribiendo el televisor.
- `agent_bench.py`, ahora con 25 escenarios: 25/25 en 2 corridas.
- Emulador con Android 17: la alarma sonó con la pantalla apagada, en silencio y con la app cerrada; volvió a quedar programada tras reiniciar; y una que pasó mientras estaba apagado sonó al encender.

**Consecuencias:**
- Un celular apagado no puede sonar: avisa al encender. Tras encender, Android tarda cerca de un minuto en devolver las alarmas.
- Si alguien usa «Forzar detención», Android no avisa hasta abrir la app. En Xiaomi puede hacer falta activar «Inicio automático».
- `USE_EXACT_ALARM` obliga a justificar en Google Play que la app es de alarmas.
- Sin aliento y con ventilador a la vez sigue siendo difícil: 6 de 38.
- Las grabaciones son frases leídas de tema general, no de adultos mayores. `docs/pruebas/grabaciones-adultos-mayores.md` explica cómo grabarlos y medir. No se ha probado en un teléfono físico.

## ADR-018 · Temas de color y fondo oscuro con tarjetas claras (2026-12-22)

- **Contexto:** los colores fuertes cansaban la vista, pero la app debe seguir siendo legible para adultos mayores y conservar una opción cercana al logo.
- **Decisión:** `mobile/src/theme/colors.js` define tres temas con las mismas claves: **Verde** (principal, tonos suaves), **Azul** (azul y amarillo del logo) y **Contraste** (negro sobre blanco con bordes, antes «Colores más fuertes»). Cada uno tiene una variante con fondo oscuro en la que las tarjetas siguen claras. Lo que se dibuja directo sobre el fondo usa las claves `onCanvas`, `onCanvasMuted`, `canvasAccent` y `canvasLine`; lo que va en una tarjeta, `ink` e `inkMuted`.
- **Verificación:** `colors.test.js` calcula los contrastes de los seis casos: 4,5:1 o más en los textos, 3:1 o más en botones y controles, y 7:1 o más en Contraste con fondo claro.
- **Consecuencias:** quien usaba el contraste fuerte lo conserva al actualizar; los demás pasan al verde. El fondo oscuro se enciende a mano, no sigue el ajuste del celular. El ícono, la pantalla de carga y la página de descarga conservan el azul del logo.

## ADR-019 · El asistente guía paso a paso y lee órdenes médicas (2026-12-23)

- **Contexto:** en una conversación real, el asistente culpó a la persona («No te entendí»), creó alarmas a horas que nadie dijo y no guardó una medicina que no estaba en el catálogo. Las transcripciones eran en su mayoría correctas: falló el agente, no el reconocimiento de voz.
- **Decisión:**
  - El agente pide un dato por vez y conserva la petición abierta. El servidor comprueba que la medicina y la hora hayan sido dichas; si no, pregunta. Borrar exige un «sí» a la pregunta sobre esa medicina.
  - Una medicina que no está en el catálogo se guarda con el nombre dicho. La dosis es opcional («Dosis sin anotar»). Si hay una sola presentación, se usa.
  - `POST /orders/read` lee fotos o PDF con el modelo del agente. No guarda el archivo ni las medicinas: la persona revisa cada una junto a la foto. Lo que no está en el catálogo o genera duda se marca para comparar con el papel.
  - La transcripción recibe la última pregunta del asistente como ayuda; si el modelo la devuelve como respuesta, se descarta.
- **Medición:**
  - `agent_bench.py`, 33 escenarios en 2 corridas: 66 de 66. Los escenarios de guía, con el agente anterior: 1 de 7.
  - `voice_bench.py --answers`, 72 grabaciones sintéticas de respuestas cortas: 44 útiles sin la pregunta y 51 con ella, una corrida cada una. `mimo-v2.6-pro` también dio 51, tardó más y con ruido a veces escribió comentarios propios; sigue `mimo-v2.6-flash`.
  - Una orden de prueba, en foto y en PDF: cinco medicinas en 5 a 7 segundos.
- **Consecuencias:**
  - Con una foto borrosa el modelo leyó un nombre inventado como el de otra medicina real. Por eso nunca se guarda sin confirmar.
  - No se ha probado con órdenes reales ni con letra de médicos.
  - Los nombres poco comunes siguen siendo lo más difícil de oír («glibenclamida»); el catálogo propone el parecido y el asistente lo confirma.
  - Si Android cierra la app mientras la cámara está abierta, por poca memoria, hay que tomar la foto otra vez.

## ADR-020 · Modelo solo de transcripción y micrófono cerca de la persona (2026-12-23)

- **Contexto:** con ruido, sin aliento o lejos del celular, la transcripción pierde las palabras importantes. Hoy transcribe un modelo de chat que oye (`mimo-v2.6-flash`), incluido en OpenCode Go.
- **Decisión:**
  - El servidor acepta modelos solo de transcripción: si el nombre contiene «whisper» o «transcribe», usa `/audio/transcriptions` con el idioma, los nombres de las medicinas y la última pregunta como texto previo. Se descartan las frases que Whisper escribe sobre ruido («Suscríbete al canal»).
  - Modelo propuesto: `whisper-large-v3-turbo` en OpenCode. **Pendiente:** se paga del saldo, que está vacío; hasta entonces sigue `mimo-v2.6-flash`.
  - Dispositivo propuesto: primero medir con audífonos Bluetooth; si mejora, probar un Inrico B01. El M5StickS3 queda como prototipo, porque hay que modificar su programa para que el servidor inicie el recordatorio. Detalle en `docs/propuesta-microfono-y-voz.md`.
- **Medición** (mismos audios y misma limpieza, una corrida; Whisper y Parakeet en el PC, con pesos comprimidos a int8):

| Audios | mimo-v2.6-flash (actual) | whisper-large-v3-turbo | Parakeet TDT 0.6B v3 |
|---|---|---|---|
| Voces colombianas reales, con ocho condiciones | 94 de 152 | 146 de 152 | 127 de 152 |
| Frases sintéticas difíciles | 67 de 96 | 85 de 96 | 55 de 96 |
| Respuestas cortas sintéticas | 51 de 72 | 50 de 72 | 47 de 72 |

  - Mismo ruido, frases sin aliento, modelo actual: celular a 2 m, 3 de 32; micrófono a 25 cm, 30 de 32; a 25 cm con calidad de Bluetooth antiguo (8 kHz), 31 de 32.
- **Consecuencias:**
  - El modelo alojado en OpenCode puede dar algo distinto al medido en el PC: hay que repetir `voice_bench.py` al activarlo.
  - Las voces reales son grabaciones públicas leídas, no de adultos mayores, y los modelos abiertos pudieron conocerlas en su entrenamiento.
  - Whisper tarda 8 a 12 s por frase en un procesador de 6 núcleos: no sirve en el servidor sin tarjeta gráfica. Parakeet tarda menos de 1 s, pero transcribe el televisor en vez de la persona.
  - «Glibenclamida» falla en todos. El modelo actual llegó a escribir otra medicina real («ibuprofeno», «rivaroxabán»); los otros escriben un nombre parecido, que el catálogo puede corregir.

## ADR-021 · Elegir el micrófono: celular o audífonos Bluetooth (2026-12-23)

- **Contexto:** con ruido, un micrófono cerca de la boca mejora mucho más que cambiar de modelo (ADR-020). La app siempre grababa por el celular en Android.
- **Decisión:**
  - En Ajustes, «Micrófono» se elige entre «Celular» (por defecto) y «Audífonos Bluetooth». La prueba del micrófono dice por cuál oyó.
  - Si los audífonos no están conectados, la llamada sigue por el celular y se avisa una vez.
  - **iPhone:** se usa `setInput` de `expo-audio`, después de preparar la grabación. No requiere código propio.
  - **Android:** módulo propio `mobile/modules/bluetooth-microphone`. `setInput` de `expo-audio` 58 entrega el dispositivo de entrada a `setCommunicationDevice`, que solo acepta el de salida, y falla desde Android 12.
  - El audífono pasa a modo llamada solo mientras la persona habla. La respuesta suena por la salida normal del celular.
- **Verificación:** pruebas automáticas de los dos sistemas. **Pendiente:** ningún audífono real, ni un iPhone.
- **Consecuencias:**
  - En Android, abrir el micrófono Bluetooth tarda cerca de un segundo por turno; la pantalla dice «Conectando tu micrófono...» y no «Te escucho».
  - Un aparato que solo haga llamadas y no reproduzca música (posible en el Inrico B01) puede oír a la persona, pero la respuesta saldría por el celular.
  - En Expo Go para Android no está el módulo: se usa el micrófono del celular.

## ADR-022 · Cada celular ve solo a sus personas (2026-12-24)

- **Contexto:** todos los instaladores comparten el mismo token, así que cualquiera con la app podía ver los datos de todas las familias.
- **Decisión:**
  - Cada celular recibe una clave propia la primera vez. El servidor guarda solo su huella (SHA-256); el celular la guarda cifrada. No hay cuentas ni contraseñas: un adulto mayor no tiene que escribir ninguna.
  - Un celular se une a una persona con un permiso: la persona misma, cuidador o familiar. El servidor rechaza los cambios del familiar y responde «no existe» si la persona es de otra familia.
  - Para conectar otro celular se muestra un código QR (u 8 letras y números) que sirve una vez, durante 15 minutos.
  - Las personas guardadas antes de este cambio no pertenecen a ningún celular. El administrador crea su primer código con `python -m app --invite [id]` en el servidor (24 horas).
- **Consecuencias:**
  - La versión 0.7.0 y anteriores dejan de funcionar al publicar este servidor.
  - Quien pierde su único celular necesita que el administrador le cree un código.
  - El inicio de sesión con Google (US26) deja de ser necesario para separar los datos.

## ADR-023 · Síntomas y datos médicos (2026-12-24)

- **Decisión:** cada persona tiene síntomas (qué, qué tan fuerte, nota, fecha) y datos médicos opcionales. El cuidador puede llevar los suyos aparte de los de quienes cuida. También se anotan hablando.
- **Límite:** MediVoz anota y muestra; no diagnostica. Ante señales de urgencia dice que se llame al 123.

## ADR-024 · Final de la frase según cómo habla la persona (2026-12-24)

- **Contexto:** esperar siempre 2,5 s en silencio (ADR-016) hacía lenta la conversación.
- **Decisión:** la frase termina con 1,5 s de silencio. Si la persona ya hizo una pausa de 0,7 s o más entre palabras, MediVoz espera 2,5 s. En Ajustes se elige esperar poco, normal o mucho.
- **Medición:** en Chrome, desde que se calla hasta que se envía el audio: 1,8 s, contando el cierre de la grabación. Falta medir con personas.
- **Consecuencia:** quien hace su primera pausa larga después de hablar seguido puede quedar cortado; para esa persona está «Mucho».

## ADR-025 · Consentimiento, firma y copias (2026-12-24)

- **Consentimiento:** nada se guarda ni se envía antes de aceptar. Se puede aceptar sin enviar la voz; en ese caso el servidor también rechaza las grabaciones. La política está en `/privacidad`.
- **Firma:** los instaladores usan una llave propia, fuera del repositorio (`~/medivoz-firma` o `MEDIVOZ_SIGNING_DIR`). Si se pierde, no se puede actualizar la app instalada. Pasar de la llave de pruebas a esta obliga a desinstalar una vez.
- **Copias:** el servidor guarda copias de la base en `MEDIVOZ_BACKUP_DIR`. Están en el mismo servidor: no protegen si se pierde la máquina.
- **Pendiente:** revisión legal de la política (Ley 1581) y aval de la universidad.

## ADR-026 · Tomas sin internet (2026-12-24)

- **Contexto:** sin conexión, la app no mostraba las tomas del día ni dejaba registrarlas.
- **Decisión:** el celular guarda una copia de las personas, las medicinas, los horarios y las tomas de hoy (`mobile/src/api/offline.js`). Cada registro queda primero en una lista en el celular y se envía en orden (`pendingDoses.js`). Si el día cambió, el de hoy se arma con los horarios guardados.
- **Hora real:** el celular dice hace cuántos segundos se registró (`?ago=`), no la hora, porque su reloj puede estar mal. El servidor acepta hasta 30 días.
- **Choques:** si otra persona registró la misma toma después, se conserva el registro más reciente.
- **Privacidad:** «Usar sin internet» viene encendido y se explica al aceptar (versión 2 del consentimiento, que se vuelve a pedir). Al apagarlo, o al desconectar el celular, se borra la copia. Las tomas pendientes no llevan nombres.
- **Límites:** agregar o cambiar medicinas, anotar síntomas y hablar con MediVoz siguen necesitando internet. Un cambio hecho desde otro celular no se ve hasta volver a tener conexión; por eso el aviso dice a qué hora se guardó la copia. La copia no se cifra aparte: la protege Android, que no deja que otras apps la lean.

## ADR-027 · Una alarma por hora (2026-12-24)

- **Contexto:** cada medicina tenía su propia alarma. Quien toma ocho pastillas a las 8:00 oía ocho alarmas seguidas y tenía que contestar cada una.
- **Decisión:** las medicinas de una persona a la misma hora comparten una alarma, que las nombra todas. «Ya me las tomé» las registra juntas, con el botón o hablando.
- **Voz:** la app envía las tomas de la alarma (`alarm_reminder_ids`). El asistente las registra todas con una herramienta (`registrar_alarma`) que solo existe si la alarma tiene varias; «todas menos la metformina» registra las demás. Sin IA, las reglas piden decirlas una por una en ese caso.
- **Compatibilidad:** `alarm_reminder_id` sigue funcionando para la app anterior.
- **Posponer:** desde la 0.9.1 solo repite las medicinas que faltan. Si no se puede consultar el día, repite todas: es mejor avisar de más que callar.
