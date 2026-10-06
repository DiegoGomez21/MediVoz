# MediVoz

MediVoz es el MVP de una aplicación móvil para gestión de medicamentos con interfaz accesible, recordatorios, inventario y asistente de voz con procesamiento de lenguaje natural en español.

## Estructura

- `backend/`: API FastAPI, persistencia SQLite y pruebas automatizadas. Módulos: `health`, `medications`, `reminders`, `voice`.
- `mobile/`: app React Native con Expo en JavaScript y estructura MVVM. Pestañas: Medicamentos, Recordatorios, Inventario y Voz.
- `docs/`: guías técnicas y decisiones de arquitectura.
- `docs/trazabilidad/`: matriz de trazabilidad, bitácora de desarrollo y decisiones técnicas (evidencia para el documento de tesis).

## Asistente de voz

`POST /voice/command` recibe el texto transcrito, por ejemplo `{"text": "ya me tomé la metformina"}`, reconoce la intención y ejecuta la acción. Responde con un texto que la app lee en voz alta. `GET /voice/metrics` devuelve la eficacia de los comandos por intención sin guardar lo que dijo el usuario.

## Guía de instalación y ejecución

Backend:

```bash
cd backend
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Si `python3 -m venv` falla por falta de `ensurepip`/`python3.12-venv`, usa `uv`:

```bash
cd backend
uv venv .venv
. .venv/bin/activate
uv pip install -r requirements-dev.txt
pytest -v
```

Mobile:

```bash
cd mobile
npm install
npm start
```

Para emulador Android, usa `EXPO_PUBLIC_API_URL=http://10.0.2.2:8000`. Para teléfono físico, usa la IP LAN del equipo que ejecuta el backend.
