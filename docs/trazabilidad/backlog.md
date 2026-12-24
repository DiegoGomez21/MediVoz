# Backlog de MediVoz: épicas, historias y tareas

Base: `matriz-trazabilidad.md` y `bitacora-desarrollo.md` (corte 2026-11-09). Las fechas y estimaciones se definen después.

Estados: ✅ Hecho · 🟡 Parcial · ⬜ Pendiente. "Sin commit" = está en el árbol de trabajo, aún no versionado.

## Avance

| Épica | ✅ | 🟡 | ⬜ | Total |
|---|---|---|---|---|
| E1. Investigación y requisitos | 1 | 2 | 0 | 3 |
| E2. Arquitectura y UX | 2 | 0 | 1 | 3 |
| E3. Base técnica y medicamentos | 3 | 0 | 1 | 4 |
| E4. Seguimiento terapéutico | 2 | 2 | 1 | 5 |
| E5. Inventario | 2 | 1 | 0 | 3 |
| E6. Voz | 3 | 0 | 0 | 3 |
| E7. Accesibilidad | 1 | 0 | 0 | 1 |
| E8. Perfiles | 0 | 0 | 2 | 2 |
| E9. Validación y tesis | 0 | 0 | 2 | 2 |
| **Total** | **14** | **5** | **7** | **26** |

```mermaid
pie showData title Historias por estado
  "Hecho" : 14
  "Parcial" : 5
  "Pendiente" : 7
```

## E1. Investigación y requisitos (Fases 1 y 2)

| ID | Historia | Tareas | Req. | Evidencia | Estado |
|---|---|---|---|---|---|
| US01 | Como autor, quiero definir el proyecto y su alcance | Plan de trabajo; módulos y pantallas del MVP | — | `55dab61`, `plan_tg.pdf` | ✅ |
| US02 | Como autor, quiero sustentar la solución con antecedentes | Ejes de búsqueda; benchmarking; **informe consolidado (falta)** | — | spec 2026-05-14, ClickUp `86ahfgrfq` | 🟡 |
| US03 | Como autor, quiero requisitos validados con usuarios | Plantilla de encuestas; **confirmar si ya se aplicaron y tabularon** | — | `Plantilla_Encuestas_GradoUIS.xlsx` | 🟡 |

## E2. Arquitectura y UX (Fase 3, OE1)

| ID | Historia | Tareas | Req. | Evidencia | Estado |
|---|---|---|---|---|---|
| US04 | Como desarrollador, quiero una arquitectura MVVM modular | Documento MVVM; grafo inicial; ADR | RNF-03, RNF-04 | `1c3c5ef`, `docs/architecture/` | ✅ |
| US05 | Como adulto mayor, quiero una interfaz prototipada para mí | Prototipo en UX Pilot | RNF-01 | `diseno_preliminar_mediVoz.zip` | ✅ |
| US06 | Como lector de la tesis, quiero diagramas UML formales | Casos de uso; clases; secuencia | — | spec 2026-05-26 (solo diseño) | ⬜ |

## E3. Base técnica y medicamentos

| ID | Historia | Tareas | Req. | Evidencia | Estado |
|---|---|---|---|---|---|
| US07 | Como desarrollador, quiero el esqueleto del proyecto | FastAPI `/health`; app Expo; SQLite; guías | RNF-04, RNF-05 | `bb83c63`, `e7c1868` | ✅ |
| US08 | Como paciente, quiero registrar y editar mis medicamentos | API CRUD; pantalla; pruebas | RF-02 | `0b35479`, `bcb2936` | ✅ |
| US09 | Como paciente, quiero buscar el medicamento en el catálogo CUM | Importador; subconjunto local; autocompletado | RF-03 | ADR-007, sin commit | ✅ |
| US10 | Como autor, quiero asegurar lo ya construido | Correr pruebas; commits por partes; probar en teléfono | RNF-05 | — | ⬜ |

## E4. Seguimiento terapéutico (OE3)

| ID | Historia | Tareas | Req. | Evidencia | Estado |
|---|---|---|---|---|---|
| US11 | Como paciente, quiero programar recordatorios y confirmar tomas | Horarios, días, cantidad; tomas de hoy; deshacer | RF-04, RF-05 | `0b35479`, `bcb2936`, sin commit; ADR-008 | ✅ |
| US12 | Como cuidador, quiero ver la adherencia | Registro tomada/omitida/pospuesta; resumen semanal | RF-07 | sin commit | ✅ |
| US13 | Como paciente, quiero alarmas con la app cerrada | Notificaciones locales de la semana con sonido y vibración ✅; botones "Ya la tomé" y "Posponer 10 min" ✅; **probar en el teléfono (falta)** | RF-06 | sin commit | 🟡 |
| US14 | Como paciente, quiero registrar síntomas y efectos | Modelo y API; pantalla; pruebas | RF-08 | — | ⬜ |
| US15 | Como cuidador, quiero un reporte para el médico | Adherencia 7 días (hecha); **historial de horarios y exportación (faltan)** | RF-12 | sin commit | 🟡 |

