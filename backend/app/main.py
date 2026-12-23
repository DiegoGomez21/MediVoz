import hmac
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import database, models
from app.modules.catalog import service as catalog_service
from app.modules.catalog.router import router as catalog_router
from app.modules.health.router import router as health_router
from app.modules.medications.router import router as medications_router
from app.modules.orders.router import router as orders_router
from app.modules.profiles.router import ensure_first_profile, router as profiles_router
from app.modules.reminders.router import router as reminders_router
from app.modules.voice.router import router as voice_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    database.Base.metadata.create_all(bind=database.engine)
    database.ensure_schema_columns()
    with database.SessionLocal() as db:
        catalog_service.seed_if_empty(db)
        ensure_first_profile(db)
    yield


async def require_api_token(request: Request, call_next):
    """With MEDIVOZ_API_TOKEN set (public server), every route but /health needs `Authorization: Bearer <token>`.

    shortcut: one shared token for the whole app, until the per-user login (US26) replaces it.
    """
    token = os.getenv("MEDIVOZ_API_TOKEN")
    if token and request.url.path != "/health":
        sent = request.headers.get("authorization", "")
        if not hmac.compare_digest(sent.encode(), f"Bearer {token}".encode()):
            return JSONResponse(status_code=401, content={"detail": "Falta el token de acceso a MediVoz."})
    return await call_next(request)


async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=400,
        content={"detail": jsonable_encoder(exc.errors())},
    )


def create_app() -> FastAPI:
    app = FastAPI(title="MediVoz API", lifespan=lifespan)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    # Added before CORS so CORS stays outermost: preflights pass and 401s carry CORS headers.
    app.middleware("http")(require_api_token)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health_router)
    app.include_router(catalog_router)
    app.include_router(profiles_router)
    app.include_router(medications_router)
    app.include_router(orders_router)
    app.include_router(reminders_router)
    app.include_router(voice_router)
    return app


app = create_app()
