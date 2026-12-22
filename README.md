# MediVoz

MediVoz es el MVP de una aplicación móvil para gestión de medicamentos con interfaz accesible, recordatorios, inventario y asistente de voz con procesamiento de lenguaje natural en español.

## Estructura

- `backend/`: API FastAPI, persistencia SQLite y pruebas automatizadas. Módulos: `health`, `catalog`, `medications`, `reminders`, `voice`.
- `mobile/`: app React Native con Expo en JavaScript y estructura MVVM. Pantallas: Hoy, Medicamentos, Recordatorios, Inventario, Voz y Ajustes.
- `landing/`: página de presentación en Astro. `npm install`, `npm run dev` para verla y `npm run build` para generar `dist/`. Al publicar se definen `SITE_URL` y `PUBLIC_DOWNLOAD_URL` (sin esta última se sirve `public/MediVoz.apk`, que no se guarda en git). `npm run render` vuelve a crear las imágenes 3D.
- `docs/logos/`: opciones de logo en SVG.
- `docs/`: guías técnicas y decisiones de arquitectura.
- `docs/trazabilidad/`: matriz de trazabilidad, bitácora de desarrollo y decisiones técnicas (evidencia para el documento de tesis).

## Asistente de voz

`POST /voice/command` recibe el texto transcrito, por ejemplo `{"text": "ya me tomé la metformina"}`, reconoce la intención y ejecuta la acción. Responde con un texto que la app lee en voz alta. `GET /voice/metrics` devuelve la eficacia de los comandos por intención sin guardar lo que dijo el usuario.

## Catálogo de medicamentos (CUM)

Al registrar un medicamento, el nombre se autocompleta con un subconjunto local del Código Único de Medicamentos del INVIMA (1.525 productos vigentes de uso crónico). El subconjunto vive en `backend/app/modules/catalog/data/cum_subset.csv` y se actualiza desde la fuente oficial con `python scripts/update_cum_catalog.py` o desde Ajustes → Catálogo de medicamentos. Los datos son públicos y sirven solo para identificar el medicamento.

## Ajustes

La pantalla de Ajustes (ícono de engranaje) permite cambiar el tamaño del texto, activar alto contraste, elegir el perfil de rendimiento de las animaciones (Fluido, Equilibrado o Ahorro), la vibración y la voz. Los ajustes se guardan en el dispositivo.

## Guía de instalación y ejecución

### 1. Backend (FastAPI)

Navega a la carpeta del backend:
```bash
cd backend
```

#### En Windows (PowerShell):
```powershell
# NOTA: Si creaste el entorno antes desde WSL/Linux (o viceversa),
# debes borrar la carpeta .venv antes de recrearlo:
# Remove-Item -Recurse -Force .venv

# 1. Crear entorno virtual nativo de Windows:
python -m venv .venv

# 2. Activar entorno virtual:
.venv\Scripts\Activate.ps1

# Si PowerShell bloquea scripts por directiva de ejecución, ejecuta una vez:
# Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
# y vuelve a ejecutar: .venv\Scripts\Activate.ps1

# 3. Instalar dependencias:
pip install -r requirements-dev.txt

# 4. Iniciar servidor:
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### En Windows (CMD / Símbolo del sistema):
```cmd
python -m venv .venv
.venv\Scripts\activate.bat
pip install -r requirements-dev.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### En Linux / macOS / WSL:
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

*(Si `python3 -m venv` falla por falta de `ensurepip`, puedes usar `uv`: `uv venv .venv` y `source .venv/bin/activate`)*.

Para verificar que la API está funcionando, abre en tu navegador: [http://localhost:8000/docs](http://localhost:8000/docs).

---

### 2. Mobile (React Native / Expo)

Abre otra terminal y navega a `mobile`:
```bash
cd mobile
npm install
```

#### Configurar variable de entorno (`mobile/.env`):
- **Emulador Android (Android Studio):**
  ```env
  EXPO_PUBLIC_API_URL=http://10.0.2.2:8000
  ```
- **Dispositivo físico (Expo Go en la misma red Wi-Fi):**
  Usa la IP local de tu computador (puedes verla con `ipconfig` en Windows o `ip a` en Linux):
  ```env
  EXPO_PUBLIC_API_URL=http://192.168.X.X:8000
  ```
- **Navegador Web:**
  ```env
  EXPO_PUBLIC_API_URL=http://localhost:8000
  ```

#### Iniciar Expo:
```bash
npx expo start
```
- Presiona `a` para abrir en emulador Android.
- Presiona `w` para abrir en la web.
- O escanea el código QR desde la app **Expo Go** en tu celular.
