import io
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse  # noqa: F401
from PIL import Image
from sqlalchemy.orm import Session

from app.config import ensure_upload_dir, get_settings
from app.database import get_db
from app.models import (
    BDM,
    ChecklistTemplate,
    FollowUp,
    Outlet,
    User,
    Visit,
    VisitAttachment,
    VisitChecklistResponse,
)
from app.schemas import OTPVerifyRequest, VisitStartRequest, VisitSubmitRequest
from app.security import get_current_user
from app.services.status_engine import map_outlet_type_to_template_key

router = APIRouter(prefix="/visits", tags=["Visits & Evidence"])

ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
MIME_TO_EXT = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _check_visit_access(visit: Visit, user: User):
    if user.role == "bdm" and visit.bdm_code != user.bdm_code:
        raise HTTPException(status_code=403, detail="Access denied to visits outside your BDM account.")


def _serialize_visit(v: Visit, db: Session) -> dict:
    outlet = db.get(Outlet, v.outlet_code)
    bdm = db.get(BDM, v.bdm_code)
    responses = [
        {
            "id": r.id,
            "question_id": r.question_id,
            "question_order": r.question_order,
            "question_text_snapshot": r.question_text_snapshot,
            "response_text": r.response_text,
            "response_options": r.response_options_json or [],
            "answered_at": r.answered_at.isoformat() if r.answered_at else None,
        }
        for r in sorted(v.checklist_responses, key=lambda x: x.question_order)
    ]
    attachments = [
        {
            "id": a.id,
            "attachment_type": a.attachment_type,
            "original_filename": a.original_filename,
            "mime_type": a.mime_type,
            "file_size_bytes": a.file_size_bytes,
            "verification_label": a.verification_label,
            "uploaded_at": a.uploaded_at.isoformat() if a.uploaded_at else None,
            "download_url": f"/api/visits/attachments/{a.id}",
        }
        for a in v.attachments
    ]
    return {
        "id": v.id,
        "visit_code": v.visit_code,
        "bdm_code": v.bdm_code,
        "bdm_name": bdm.name if bdm else v.bdm_code,
        "territory": bdm.territory if bdm else None,
        "outlet_code": v.outlet_code,
        "outlet_name": outlet.outlet_name if outlet else None,
        "outlet_type": outlet.outlet_type if outlet else None,
        "town": outlet.town_normalized if outlet else None,
        "beat_plan_id": v.beat_plan_id,
        "visit_date": v.visit_date.isoformat(),
        "purpose": v.purpose,
        "status": v.status,
        "check_in_time": v.check_in_time.isoformat() if v.check_in_time else None,
        "check_out_time": v.check_out_time.isoformat() if v.check_out_time else None,
        "duration_minutes": v.duration_minutes,
        "check_in_lat": v.check_in_lat,
        "check_in_lng": v.check_in_lng,
        "gps_accuracy_m": v.gps_accuracy_m,
        "location_status": v.location_status,
        "location_note": v.location_note,
        "verification_mode": v.verification_mode,
        "verification_status": v.verification_status,
        "otp_verified_at": v.otp_verified_at.isoformat() if v.otp_verified_at else None,
        "agreed_next_action": v.agreed_next_action,
        "next_action_due_date": v.next_action_due_date.isoformat() if v.next_action_due_date else None,
        "client_sync_id": v.client_sync_id,
        "checklist_responses": responses,
        "checklist_completed_count": len(responses),
        "attachments": attachments,
        "evidence_uploaded": len(attachments) > 0,
        "created_at": v.created_at.isoformat() if v.created_at else None,
    }


@router.get("")
def list_visits(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    outlet_code: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Visit)
    if user.role == "bdm":
        q = q.filter(Visit.bdm_code == user.bdm_code)
    if status_filter:
        q = q.filter(Visit.status == status_filter)
    if outlet_code:
        q = q.filter(Visit.outlet_code == outlet_code)
    visits = q.order_by(Visit.created_at.desc()).limit(200).all()
    return {"items": [_serialize_visit(v, db) for v in visits], "total": len(visits)}


