# Backend MediVoz

API FastAPI para el MVP de MediVoz.

## Preparacion

### Windows (PowerShell):
```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
# Si da error de directivas de ejecución:
# Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
pip install -r requirements-dev.txt
```

### Windows (CMD):
```cmd
python -m venv .venv
.venv\Scripts\activate.bat
pip install -r requirements-dev.txt
```

### Linux / macOS / WSL:
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
```

En entornos donde falte `ensurepip` o el paquete del sistema `python3.12-venv`, se puede crear el entorno con `uv`:

```bash
uv venv .venv
source .venv/bin/activate
uv pip install -r requirements-dev.txt
```

## Ejecucion

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

## Pruebas

```bash
pytest
```

## Endpoint inicial

- `GET /health`: verifica que la API esta disponible para la app Expo.

## Endpoints Sprint 1

Medicamentos:

- `POST /medications`
- `GET /medications`
- `GET /medications/{medication_id}`
- `PATCH /medications/{medication_id}`
- `DELETE /medications/{medication_id}`

Recordatorios/alarmas basicas:

- `POST /reminders`
- `GET /reminders`
- `GET /reminders/today`
- `GET /reminders/{reminder_id}`
- `PATCH /reminders/{reminder_id}`
- `DELETE /reminders/{reminder_id}`
- `POST /reminders/{reminder_id}/taken`

## Endpoints Sprint 4

Catálogo CUM (INVIMA):

- `POST /catalog/search`: autocompletado. Cuerpo `{"query": "losar", "limit": 8}`; busca por nombre comercial o principio activo, sin tildes y tolerando errores de escritura.
- `GET /catalog/status`: cantidad de productos, origen (`bundled` u `official`) y fecha de la última carga.
- `POST /catalog/update`: actualización manual desde el conjunto oficial en Datos Abiertos Colombia. Necesita internet; si falla, conserva el catálogo actual.

El catálogo se siembra al iniciar la API desde `app/modules/catalog/data/cum_subset.csv`. Para regenerar ese archivo desde la fuente oficial:

```bash
python scripts/update_cum_catalog.py
```

Recordatorios, tomas y adherencia:

- `POST /reminders` y `PATCH /reminders/{reminder_id}` aceptan además `days_of_week` (lista ISO, 1 = lunes ... 7 = domingo), `dose_quantity` e `instructions`.
- `GET /reminders/today`: recordatorios activos programados para hoy, cada uno con `today_status` (`pending`, `taken` o `skipped`) y `today_logged_at`.
- `POST /reminders/{reminder_id}/taken`: confirma la toma de hoy y descuenta `dose_quantity` del inventario. Repetirlo devuelve el mismo registro sin descontar otra vez.
- `POST /reminders/{reminder_id}/skipped`: registra la toma de hoy como omitida.
- `DELETE /reminders/{reminder_id}/today`: deshace el registro de hoy y devuelve las unidades al inventario.
- `GET /reminders/adherence?days=7`: tomas programadas, confirmadas, omitidas y no registradas por día, y la tasa de adherencia.

Los medicamentos devuelven además `catalog_cum`, `active_ingredient`, `pharmaceutical_form`, `laboratory` y `days_of_supply` (días que alcanza el inventario con los recordatorios activos).

La persistencia usa SQLite con SQLAlchemy. Las bases creadas con versiones anteriores reciben las columnas nuevas al iniciar la API. Por defecto la API crea `medivoz.db` en el directorio desde el que se ejecuta `uvicorn`.

## Despliegue en un servidor (Docker)

Desde la raíz del repositorio, en el servidor:

```bash
cp .env.example .env      # edítalo: MEDIVOZ_BIND, IA, claves
docker compose up -d --build
curl http://<MEDIVOZ_BIND>:8000/health
```

- La base SQLite vive en el volumen `medivoz-data` (`/data/medivoz.db`), así que sobrevive a reconstrucciones.
- La API todavía no tiene login (US26). Por eso solo escucha en `MEDIVOZ_BIND`: `127.0.0.1` o la IP de Tailscale del servidor (`tailscale ip -4`). No la publiques en `0.0.0.0` hasta tener login.
- Las claves van solo en `.env` del servidor, nunca en la app ni en el repositorio.

### Cambiar de modelo de IA

El intérprete de voz con IA (IA-1) se elige por variables, sin tocar código:

| Opción | Variables |
|---|---|
| Claude (por defecto, `claude-haiku-5-5`) | `MEDIVOZ_AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY` |
| Modelo abierto en el mismo servidor | `docker compose --profile modelos-abiertos up -d`, luego `MEDIVOZ_AI_PROVIDER=openai_compatible`, `MEDIVOZ_AI_BASE_URL=http://ollama:11434/v1`, `MEDIVOZ_AI_MODEL=qwen2.5:3b` y `docker compose exec ollama ollama pull qwen2.5:3b` |

