# threat-model-api/app/main.py
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.config import settings
from app.database import init_db
from app.routes.threat_library import router as threat_library_router
from app.routes.products import router as products_router
from app.routes.analysis import router as analysis_router
from app.routes.assessments import router as assessments_router
from app.routes.control_implementations import router as control_implementations_router
from app.routes.meta import router as meta_router
from app.routes.style_guide import router as style_guide_router


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("threat_model_api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize database and sync style guide skeletons on startup."""
    await init_db()
    from app.database import async_session
    from app.services.style_guide_service import sync_skeletons
    async with async_session() as session:
        await sync_skeletons(session)
    yield


app = FastAPI(
    title="Threat Model API",
    description="API for managing threat models, predicates, threats, and controls",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(IntegrityError)
async def integrity_error_handler(request: Request, exc: IntegrityError):
    """Map SQLAlchemy integrity errors (FK / unique violations) to 400 with details.

    Without this, such errors propagate as generic 500s, which (a) tells the user
    nothing useful and (b) may bypass CORS headers in some Starlette paths.
    """
    detail = str(getattr(exc, "orig", exc))
    logger.warning("IntegrityError on %s %s: %s", request.method, request.url.path, detail)
    return JSONResponse(
        status_code=400,
        content={"detail": f"Database constraint violation: {detail}"},
    )


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_error_handler(request: Request, exc: SQLAlchemyError):
    """Catch-all for other SQLAlchemy errors. Logs with traceback, returns structured 500."""
    logger.exception("SQLAlchemyError on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": f"Database error: {type(exc).__name__}"},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Last-resort handler. Logs traceback and returns JSON so the response
    still passes through CORS middleware (vs. raw stack-trace 500 from Starlette)."""
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": f"Internal server error: {type(exc).__name__}: {exc}"},
    )

# Include routers
app.include_router(threat_library_router)
app.include_router(products_router)
app.include_router(analysis_router)
app.include_router(assessments_router)
app.include_router(control_implementations_router)
app.include_router(meta_router)
app.include_router(style_guide_router)


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {"status": "ok", "version": "0.1.0"}
