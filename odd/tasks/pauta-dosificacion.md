# Pauta de dosificación, voz que pregunta y puntos de IA

Objetivo: registrar la frecuencia, cantidad y duración de cada medicamento y generar sus recordatorios; que el asistente de voz pida lo que falta. Rama: `main` (sin commits: el árbol ya tiene trabajo previo sin versionar). Pruebas: pytest (backend), Jest (móvil).

## Specs

- **S1.** "En el formulario de añadir productos debería poder añadir la frecuencia de uso y eso no solo como registrarla y tener unas fechas de inicio o fin". Frecuencias: varias veces al día, cada X horas, días de la semana, cada X días, solo cuando lo necesite. Cantidad por toma con medias tabletas. Inicio (hoy por defecto) y duración: continuo, por N días o hasta una fecha. Indicaciones opcionales. (Decisión 1a, 2a, 3a, tomada por el asistente tras "Adelante hazlo".)
- **S2.** Al guardar el medicamento se crean sus recordatorios; al terminar el tratamiento deja de avisar; adherencia y días de cobertura respetan las fechas. Recordatorios existentes = tratamiento continuo.
- **S3.** "que medivoz pregunté información faltante forma parte de hacerlo inteligente": si un comando de voz no trae un dato obligatorio, el asistente lo pregunta y continúa con la siguiente respuesta, sin guardar el texto del usuario (RNF-02).
- **S4.** "dime en qué puntos necesitamos conectar IA y averigua que y donde podemos hacerlo y conectarlo, por ahora tengo una api de Claude con créditos" — documento con puntos de IA, modelo económico y alcance delimitado.
- **S5.** "solicitao o registra que tenemos que generar un login con Google" — registrar en el backlog (no implementar).
- **S6.** "luego pasamos al punto de las notificaciones" — siguiente iteración, fuera de este alcance.

## Tasks

| ID | Specs | Ruta | Estado | Evidencia |
|---|---|---|---|---|
| T1 | S3 | delegada | hecha | 58 pruebas de voz |
| T2 | S1, S2 (backend) | inline | hecha | pytest 123 |
| T3 | S1 (app) | inline | hecha | Jest 124 |
| T4 | S4 | inline | hecho | `docs/architecture/puntos-ia.md` |
| T5 | S5 | inline | hecha | backlog US26 |
| T6 | todas | inline | hecho salvo prueba en teléfono | backend 123, móvil 124, lint limpio; bitácora, matriz, ADR-010/011 |

## Log

- **L1 (2026-12-17):** "Adelante hazlo y que medivoz pregunté información faltante forma parte de hacerlo inteligente además dime en qué puntos necesitamos conectar IA y averigua que y donde podemos hacerlo y conectarlo, por ahora tengo una api de Claude con créditos podemos dejar la implementación así (obvio usando modelos económicos y alcances delimitados) o como lo haces? Además solicitao o registra que tenemos que generar un login con Google y luego pasamos al punto de las notificaciones"
- **L2:** ruta de T1 delegada por paralelismo (unidad independiente, superficie disjunta: `backend/app/modules/voice/`, `backend/tests/test_voice*.py`, `mobile/src/features/voice/`).
- **L3 (2026-12-17):** límite de uso alcanzado; T4 (documento de IA) y T6 (bitácora, matriz, prueba en teléfono) quedan pendientes. `expo lint` reporta un error obsoleto de caché en schedule.test.js; `npx eslint --no-cache` pasa.
- **L4 (2026-12-17):** T4 y T6 cerradas. `npx expo lint --no-cache` limpió el error obsoleto. Falta que el usuario confirme el formulario en el teléfono.