Sirve cualquier servidor con el formato de chat de OpenAI (Ollama, vLLM, llama.cpp). `MEDIVOZ_AI_MODEL` también cambia el modelo de Claude.

### Agente de voz (`POST /voice/chat`)

Conversación con herramientas que usan los mismos servicios de la app (tomas, inventario, medicamentos, recordatorios, adherencia). El servidor no guarda texto ni historial (RNF-02): la app envía la conversación completa (máximo 12 mensajes de 500 caracteres, el último del usuario). Sin consentimiento (`allow_ai=false`), sin clave, con el tope diario agotado, con un error, una demora de más de 12 s o una negativa del modelo, responde el motor de reglas (`resolved_by="rules"`).

| Variable | Significado |
|---|---|
| `MEDIVOZ_AGENT_PROVIDER` | `anthropic` (por defecto, usa `ANTHROPIC_API_KEY`) u `openai` (OpenCode Go u otro servidor con formato OpenAI) |
| `MEDIVOZ_AGENT_MODEL` | Por defecto `claude-sonnet-5-5`; con `openai` es obligatorio |
| `MEDIVOZ_AGENT_EFFORT` | Esfuerzo de razonamiento, `low` por defecto |
| `MEDIVOZ_AGENT_THINKING` | `off` por defecto (responde antes en la llamada); `adaptive` deja pensar al modelo |
| `MEDIVOZ_AGENT_DAILY_LIMIT` | Turnos por día, 300 por defecto |
| `MEDIVOZ_AGENT_BASE_URL`, `MEDIVOZ_AGENT_API_KEY` | Solo con `openai` |

Para elegir el modelo con datos: `python scripts/agent_bench.py anthropic:claude-sonnet-5-5 anthropic:claude-haiku-5-5 openai:deepseek-v4.1-flash` corre 11 conversaciones sobre una base temporal (nunca la real) y muestra, por modelo, escenarios superados, latencia mediana y p95 y costo por turno. Lee las claves de `backend/.env`; `--only compra,despedida` corre solo algunos escenarios y `modelo@adaptive` lo prueba pensando.

### Modelo por tarea

| Tarea | Dónde corre | Variables | Modelo probado |
|---|---|---|---|
| Entender frases que las reglas no entienden (IA-1) | Servidor | `MEDIVOZ_AI_*` | Claude Haiku 5.5 directo: 6/6, 0,9 s, ~0,0001 USD. Sin créditos de Claude: `muse-ember-1.1` por OpenCode Go, 6/6, 1,1 s, ~0,00006 USD. Sonnet 5.5 acertó lo mismo a 20 veces el costo |
| Conversar y configurar la app (`POST /voice/chat`) | Servidor | `MEDIVOZ_AGENT_*` | Sin pensar, en 4 corridas de 11 escenarios (2026-12-18): Claude Sonnet 5.5, 32/33, mediana 3,3–3,6 s, p95 hasta 8,6 s, ~0,003 USD por turno, las respuestas de salud más completas. Claude Haiku 5.5, 33/33, 1,6–1,9 s, p95 2,9 s, ~0,00015 USD. Por OpenCode Go: `gpt-6-luna` 11/11, 3,1 s, ~0,0002 USD; `deepseek-v4.1-flash` 11/11, 5,2 s, ~0,0005 USD, pero omitió el 123 ante un síntoma |
| Transcribir la voz (`POST /voice/transcribe`) | Servidor | `MEDIVOZ_STT_*` | `mimo-v2.6-flash` por OpenCode Go, con los nombres de los medicamentos como pista y sin razonamiento: 4/4 en tres corridas, 2,2 s, ~0,000014 USD, sin retención de datos. `gemini-4-argon` también acertó, pero tarda 3,5 s, cuesta 250 veces más y guarda los datos 55 días |
| Hablar (respuestas y alarmas) | Teléfono, `expo-speech` | Ajustes de la app | Voz del sistema, gratis |

Cada tarea tiene su tope diario (`*_DAILY_LIMIT`) y cualquier servidor con formato de OpenAI sirve. Nota: OpenCode Go está pensado para agentes de programación; MediVoz se identifica como `MediVoz/1.0` y envía `x-opencode-session`. MiMo devuelve el dictado en `reasoning_content`; `stt.py` lo lee de ahí cuando `content` viene vacío.

### La app como "ejecutable"

La app móvil se instala como APK de Android. La URL de la API queda fija al compilar con `EXPO_PUBLIC_API_URL=http://<ip-tailscale-del-servidor>:8000`, y se genera con EAS Build (`eas build -p android --profile preview`, perfil con `"buildType": "apk"`).
