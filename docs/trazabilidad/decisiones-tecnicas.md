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
