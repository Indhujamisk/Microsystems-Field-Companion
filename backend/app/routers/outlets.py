from datetime import date, datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    BDM,
    BillingMonthly,
    ChecklistTemplate,
    DailyCallCheck,
    FollowUp,
    HistoricalVisit,
    Outlet,
    User,
    Visit,
)
from app.schemas import CallCheckCreate, PhoneUpdateRequest
from app.security import get_current_user
from app.services.outlet_helpers import build_outlet_context, serialize_outlet_card
from app.services.status_engine import map_outlet_type_to_template_key

router = APIRouter(prefix="/outlets", tags=["Outlets & Calls"])


def _check_outlet_access(outlet: Outlet, user: User):
    if user.role == "bdm" and outlet.assigned_bdm_code != user.bdm_code:
        raise HTTPException(
            status_code=403,
            detail="You can only access outlets within your assigned territory.",
        )


@router.get("")
def list_outlets(
    search: Optional[str] = Query(default=None),
    outlet_type: Optional[str] = Query(default=None),
    derived_status: Optional[str] = Query(default=None),
    original_status: Optional[str] = Query(default=None),
    billing_activity: Optional[str] = Query(default=None),  # billed_latest | no_billing_latest | never_billed | multi_month
    last_visit: Optional[str] = Query(default=None),  # within_30d | 30_60d | over_60d | never
    call_availability: Optional[str] = Query(default=None),  # uncalled | available | not_available | not_reachable | call_later | number_incorrect
    territory: Optional[str] = Query(default=None),
    bdm_code: Optional[str] = Query(default=None),
    sort_by: str = Query(default="priority"),  # priority | name | billing | last_visit
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Outlet)
    if user.role == "bdm":
        q = q.filter(Outlet.assigned_bdm_code == user.bdm_code)
    else:
        if territory:
            q = q.filter(Outlet.assigned_territory == territory)
        if bdm_code:
            q = q.filter(Outlet.assigned_bdm_code == bdm_code)

    if outlet_type:
        q = q.filter(Outlet.outlet_type == outlet_type)
    if derived_status:
        q = q.filter(Outlet.derived_status == derived_status.upper())
    if original_status:
        if original_status.lower() == "missing":
            q = q.filter(Outlet.original_status.is_(None))
        else:
            q = q.filter(Outlet.status_normalized == original_status.lower())
    if search:
        s = f"%{search.strip().lower()}%"
        outlets_all = q.all()
        outlets = [
            o for o in outlets_all
            if (o.outlet_code and search.strip().lower() in o.outlet_code.lower())
            or (o.outlet_name and search.strip().lower() in o.outlet_name.lower())
            or (o.town_normalized and search.strip().lower() in o.town_normalized.lower())
            or (o.owner_name and search.strip().lower() in o.owner_name.lower())
        ]
    else:
        outlets = q.all()

    ctx = build_outlet_context(db, outlets)
    cards = [serialize_outlet_card(o, ctx) for o in outlets]

    # Secondary filters computed from joined context
    if billing_activity == "billed_latest":
        cards = [c for c in cards if c["latest_month_billed"]]
    elif billing_activity == "no_billing_latest":
        cards = [c for c in cards if not c["latest_month_billed"]]
    elif billing_activity == "never_billed":
        cards = [c for c in cards if c["billing_months_count"] == 0]
    elif billing_activity == "multi_month":
        cards = [c for c in cards if c["billing_months_count"] >= 3]

    if last_visit == "within_30d":
        cards = [c for c in cards if c["days_since_visit"] is not None and c["days_since_visit"] <= 30]
    elif last_visit == "30_60d":
        cards = [c for c in cards if c["days_since_visit"] is not None and 30 < c["days_since_visit"] <= 60]
    elif last_visit == "over_60d":
        cards = [c for c in cards if c["days_since_visit"] is not None and c["days_since_visit"] > 60]
    elif last_visit == "never":
        cards = [c for c in cards if c["days_since_visit"] is None]

    if call_availability == "uncalled":
        cards = [c for c in cards if c["latest_call_outcome"] is None]
    elif call_availability:
        cards = [c for c in cards if c["latest_call_outcome"] == call_availability]

    if sort_by == "name":
        cards.sort(key=lambda c: (c["outlet_name"] or "ZZZ").lower())
    elif sort_by == "billing":
        cards.sort(key=lambda c: c["total_billing_value"], reverse=True)
    elif sort_by == "last_visit":
        cards.sort(key=lambda c: (c["days_since_visit"] is None, -(c["days_since_visit"] or 0)))
    else:
        cards.sort(key=lambda c: c["priority_score"], reverse=True)

    total = len(cards)
    return {
        "total": total,
        "offset": offset,
        "limit": limit,
        "items": cards[offset : offset + limit],
        "latest_billing_month": ctx["all_months"][-1] if ctx["all_months"] else None,
        "all_billing_months": ctx["all_months"],
    }


