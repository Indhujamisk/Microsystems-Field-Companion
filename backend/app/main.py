from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import ensure_upload_dir, get_settings
from app.database import Base, engine, get_db
from app.models import User, Visit, VisitAttachment
from app.routers import admin, auth, bdm, follow_ups, management, notifications, orders, outlets, plans, visits
from app.security import get_current_user

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_upload_dir()
    # Ensure schema exists on fresh dev environments (production runs Alembic upgrade head)
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="Microsystems Smart Field Sales & Outlet Intelligence API",
    version="1.0.0",
    description="Mobile-first BDM workflow and Management Intelligence API for Tamil Nadu iPhone distribution.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "service": "microsystems-field-sales-api",
        "version": "1.0.0",
        "database_dialect": engine.dialect.name,
    }


# Protected attachment download route registered before /visits/{visit_id}
@app.get("/api/visits/attachments/{attachment_id}", tags=["Visits & Evidence"])
def download_visit_attachment(
    attachment_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    att = db.get(VisitAttachment, attachment_id)
    if not att:
        raise HTTPException(status_code=404, detail="Attachment not found.")
    visit = db.get(Visit, att.visit_id)
    if not visit:
        raise HTTPException(status_code=404, detail="Visit not found.")
    if user.role == "bdm" and visit.bdm_code != user.bdm_code:
        raise HTTPException(status_code=403, detail="Access denied to this attachment.")
    file_path = ensure_upload_dir() / att.stored_filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Attachment file not found on server storage.")
    return FileResponse(path=str(file_path), media_type=att.mime_type, filename=att.original_filename)


app.include_router(auth.router, prefix="/api")
app.include_router(bdm.router, prefix="/api")
app.include_router(outlets.router, prefix="/api")
app.include_router(plans.router, prefix="/api")
app.include_router(visits.router, prefix="/api")
app.include_router(follow_ups.router, prefix="/api")
app.include_router(notifications.router, prefix="/api")
app.include_router(orders.router, prefix="/api")
app.include_router(management.router, prefix="/api")
app.include_router(admin.router, prefix="/api")
