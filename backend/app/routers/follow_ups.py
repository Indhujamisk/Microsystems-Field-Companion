from datetime import date, datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BDM, FollowUp, Outlet, User, Visit
from app.schemas import FollowUpUpdateRequest
from app.security import get_current_user

router = APIRouter(prefix="/follow-ups", tags=["Follow-ups"])


@router.get("")
def list_follow_ups(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    bdm_code: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(FollowUp)
    if user.role == "bdm":
        q = q.filter(FollowUp.bdm_code == user.bdm_code)
    elif bdm_code:
        q = q.filter(FollowUp.bdm_code == bdm_code)

    items = q.order_by(FollowUp.due_date.asc().nulls_last(), FollowUp.created_at.desc()).all()
    today = date.today()
    outlets = {o.outlet_code: o for o in db.query(Outlet).all()}
    bdms = {b.bdm_code: b for b in db.query(BDM).all()}
    visit_ids = [f.visit_id for f in items if f.visit_id]
    visits = {v.id: v for v in db.query(Visit).filter(Visit.id.in_(visit_ids)).all()} if visit_ids else {}

    serialized = []
    for f in items:
        effective_status = f.status
        if f.status in ("Pending", "In Progress") and f.due_date and f.due_date < today:
            effective_status = "Overdue"
        if status_filter and effective_status.lower() != status_filter.lower():
            continue
        o = outlets.get(f.outlet_code)
        b = bdms.get(f.bdm_code)
        v = visits.get(f.visit_id) if f.visit_id else None
        serialized.append(
            {
                "id": f.id,
                "outlet_code": f.outlet_code,
                "outlet_name": o.outlet_name if o else None,
                "town": o.town_normalized if o else None,
                "visit_id": f.visit_id,
                "visit_code": v.visit_code if v else None,
                "bdm_code": f.bdm_code,
                "bdm_name": b.name if b else f.bdm_code,
                "agreed_action": f.agreed_action,
                "due_date": f.due_date.isoformat() if f.due_date else None,
                "status": effective_status,
                "stored_status": f.status,
                "is_overdue": effective_status == "Overdue",
                "completion_note": f.completion_note,
                "completed_at": f.completed_at.isoformat() if f.completed_at else None,
                "created_at": f.created_at.isoformat() if f.created_at else None,
            }
        )

    counts = {
        "total": len(serialized),
        "Pending": sum(1 for x in serialized if x["status"] == "Pending"),
        "In Progress": sum(1 for x in serialized if x["status"] == "In Progress"),
        "Completed": sum(1 for x in serialized if x["status"] == "Completed"),
        "Overdue": sum(1 for x in serialized if x["status"] == "Overdue"),
    }
    return {"items": serialized, "counts": counts}


@router.patch("/{follow_up_id}")
def update_follow_up(
    follow_up_id: int,
    payload: FollowUpUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fu = db.get(FollowUp, follow_up_id)
    if not fu:
        raise HTTPException(status_code=404, detail="Follow-up not found.")
    if user.role == "bdm" and fu.bdm_code != user.bdm_code:
        raise HTTPException(status_code=403, detail="Cannot update follow-ups outside your account.")

    fu.status = payload.status
    if payload.completion_note is not None:
        fu.completion_note = payload.completion_note.strip()
    if payload.due_date is not None:
        fu.due_date = payload.due_date
    if payload.status == "Completed":
        fu.completed_at = datetime.now(timezone.utc)
    else:
        fu.completed_at = None

    db.commit()
    db.refresh(fu)
    return {
        "id": fu.id,
        "status": fu.status,
        "completion_note": fu.completion_note,
        "due_date": fu.due_date.isoformat() if fu.due_date else None,
        "completed_at": fu.completed_at.isoformat() if fu.completed_at else None,
    }