## E5. Inventario (OE4)

| ID | Historia | Tareas | Req. | Evidencia | Estado |
|---|---|---|---|---|---|
| US16 | Como paciente, quiero saber cuánto me queda y cuándo es crítico | Existencias; nivel crítico; pantalla | RF-09 | `ec4f6d2`, `bcb2936` | ✅ |
| US17 | Como paciente, quiero que el stock baje al confirmar la toma | Descuento único por día; devolución al deshacer | RF-10 | `ec4f6d2`, sin commit | ✅ |
| US18 | Como paciente, quiero que me recuerde comprar o reclamar | Aviso y días de cobertura (hechos); **recordatorio programado (falta)** | RF-11 | `2bda8d7`, sin commit | 🟡 |

## E6. Voz (OE2, OE5)

| ID | Historia | Tareas | Req. | Evidencia | Estado |
|---|---|---|---|---|---|
| US19 | Como paciente, quiero dar órdenes en español | PLN por reglas; 7 intenciones; métricas sin guardar texto | RF-15, RNF-02 | `2bda8d7` | ✅ |
| US20 | Como paciente, quiero que la app me responda hablando | TTS; historial; silenciar y repetir | RF-14, RF-16 | `bb1f514` | ✅ |
| US21 | Como adulto mayor, quiero hablar sin escribir | Botón "Toca para hablar": el teléfono graba y el servidor transcribe (`POST /voice/transcribe`) | RF-13 | ADR-013 | ✅ |
| US27 | Como adulto mayor, quiero hablar con el asistente como en una llamada | Un toque abre el micrófono; detecta el final de la frase por silencio; responde en voz y vuelve a escuchar; "Terminar" o una despedida cierran; voz latinoamericana del teléfono | RF-13, RF-14 | `20c8146`, ADR-014; falta probar el micrófono en un teléfono real | 🟡 |
| US28 | Como paciente, quiero configurar todo hablando | Agente con herramientas (`POST /voice/chat`): tomas, inventario, medicamentos nuevos, recordatorios y consultas; respuestas generales de salud sin inventar datos; reglas como respaldo | RF-11, RF-15, RNF-02 | `43b4aaf`, ADR-014; `gpt-6-luna` por OpenCode Go | ✅ |
| US29 | Como adulto mayor, quiero una voz colombiana más natural | Voz del servidor: Deepgram Aura-2 `aura-2-celeste-es` (colombiana) o Azure `es-CO-SalomeNeural`; OpenCode Go no genera audio | RF-14 | Falta la clave del proveedor | ⬜ |

## E7. Accesibilidad (OE2)

| ID | Historia | Tareas | Req. | Evidencia | Estado |
|---|---|---|---|---|---|
| US22 | Como adulto mayor, quiero texto grande, alto contraste y botones amplios | Rediseño; Expo SDK 57; pantalla de Ajustes; falta validar con usuarios | RNF-01 | ADR-009, sin commit | ✅ |

## E8. Perfiles

| ID | Historia | Tareas | Req. | Evidencia | Estado |
|---|---|---|---|---|---|
| US23 | Como cuidador, quiero mi propio perfil | Personas a cargo y salud propia; el familiar solo consulta | RF-01 | ADR-022, ADR-023 | ✅ |
| US26 | Como usuario, quiero que solo mi familia vea mis datos | Cada celular tiene su clave; se conecta otro con un código QR (reemplaza el inicio de sesión con Google) | RF-01 | ADR-022 | ✅ |
| US30 | Como paciente o cuidador, quiero anotar síntomas y datos médicos | Pantalla de salud y por voz; últimos 30 días; falta el reporte exportable | RF-08 | ADR-023 | ✅ |

## E9. Validación y tesis (Fases 5 y 6)

| ID | Historia | Tareas | Req. | Evidencia | Estado |
|---|---|---|---|---|---|
| US24 | Como autor, quiero medir la usabilidad | Protocolo; pruebas SUS; tasas de éxito y tiempos | — | `GET /voice/metrics` como apoyo | ⬜ |
| US25 | Como autor, quiero analizar resultados y cerrar el documento | Análisis; conclusiones; informe final | — | — | ⬜ |