@router.get("/{outlet_code}/briefing")
def outlet_briefing(
    outlet_code: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Page 1 Outlet Briefing — five read-only information groups + 6-month chronological billing
    (missing records explicitly distinguished from zero billing) + checklist template for outlet type.
    """
    outlet = db.get(Outlet, outlet_code)
    if not outlet:
        raise HTTPException(status_code=404, detail="Outlet not found.")
    _check_outlet_access(outlet, user)

    all_months = sorted({r[0] for r in db.query(BillingMonthly.month_raw).distinct().all()})
    billing_rows = (
        db.query(BillingMonthly)
        .filter(BillingMonthly.outlet_code == outlet_code)
        .order_by(BillingMonthly.month_raw.asc())
        .all()
    )
    bmap = {b.month_raw: b for b in billing_rows}

    six_month_table = []
    for m in all_months[-6:]:
        rec = bmap.get(m)
        six_month_table.append(
            {
                "month": m,
                "has_record": rec is not None,
                "units": rec.units if rec is not None else None,
                "value": float(rec.value) if rec is not None else None,
                "note": "No billing record" if rec is None else ("Zero units billed" if rec.units == 0 else None),
            }
        )

    # Historical visits (most recent 5)
    hist_visits = (
        db.query(HistoricalVisit)
        .filter(HistoricalVisit.outlet_code == outlet_code)
        .order_by(HistoricalVisit.visit_date.desc(), HistoricalVisit.visit_id.desc())
        .limit(5)
        .all()
    )

    # Latest submitted app visit
    app_visits = (
        db.query(Visit)
        .filter(Visit.outlet_code == outlet_code, Visit.status == "submitted")
        .order_by(Visit.visit_date.desc(), Visit.id.desc())
        .limit(3)
        .all()
    )

    # Follow-ups
    follow_ups = (
        db.query(FollowUp)
        .filter(FollowUp.outlet_code == outlet_code)
        .order_by(FollowUp.created_at.desc())
        .limit(5)
        .all()
    )

    # Recent call checks
    calls = (
        db.query(DailyCallCheck)
        .filter(DailyCallCheck.outlet_code == outlet_code)
        .order_by(DailyCallCheck.created_at.desc())
        .limit(5)
        .all()
    )

    # Checklist template mapped by outlet type
    tpl_key = map_outlet_type_to_template_key(outlet.outlet_type)
    template = db.query(ChecklistTemplate).filter(ChecklistTemplate.outlet_type == tpl_key).first()
    questions = []
    if template:
        for q in sorted(template.questions, key=lambda x: x.question_order):
            questions.append(
                {
                    "id": q.id,
                    "question_order": q.question_order,
                    "question_code": q.question_code,
                    "question_text": q.question_text,
                    "question_type": q.question_type,
                    "options": q.options_json or [],
                    "is_required": q.is_required,
                    "is_common": q.is_common,
                }
            )

    bdm = db.get(BDM, outlet.assigned_bdm_code) if outlet.assigned_bdm_code else None
    ctx = build_outlet_context(db, [outlet])
    card = serialize_outlet_card(outlet, ctx)

    return {
        "outlet": card,
        "assigned_bdm": {
            "bdm_code": bdm.bdm_code,
            "name": bdm.name,
            "territory": bdm.territory,
        }
        if bdm
        else None,
        "groups": {
            "identity": {
                "outlet_code": outlet.outlet_code,
                "outlet_name": outlet.outlet_name,
                "outlet_type": outlet.outlet_type,
                "town": outlet.town_normalized or outlet.town_raw,
                "owner_name": outlet.owner_name,
                "phone": outlet.phone_normalized or outlet.phone_raw,
                "onboarded_date": outlet.onboarded_date.isoformat() if outlet.onboarded_date else None,
            },
            "status": {
                "original_status": outlet.original_status,
                "derived_status": outlet.derived_status,
                "derived_status_reason": outlet.derived_status_reason,
                "status_rule_version": outlet.status_rule_version,
                "status_calculation_date": outlet.status_calculation_date.isoformat()
                if outlet.status_calculation_date
                else None,
                "disclaimer": "Derived status is an application-defined prototype assumption, not an official company definition. Billed units do not prove physical stock receipt.",
            },
            "credit_terms": {
                "raw": outlet.credit_days_raw,
                "normalized": outlet.credit_terms_normalized,
                "label": outlet.credit_terms_normalized
                if outlet.credit_terms_normalized
                else "Not recorded in source data",
            },
            "billing_six_months": six_month_table,
            "historical_remarks": [
                {
                    "visit_id": hv.visit_id,
                    "visit_date": hv.visit_date.isoformat() if hv.visit_date else hv.visit_date_raw,
                    "bdm_code": hv.bdm_code,
                    "bdm_name": hv.bdm_name,
                    "duration_mins": hv.duration_mins,  # None preserved!
                    "purpose": hv.purpose_raw,
                    "remarks": hv.remarks,
                }
                for hv in hist_visits
            ],
            "recent_app_visits": [
                {
                    "id": v.id,
                    "visit_code": v.visit_code,
                    "visit_date": v.visit_date.isoformat(),
                    "purpose": v.purpose,
                    "duration_minutes": v.duration_minutes,
                    "agreed_next_action": v.agreed_next_action,
                    "verification_status": v.verification_status,
                }
                for v in app_visits
            ],
        },
        "follow_ups": [
            {
                "id": f.id,
                "agreed_action": f.agreed_action,
                "due_date": f.due_date.isoformat() if f.due_date else None,
                "status": f.status,
            }
            for f in follow_ups
        ],
        "recent_calls": [
            {
                "id": c.id,
                "call_date": c.call_date.isoformat(),
                "outcome": c.outcome,
                "notes": c.notes,
                "updated_phone": c.updated_phone,
                "created_at": c.created_at.isoformat(),
            }
            for c in calls
        ],
        "checklist_template": {
            "id": template.id if template else None,
            "outlet_type_key": tpl_key,
            "name": template.name if template else f"{outlet.outlet_type} Checklist",
            "questions": questions,
        },
    }


@router.post("/{outlet_code}/call")
def record_call_outcome(
    outlet_code: str,
    payload: CallCheckCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    outlet = db.get(Outlet, outlet_code)
    if not outlet:
        raise HTTPException(status_code=404, detail="Outlet not found.")
    _check_outlet_access(outlet, user)

    bdm_code = user.bdm_code or outlet.assigned_bdm_code
    if not bdm_code:
        raise HTTPException(status_code=400, detail="No BDM code associated with this action.")

    phone_used = outlet.phone_normalized or outlet.phone_raw
    call = DailyCallCheck(
        outlet_code=outlet_code,
        bdm_code=bdm_code,
        call_date=date.today(),
        outcome=payload.outcome,
        notes=payload.notes,
        phone_used=phone_used,
        updated_phone=payload.updated_phone,
    )
    db.add(call)

    # Optionally update missing/incorrect owner phone (keep phone_raw untouched for source audit!)
    if payload.updated_phone:
        outlet.phone_normalized = payload.updated_phone
        outlet.phone_updated_by = user.username
        outlet.phone_updated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(call)
    return {
        "id": call.id,
        "outlet_code": call.outlet_code,
        "call_date": call.call_date.isoformat(),
        "outcome": call.outcome,
        "notes": call.notes,
        "phone_current": outlet.phone_normalized or outlet.phone_raw,
        "updated_phone": call.updated_phone,
        "note": "Call outcome recorded separately from visit completion.",
    }


@router.patch("/{outlet_code}/phone")
def update_outlet_phone(
    outlet_code: str,
    payload: PhoneUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    outlet = db.get(Outlet, outlet_code)
    if not outlet:
        raise HTTPException(status_code=404, detail="Outlet not found.")
    _check_outlet_access(outlet, user)

    outlet.phone_normalized = payload.phone
    outlet.phone_updated_by = user.username
    outlet.phone_updated_at = datetime.now(timezone.utc)
    db.commit()
    return {
        "outlet_code": outlet.outlet_code,
        "phone": outlet.phone_normalized,
        "phone_raw_preserved": outlet.phone_raw,
        "updated_by": user.username,
    }
