# Grafo inicial de MediVoz

Este documento deja un mapa inicial del proyecto para empezar a trabajar con una visión común. El grafo está en formato Mermaid y puede visualizarse en editores compatibles con Markdown/Mermaid.

## Visión de producto

```mermaid
mindmap
  root((MediVoz))
    Usuarios
      Paciente
      Cuidador
      Adulto mayor
    Interaccion
      Tactil
      Grafica accesible
      Voz STT/TTS futura
      NLP futuro
    MVP actual
      Salud API
      Medicamentos CRUD
      Recordatorios CRUD
      Confirmacion de toma
      App Expo Android
    Modulos objetivo
      Perfiles
      Tratamientos
      Planificacion
      Inventario
      Reportes
      Sintomas
      Accesibilidad
```

## Arquitectura técnica actual

```mermaid
graph TD
  User[Paciente o cuidador] --> Mobile[App móvil Expo / React Native]
  Mobile --> HealthScreen[HealthScreen.jsx\nVista accesible]
  HealthScreen --> HealthVM[useHealthViewModel.js\nEstado y acciones]
  HealthVM --> HealthService[healthService.js\nServicio de salud]
  HealthService --> ApiClient[src/api/client.js\nfetch + EXPO_PUBLIC_API_URL]
  ApiClient --> FastAPI[FastAPI app.main:create_app]

  FastAPI --> HealthRouter[modules/health/router.py\nGET /health]
  FastAPI --> MedRouter[modules/medications/router.py\nCRUD medicamentos]
  FastAPI --> RemRouter[modules/reminders/router.py\nCRUD recordatorios]

  MedRouter --> MedService[medications/service.py]
  MedService --> MedRepo[medications/repository.py]
  MedRepo --> MedModel[medications/models.py]

  RemRouter --> RemService[reminders/service.py]
  RemService --> RemRepo[reminders/repository.py]
  RemRepo --> RemModel[reminders/models.py]

  MedModel --> DB[(SQLite\nbackend/data/medivoz.db)]
  RemModel --> DB
  FastAPI --> Database[app/database.py\nSQLAlchemy SessionLocal]
  Database --> DB
```

## Flujo inicial de ejecución local

```mermaid
sequenceDiagram
  participant Dev as Desarrollador
  participant RN as Expo Mobile
  participant API as FastAPI Backend
  participant DB as SQLite

  Dev->>API: uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
  API->>DB: crea tablas SQLAlchemy en lifespan
  Dev->>RN: npm start / npm run android
  RN->>API: GET /health usando EXPO_PUBLIC_API_URL
  API-->>RN: estado de disponibilidad
  RN-->>Dev: pantalla HealthScreen muestra conexión
```

## Módulos y responsabilidades

| Área | Ruta | Responsabilidad |
|---|---|---|
| Backend API | `backend/app/main.py` | Crear FastAPI, CORS, routers y manejo de validación. |
| Persistencia | `backend/app/database.py` | Configurar SQLAlchemy y SQLite. Lee `MEDIVOZ_DATABASE_URL` o `DATABASE_URL`. |
| Medicamentos | `backend/app/modules/medications/` | Modelos, esquemas, repositorio, servicio y router CRUD. |
| Recordatorios | `backend/app/modules/reminders/` | Alarmas básicas, toma diaria y confirmación de toma. |
| Health | `backend/app/modules/health/` | Endpoint de disponibilidad para validar conexión. |
| Mobile | `mobile/App.jsx` | Entrada de la app Expo. |
| MVVM Mobile | `mobile/src/features/health/` | Vista, ViewModel y servicio inicial. |
| Cliente API | `mobile/src/api/client.js` | URL configurable con `EXPO_PUBLIC_API_URL`. |
| Documentación | `docs/` y `escritura_tg/` | Arquitectura, guías y material del trabajo de grado. |

## Estado inicial verificado

- Backend: entorno virtual creado en `backend/.venv`.
- Backend: dependencias instaladas desde `requirements-dev.txt`.
- Mobile: dependencias instaladas con `npm install` en `mobile/node_modules`.
- Variables locales creadas:
  - `backend/.env`
  - `mobile/.env`
- Base de datos local preparada en `backend/data/`.

## Próximos frentes sugeridos

1. Completar navegación móvil más allá de `HealthScreen`.
2. Conectar pantallas de medicamentos y recordatorios contra los endpoints ya existentes.
3. Definir el alcance formal del MVP para el documento de grado: qué queda como implementado y qué queda como trabajo futuro.
4. Añadir módulos posteriores: perfiles, inventario, adherencia/reportes y voz.
