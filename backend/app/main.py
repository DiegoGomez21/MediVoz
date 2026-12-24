import asyncio
import hmac
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import backup, database, models  # noqa: F401  (models registers every table)
from app.modules.access.router import router as access_router
from app.modules.access.service import require_device
from app.modules.catalog import service as catalog_service
from app.modules.catalog.router import router as catalog_router
from app.modules.health.router import router as health_router
from app.modules.medications.router import router as medications_router
from app.modules.orders.router import router as orders_router
from app.modules.profiles.router import adopt_orphan_medications, router as profiles_router
from app.modules.reminders.router import router as reminders_router
from app.modules.symptoms.router import router as symptoms_router
from app.modules.voice.router import router as voice_router
from app.privacy import privacy_page


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    database.Base.metadata.create_all(bind=database.engine)
    database.ensure_schema_columns()
    with database.SessionLocal() as db:
        catalog_service.seed_if_empty(db)
        adopt_orphan_medications(db)
    backups = asyncio.create_task(backup.keep_backups())
    yield
    backups.cancel()


PUBLIC_PATHS = {"/health", "/privacidad"}


async def require_api_token(request: Request, call_next):
    """With MEDIVOZ_API_TOKEN set (public server), every route but the public ones needs `Authorization: Bearer <token>`.

    It only keeps strangers off the server: every copy of the app carries the same one. Who sees whom is
    decided by the secret of each phone (modules/access).
    """
    token = os.getenv("MEDIVOZ_API_TOKEN")
    if token and request.url.path not in PUBLIC_PATHS:
        sent = request.headers.get("authorization", "")
        if not hmac.compare_digest(sent.encode(), f"Bearer {token}".encode()):
            return JSONResponse(status_code=401, content={"detail": "Falta el token de acceso a MediVoz."})
    return await call_next(request)


async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    # Without "input": it is health data, and values such as NaN cannot be written back as JSON.
    errors = [{key: value for key, value in error.items() if key != "input"} for error in exc.errors()]
    return JSONResponse(status_code=400, content={"detail": jsonable_encoder(errors)})


async def unstorable_value_handler(_request: Request, _exc: Exception) -> JSONResponse:
    """A number too big for SQLite or text that is not valid Unicode is the caller's mistake, not a server failure."""
    return JSONResponse(status_code=400, content={"detail": "Value cannot be stored"})


def create_app() -> FastAPI:
    app = FastAPI(title="MediVoz API", lifespan=lifespan)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(OverflowError, unstorable_value_handler)
    app.add_exception_handler(UnicodeEncodeError, unstorable_value_handler)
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
    app.add_api_route("/privacidad", privacy_page, include_in_schema=False)
    app.include_router(access_router)
    linked = [Depends(require_device)]
    for router in (catalog_router, profiles_router, medications_router, orders_router, reminders_router, symptoms_router, voice_router):
        app.include_router(router, dependencies=linked)
    return app


app = create_app()
