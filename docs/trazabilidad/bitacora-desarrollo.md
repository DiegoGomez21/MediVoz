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

## Próximos pasos

1. Levantar backend y app en el dispositivo y hacer la QA manual del flujo completo, incluida la voz.
2. Integrar STT en la app (ADR-006) y medir la eficacia con `GET /voice/metrics`.
3. Catálogo CUM local (RF-03) para que el PLN reconozca más medicamentos.
4. Adherencia completa (no tomó / pospuso), síntomas y reportes.
5. Fases 2, 5 y 6 del plan: encuestas, pruebas SUS y análisis.
