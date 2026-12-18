# Puntos de integración de IA en MediVoz

Fecha: 2026-12-17. Estado: IA-1 implementado; el resto es propuesta. El modelo de IA-1 se cambia por variables de entorno (Claude u otro modelo abierto con formato OpenAI, por ejemplo Ollama); ver `backend/README.md`.

## Principio

MediVoz funciona sin IA: el intérprete de voz por reglas, la pauta de dosificación y los recordatorios son deterministas y probados. La IA entra **solo donde las reglas no alcanzan**, con un modelo económico, una salida con esquema fijo y una validación propia antes de tocar datos. Así el costo es bajo, el comportamiento es medible y el sistema sigue funcionando si la API falla o se acaban los créditos.

## Modelo y costo

- **Modelo:** Claude Haiku 5.5 (`claude-haiku-5-5`), el más económico de la familia actual: USD 0,10 por millón de tokens de entrada y USD 0,50 por millón de salida (precios de la API de Anthropic, consultados el 2026-12-17; varían, revisar antes de citarlos en la tesis).
- **Orden de magnitud:** un comando de voz con su contexto (lista de medicamentos y frase) son unos 1.000 tokens de entrada y 100 de salida, alrededor de USD 0,00015 por llamada. Mil comandos al mes cuestan unos 15 centavos de dólar.
- **Esfuerzo:** `output_config.effort: "low"` para clasificar y extraer; el razonamiento largo no aporta en estas tareas.
- **Salida estructurada:** `output_config.format` con un esquema JSON, de modo que la respuesta siempre se puede validar con Pydantic antes de usarla.

## Dónde conectarla

| # | Punto | Problema que resuelve | Entrada → salida | Dónde vive | Prioridad |
|---|---|---|---|---|---|
| IA-1 | **Respaldo del intérprete de voz** | Frases que las reglas no entienden ("se me olvidó la pastilla de la tensión de esta mañana") | Frase + nombres de los medicamentos → `{intent, medication_id, time_of_day}` con las mismas intenciones de `nlp.py` | `backend/app/modules/voice/` (nuevo `llm_fallback.py`), llamado solo cuando `detect_intent` devuelve `desconocido` | Alta: mejora OE5 y es medible |
| IA-2 | **Lectura de la fórmula médica** | Escribir la pauta a mano es lo más difícil para un adulto mayor | Foto o texto de la fórmula → `MedicationSchedule` (el mismo esquema del formulario) + nombre y dosis | Nuevo endpoint `POST /medications/prescription`; la app muestra el formulario ya lleno para que el usuario **confirme** | Media: alto valor, requiere revisión humana |
| IA-3 | **Resumen de adherencia para el médico** | El reporte numérico es difícil de leer | `GET /reminders/adherence` + tomas omitidas → 3 o 4 frases en español | Endpoint del reporte (RF-12) | Baja: el reporte puede salir sin IA |
| IA-4 | Preguntas sobre el medicamento ("¿puedo tomarlo con leche?") | — | — | **No se implementa**: es consejo médico; el riesgo de una respuesta errónea supera el beneficio. MediVoz responde que consulte al médico o farmacéutico | Fuera de alcance |

## Cómo se conecta (arquitectura)

1. **La clave nunca va en la app.** La API de Claude se llama solo desde el backend FastAPI con el SDK oficial `anthropic` (Python). La clave se lee de la variable de entorno `ANTHROPIC_API_KEY` en el servidor y no se versiona (`.env` en `.gitignore`).
2. **Interruptor:** `MEDIVOZ_AI_ENABLED=false` por defecto. Sin clave o con el interruptor apagado, todo sigue funcionando con las reglas.
3. **Límites:** `max_tokens` bajo (256 para IA-1, 1024 para IA-2), tiempo de espera corto (5 s en voz) y un tope diario de llamadas en el backend para no gastar créditos por un error.
4. **Validación:** la salida del modelo pasa por los mismos esquemas Pydantic que usa la API (`MedicationSchedule`, intenciones conocidas). Si no valida, se responde como hoy (ayuda o formulario vacío); nunca se guarda algo que el usuario no confirmó.
5. **Negativas:** si la respuesta termina con `stop_reason: "refusal"`, se trata como "no entendí" y se ofrece la ayuda normal (Haiku 5.5 no tiene respaldo automático a otro modelo).

## Privacidad (RNF-02)

- MediVoz hoy no guarda lo que dice el usuario. Con IA-1 e IA-2 la frase o la foto **sí viajan** a la API de Anthropic para ser procesadas. Hay que decirlo en la pantalla de Ajustes y pedir permiso explícito (interruptor "Usar IA para entender mejor").
- Se envía lo mínimo: la frase y los nombres de los medicamentos, sin nombre del paciente ni otros datos personales.
- Revisar y citar en la tesis la política de retención de datos de la API de Anthropic vigente al momento de las pruebas.

## Cómo medirlo para la tesis

- `GET /voice/metrics` ya cuenta éxitos y fallos por intención. Agregar el campo `resolved_by` (`rules` o `ai`) permite comparar la tasa de comandos entendidos **antes y después** del respaldo con IA (Fase 6).
- Para IA-2: porcentaje de fórmulas cuya pauta propuesta el usuario aceptó sin cambios.
- Costo real: sumar `usage.input_tokens` y `usage.output_tokens` de cada respuesta.

## Orden sugerido

1. IA-1 (respaldo de voz) con el interruptor y las métricas. **Implementado el 2026-12-17** (`backend/app/modules/voice/llm_fallback.py`, ADR-012).
2. IA-2 (fórmula médica) cuando la pauta esté probada en el teléfono.
3. IA-3 junto con el reporte exportable (US15).