@router.post("/start")
def start_visit(
    payload: VisitStartRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    outlet = db.get(Outlet, payload.outlet_code)
    if not outlet:
        raise HTTPException(status_code=404, detail="Outlet not found.")
    if user.role == "bdm" and outlet.assigned_bdm_code != user.bdm_code:
        raise HTTPException(status_code=403, detail="Cannot start a visit for an outlet outside your territory.")

    # Idempotent check for offline sync retry
    if payload.client_sync_id:
        existing = db.query(Visit).filter(Visit.client_sync_id == payload.client_sync_id).first()
        if existing:
            return _serialize_visit(existing, db)

    bdm_code = user.bdm_code or outlet.assigned_bdm_code
    if not bdm_code:
        raise HTTPException(status_code=400, detail="No BDM code available for this visit.")

    # Do NOT fabricate GPS coordinates if denied or unavailable
    lat = payload.check_in_lat if payload.location_status == "captured" else None
    lng = payload.check_in_lng if payload.location_status == "captured" else None
    acc = payload.gps_accuracy_m if payload.location_status == "captured" else None
    loc_note = payload.location_note
    if payload.location_status == "denied" and not loc_note:
        loc_note = "Location permission denied by device — coordinates intentionally not fabricated."
    elif payload.location_status == "unavailable" and not loc_note:
        loc_note = "Location unavailable — coordinates intentionally not fabricated."

    visit_code = f"NV-{date.today().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    now = datetime.now(timezone.utc)

    visit = Visit(
        visit_code=visit_code,
        bdm_code=bdm_code,
        outlet_code=outlet.outlet_code,
        beat_plan_id=payload.beat_plan_id,
        visit_date=date.today(),
        purpose=payload.purpose,
        status="draft",
        check_in_time=now,
        check_in_lat=lat,
        check_in_lng=lng,
        gps_accuracy_m=acc,
        location_status=payload.location_status,
        location_note=loc_note,
        verification_mode="demo",
        verification_status="pending",
        client_sync_id=payload.client_sync_id,
    )
    db.add(visit)
    db.commit()
    db.refresh(visit)
    return _serialize_visit(visit, db)


@router.get("/{visit_id}")
def get_visit(
    visit_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    visit = db.get(Visit, visit_id)
    if not visit:
        raise HTTPException(status_code=404, detail="Visit not found.")
    _check_visit_access(visit, user)
    return _serialize_visit(visit, db)


@router.post("/{visit_id}/verify-otp")
def verify_demo_otp(
    visit_id: int,
    payload: OTPVerifyRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Page 2 — Owner OTP Demonstration.
    Uses a backend-controlled fixed demonstration OTP.
    Clearly stores verification_mode='demo' and verification_status='demo_verified'.
    Does NOT claim the real owner received or verified an SMS OTP.
    """
    visit = db.get(Visit, visit_id)
    if not visit:
        raise HTTPException(status_code=404, detail="Visit not found.")
    _check_visit_access(visit, user)

    settings = get_settings()
    if payload.otp_code.strip() != settings.DEMO_OTP_CODE.strip():
        raise HTTPException(
            status_code=400,
            detail="Invalid demonstration OTP. Please enter the backend-configured demo OTP code.",
        )

    visit.verification_mode = "demo"
    visit.verification_status = "demo_verified"
    visit.otp_verified_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(visit)
    return {
        "visit_id": visit.id,
        "verification_mode": visit.verification_mode,
        "verification_status": visit.verification_status,
        "label": "Demo verified",
        "disclaimer": "MVP demonstration only: owner did not receive a real SMS OTP.",
        "otp_verified_at": visit.otp_verified_at.isoformat(),
    }


@router.post("/{visit_id}/evidence")
async def upload_visit_evidence(
    visit_id: int,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Page 3 Question 1 — Mandatory photo evidence (JPEG, PNG, WebP).
    Validates file type, size, and decodes image header safely via Pillow.
    Displays 'Demo evidence uploaded' status — never claims AI or owner verification.
    """
    visit = db.get(Visit, visit_id)
    if not visit:
        raise HTTPException(status_code=404, detail="Visit not found.")
    _check_visit_access(visit, user)

    if file.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG, and WebP images are allowed for stock/product evidence.",
        )

    raw_bytes = await file.read()
    max_bytes = get_settings().MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=400,
            detail=f"File exceeds maximum allowed size of {get_settings().MAX_UPLOAD_SIZE_MB} MB.",
        )

    # Verify image content integrity with Pillow
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.verify()
    except Exception:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.")

    ext = MIME_TO_EXT[file.content_type]
    stored_filename = f"visit_{visit.id}_{uuid.uuid4().hex[:12]}{ext}"
    upload_dir = ensure_upload_dir()
    target_path = upload_dir / stored_filename
    target_path.write_bytes(raw_bytes)

    attachment = VisitAttachment(
        visit_id=visit.id,
        attachment_type="stock_evidence",
        stored_filename=stored_filename,
        original_filename=(file.filename or f"evidence{ext}")[:250],
        mime_type=file.content_type,
        file_size_bytes=len(raw_bytes),
        verification_label="Demo evidence uploaded",
        uploaded_by=user.username,
    )
    db.add(attachment)
    db.commit()
    db.refresh(attachment)

    return {
        "id": attachment.id,
        "visit_id": visit.id,
        "original_filename": attachment.original_filename,
        "mime_type": attachment.mime_type,
        "file_size_bytes": attachment.file_size_bytes,
        "verification_label": attachment.verification_label,
        "disclaimer": "Demo evidence uploaded — not verified by AI or by the outlet owner.",
        "download_url": f"/api/visits/attachments/{attachment.id}",
    }


@router.post("/{visit_id}/submit")
def submit_visit(
    visit_id: int,
    payload: VisitSubmitRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Finalize and submit the visit.
    Authoritative check_out_time and duration_minutes are ALWAYS calculated on the backend.
    """
    visit = db.get(Visit, visit_id)
    if not visit:
        raise HTTPException(status_code=404, detail="Visit not found.")
    _check_visit_access(visit, user)

    if visit.status == "submitted":
        return _serialize_visit(visit, db)

    if visit.verification_status not in ("demo_verified", "verified"):
        raise HTTPException(
            status_code=400,
            detail="Complete Page 2 (Demo OTP verification) before submitting the visit.",
        )

    if not visit.attachments:
        raise HTTPException(
            status_code=400,
            detail="Question 1 photo evidence upload (JPEG, PNG, or WebP) is mandatory before submission.",
        )

    # Resolve checklist template snapshot for outlet type
    outlet = db.get(Outlet, visit.outlet_code)
    tpl_key = map_outlet_type_to_template_key(outlet.outlet_type if outlet else "General Trade")
    template = db.query(ChecklistTemplate).filter(ChecklistTemplate.outlet_type == tpl_key).first()
    q_by_order = {q.question_order: q for q in template.questions} if template else {}

    # Validate answers for Q2..Q4 exist
    resp_map = {r.question_order: r for r in payload.responses}
    for req_order in (2, 3, 4):
        ans = resp_map.get(req_order)
        has_val = bool(ans and ((ans.response_text and ans.response_text.strip()) or (ans.response_options and len(ans.response_options) > 0)))
        if not has_val:
            raise HTTPException(
                status_code=400,
                detail=f"Please answer Question {req_order} before submitting the visit.",
            )

    # Persist checklist responses (1..5)
    db.query(VisitChecklistResponse).filter(VisitChecklistResponse.visit_id == visit.id).delete()
    db.flush()

    now = datetime.now(timezone.utc)
    # Q1 attachment summary
    q1_template = q_by_order.get(1)
    db.add(
        VisitChecklistResponse(
            visit_id=visit.id,
            question_id=q1_template.id if q1_template else None,
            question_order=1,
            question_text_snapshot=q1_template.question_text if q1_template else "Product / Stock Evidence Photo",
            response_text=f"Demo evidence uploaded ({len(visit.attachments)} file(s): {visit.attachments[-1].original_filename})",
            response_options_json=None,
            answered_at=now,
        )
    )

    for order in (2, 3, 4):
        ans = resp_map[order]
        qt = q_by_order.get(order)
        db.add(
            VisitChecklistResponse(
                visit_id=visit.id,
                question_id=ans.question_id or (qt.id if qt else None),
                question_order=order,
                question_text_snapshot=ans.question_text_snapshot or (qt.question_text if qt else f"Question {order}"),
                response_text=ans.response_text.strip() if ans.response_text else (", ".join(ans.response_options) if ans.response_options else None),
                response_options_json=ans.response_options,
                answered_at=now,
            )
        )

    # Q5 Agreed next action
    q5_template = q_by_order.get(5)
    action_text = payload.agreed_next_action.strip()
    db.add(
        VisitChecklistResponse(
            visit_id=visit.id,
            question_id=q5_template.id if q5_template else None,
            question_order=5,
            question_text_snapshot=q5_template.question_text if q5_template else "Agreed next action",
            response_text=action_text,
            response_options_json=None,
            answered_at=now,
        )
    )

    # Backend-authoritative check-out and duration calculation
    check_in = _ensure_utc(visit.check_in_time)
    check_out = now
    duration_mins = round(max(0.0, (check_out - check_in).total_seconds() / 60.0), 2)

    if payload.purpose:
        visit.purpose = payload.purpose
    visit.agreed_next_action = action_text
    visit.next_action_due_date = payload.next_action_due_date
    visit.check_out_time = check_out
    visit.duration_minutes = duration_mins
    visit.status = "submitted"

    # Automatically create a Follow-Up linked to this visit
    fu_status = "Pending"
    if payload.next_action_due_date and payload.next_action_due_date < date.today():
        fu_status = "Overdue"
    db.add(
        FollowUp(
            outlet_code=visit.outlet_code,
            visit_id=visit.id,
            bdm_code=visit.bdm_code,
            agreed_action=action_text,
            due_date=payload.next_action_due_date,
            status=fu_status,
        )
    )

    db.commit()
    db.refresh(visit)
    return _serialize_visit(visit, db)
