import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from fastapi.responses import JSONResponse
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout

from app.api.routes import accounts, auth, catalogue, dashboard, trainee, workouts
from app.core.config import settings
from app.core.dependencies import DB
from app.db.session import Session
from app.models import User


@asynccontextmanager
async def lifespan(app):
    if settings.production:
        with Session() as db:
            if db.scalar(select(User.id).where(User.development_only, User.is_active)):
                raise RuntimeError(
                    "Rotate the development admin password before production"
                )
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)


@app.middleware("http")
async def browser_policy(request: Request, call_next):
    # Custom header forces CORS preflight. Reject simple form submissions too.
    origins = {None, settings.frontend_url}
    if not settings.production:
        origins.add(str(request.base_url).rstrip("/"))
    if request.method not in {"GET", "HEAD", "OPTIONS"} and (
        request.headers.get("x-coachplan") != "1"
        or request.headers.get("origin") not in origins
    ):
        return JSONResponse(
            {"detail": "Invalid origin or missing X-CoachPlan header"}, 403
        )
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-CoachPlan"],
)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    messages = [
        ".".join(str(key) for key in err["loc"][1:]) + " " + err["msg"]
        for err in exc.errors()[:4]
    ]
    return JSONResponse({"detail": ", ".join(messages)}, 422)


@app.exception_handler(IntegrityError)
async def conflict(request, exc):
    return JSONResponse(
        {"detail": "Duplicate ID, username, email or conflicting database record"}, 409
    )


logger = logging.getLogger(__name__)


@app.exception_handler(PoolTimeout)
@app.exception_handler(OperationalError)
async def unavailable(request, exc):
    logger.exception("Database unavailable on %s %s", request.method, request.url.path)
    return JSONResponse({"detail": "Database unavailable. Retry shortly."}, 503)


@app.get("/api/health")
def health(db: DB):
    db.execute(text("SELECT 1 FROM coachplan.users LIMIT 1"))
    return {"status": "ok"}


for module in (auth, accounts, catalogue, workouts, trainee, dashboard):
    app.include_router(module.router, prefix="/api")


def documented_api():
    """Expose the custom request header in Swagger's Try it out forms."""
    if app.openapi_schema is None:
        schema = get_openapi(title=app.title, version=app.version, routes=app.routes)
        for operations in schema["paths"].values():
            for method in ("post", "patch", "delete"):
                if method in operations:
                    operations[method].setdefault("parameters", []).append(
                        {
                            "in": "header",
                            "name": "X-CoachPlan",
                            "required": True,
                            "schema": {"type": "string", "enum": ["1"], "default": "1"},
                        }
                    )
        app.openapi_schema = schema
    return app.openapi_schema


app.openapi = documented_api
