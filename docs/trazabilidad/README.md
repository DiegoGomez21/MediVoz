# Trazabilidad del desarrollo de MediVoz

Esta carpeta conecta el plan del trabajo de grado (`plan_tg.pdf`) con el código, las pruebas y el historial de Git. Sirve como evidencia del proceso de desarrollo para el documento de tesis (capítulos de metodología, diseño, desarrollo y resultados).

| Archivo | Para qué sirve | Capítulo de la tesis donde se usa |
|---|---|---|
| [backlog.md](backlog.md) | Épicas → historias → tareas → requisito → evidencia → estado | Metodología (Scrum) |
| [matriz-trazabilidad.md](matriz-trazabilidad.md) | Objetivo específico → requisito → implementación → prueba → commit → estado | Desarrollo, Resultados |
| [bitacora-desarrollo.md](bitacora-desarrollo.md) | Registro cronológico de iteraciones, verificaciones y pendientes | Metodología (Scrum), Desarrollo |
| [decisiones-tecnicas.md](decisiones-tecnicas.md) | Decisiones de arquitectura con alternativas y justificación (ADR) | Diseño de la arquitectura |

## Cómo mantenerla al día

Cada vez que cierres un incremento:

1. Haz commits pequeños con prefijo convencional: `feat(modulo): ...`, `fix(...)`, `docs: ...`, `test: ...`.
2. Agrega una entrada en la bitácora con fecha, commits, verificación (número de pruebas) y pendientes.
3. Actualiza el estado y la columna de evidencia en la matriz.
4. Si tomaste una decisión con alternativas, agrégala como un nuevo ADR.

Comandos útiles para recolectar evidencia:

```bash
git log --format="%h %ad %s" --date=short
```

```bash
cd backend && .venv/Scripts/python.exe -m pytest -v
```

```bash
cd mobile && npm test -- --verbose
```

Las métricas de uso de voz (eficacia de comandos por intención) se consultan con `GET /voice/metrics` y sirven como dato cuantitativo en la Fase 6.
