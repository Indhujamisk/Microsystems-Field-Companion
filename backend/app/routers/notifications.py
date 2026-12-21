import uuid
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AppNotification, BDM, FollowUp, Outlet, User
from app.schemas import NotificationCreateRequest
from app.security import get_current_user, require_roles

router = APIRouter(prefix="/notifications", tags=["Notifications & Review Alerts"])
mgr_dep = require_roles("manager", "admin")


def _serialize(n: AppNotification, bdm_map: dict, outlet_map: dict) -> dict:
    b = bdm_map.get(n.recipient_bdm_code) if n.recipient_bdm_code else None
    o = outlet_map.get(n.outlet_code) if n.outlet_code else None
    return {
        "id": n.id,
        "notif_code": n.notif_code,
        "recipient_bdm_code": n.recipient_bdm_code,
        "recipient_bdm_name": b.name if b else n.recipient_bdm_code,
        "recipient_territory": b.territory if b else None,
        "sender_username": n.sender_username,
        "category": n.category,
        "severity": n.severity,
        "title": n.title,
        "message": n.message,
        "outlet_code": n.outlet_code,
        "outlet_name": o.outlet_name if o else None,
        "visit_code": n.visit_code,
        "is_demo_sample": n.is_demo_sample,
        "sent_to_bdm": n.sent_to_bdm,
        "sent_at": n.sent_at.isoformat() if n.sent_at else None,
        "is_read": n.is_read,
        "read_at": n.read_at.isoformat() if n.read_at else None,
        "created_at": n.created_at.isoformat() if n.created_at else None,
    }


@router.get("")
def list_notifications(
    only_sent: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    For BDMs: returns notifications sent to their BDM code + live due-today/overdue follow-up reminders.
    For Managers/Admins: returns full review alert queue (including unsent demo error alerts ready to send to BDMs).
    """
    bdm_map = {b.bdm_code: b for b in db.query(BDM).all()}
    outlet_map = {o.outlet_code: o for o in db.query(Outlet).all()}

    q = db.query(AppNotification)
    if user.role == "bdm":
        q = q.filter(AppNotification.recipient_bdm_code == user.bdm_code, AppNotification.sent_to_bdm.is_(True))
    elif only_sent:
        q = q.filter(AppNotification.sent_to_bdm.is_(True))

    rows = q.order_by(AppNotification.created_at.desc(), AppNotification.id.desc()).limit(100).all()
    items = [_serialize(r, bdm_map, outlet_map) for r in rows]

    # Live follow-up reminders computed from real follow_ups table
    today = date.today()
    fu_q = db.query(FollowUp).filter(FollowUp.status.in_(["Pending", "In Progress", "Overdue"]))
    if user.role == "bdm":
        fu_q = fu_q.filter(FollowUp.bdm_code == user.bdm_code)
    reminders = []
    for f in fu_q.all():
        if f.due_date and f.due_date <= today:
            o = outlet_map.get(f.outlet_code)
            reminders.append(
                {
                    "id": f"fu-{f.id}",
                    "follow_up_id": f.id,
                    "outlet_code": f.outlet_code,
                    "outlet_name": o.outlet_name if o else None,
                    "bdm_code": f.bdm_code,
                    "agreed_action": f.agreed_action,
                    "due_date": f.due_date.isoformat(),
                    "is_overdue": f.due_date < today,
                }
            )

    unread_count = sum(1 for x in items if not x["is_read"]) if user.role == "bdm" else sum(1 for x in items if not x["sent_to_bdm"])
    return {
        "items": items,
        "reminders": reminders,
        "unread_count": unread_count + (len(reminders) if user.role == "bdm" else 0),
        "unsent_count": sum(1 for x in items if not x["sent_to_bdm"]),
        "sent_count": sum(1 for x in items if x["sent_to_bdm"]),
    }


@router.post("")
def create_notification(
    payload: NotificationCreateRequest,
    user: User = Depends(mgr_dep),
    db: Session = Depends(get_db),
):
    bdm = db.get(BDM, payload.recipient_bdm_code)
    if not bdm:
        raise HTTPException(status_code=404, detail="Recipient BDM not found.")
    now = datetime.now(timezone.utc)
    n = AppNotification(
        notif_code=f"NTF-{uuid.uuid4().hex[:6].upper()}",
        recipient_bdm_code=payload.recipient_bdm_code,
        sender_username=user.username,
        category=payload.category,
        severity=payload.severity,
        title=payload.title.strip(),
        message=payload.message.strip(),
        outlet_code=payload.outlet_code or None,
        visit_code=payload.visit_code or None,
        is_demo_sample=False,
        sent_to_bdm=payload.send_immediately,
        sent_at=now if payload.send_immediately else None,
        is_read=False,
    )
    db.add(n)
    db.commit()
    db.refresh(n)
    bdm_map = {bdm.bdm_code: bdm}
    outlet_map = {}
    if n.outlet_code:
        o = db.get(Outlet, n.outlet_code)
        if o:
            outlet_map[o.outlet_code] = o
    return _serialize(n, bdm_map, outlet_map)


@router.post("/{notif_id}/send")
def send_notification_to_bdm(
    notif_id: int,
    user: User = Depends(mgr_dep),
    db: Session = Depends(get_db),
):
    n = db.get(AppNotification, notif_id)
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.sent_to_bdm = True
    n.sent_at = datetime.now(timezone.utc)
    n.sender_username = user.username
    db.commit()
    db.refresh(n)
    return {"id": n.id, "sent_to_bdm": n.sent_to_bdm, "sent_at": n.sent_at.isoformat()}


@router.patch("/{notif_id}/read")
def mark_notification_read(
    notif_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    n = db.get(AppNotification, notif_id)
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    if user.role == "bdm" and n.recipient_bdm_code != user.bdm_code:
        raise HTTPException(status_code=403, detail="Access denied.")
    n.is_read = True
    n.read_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": n.id, "is_read": True}
