from datetime import date
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BDM, BeatPlan, BeatPlanOutlet, DailyCallCheck, FollowUp, Outlet, User, Visit
from app.schemas import CopilotQueryRequest
from app.security import get_current_user
from app.services.copilot import answer_bdm_copilot
from app.services.outlet_helpers import build_outlet_context, serialize_outlet_card

router = APIRouter(prefix="/bdm", tags=["BDM Workflow"])


@router.get("/my-day")
def my_day(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == "bdm" and not user.bdm_code:
        raise HTTPException(status_code=400, detail="BDM account is not linked to a BDM code.")

    today = date.today()
    bdm_code = user.bdm_code
    bdm = db.get(BDM, bdm_code) if bdm_code else None

    if bdm_code:
        outlets = db.query(Outlet).filter(Outlet.assigned_bdm_code == bdm_code).all()
    else:
        outlets = db.query(Outlet).all()

    ctx = build_outlet_context(db, outlets, reference_date=today)
    cards = [serialize_outlet_card(o, ctx) for o in outlets]
    cards.sort(key=lambda c: c["priority_score"], reverse=True)

    # Recommended outlets: top outlets scoring >= 50 (capped at top 10 for daily focus)
    recommended = [c for c in cards if c["priority_score"] >= 50][:10] or cards[:8]

    # Today's calls
    call_q = db.query(DailyCallCheck).filter(DailyCallCheck.call_date == today)
    if bdm_code:
        call_q = call_q.filter(DailyCallCheck.bdm_code == bdm_code)
    calls_today = call_q.all()
    called_outlets = {c.outlet_code for c in calls_today}
    # Confirmed = latest call today is 'available'
    latest_by_outlet = {}
    for c in sorted(calls_today, key=lambda x: (x.created_at, x.id)):
        latest_by_outlet[c.outlet_code] = c.outcome
    confirmed_outlets = {oc for oc, out in latest_by_outlet.items() if out == "available"}

    # Today's beat plan
    plan_q = db.query(BeatPlan).filter(BeatPlan.plan_date == today)
    if bdm_code:
        plan_q = plan_q.filter(BeatPlan.bdm_code == bdm_code)
    plan = plan_q.first()
    planned_count = 0
    if plan:
        planned_count = db.query(BeatPlanOutlet).filter(BeatPlanOutlet.beat_plan_id == plan.id).count()

    # Visits completed today
    visit_q = db.query(Visit).filter(Visit.visit_date == today)
    if bdm_code:
        visit_q = visit_q.filter(Visit.bdm_code == bdm_code)
    today_visits = visit_q.all()
    completed_visits = sum(1 for v in today_visits if v.status == "submitted")
    draft_visits = sum(1 for v in today_visits if v.status == "draft")

    # Pending / overdue follow-ups
    fu_q = db.query(FollowUp).filter(FollowUp.status.in_(["Pending", "In Progress", "Overdue"]))
    if bdm_code:
        fu_q = fu_q.filter(FollowUp.bdm_code == bdm_code)
    pending_fus = fu_q.all()
    overdue_fus = [f for f in pending_fus if f.status == "Overdue" or (f.due_date and f.due_date < today)]

    return {
        "date": today.isoformat(),
        "bdm": {
            "bdm_code": bdm.bdm_code if bdm else None,
            "name": bdm.name if bdm else user.full_name,
            "territory": bdm.territory if bdm else "All Territories",
        },
        "metrics": {
            "total_outlets": len(outlets),
            "recommended_outlets": len(recommended),
            "outlets_called": len(called_outlets),
            "outlets_confirmed": len(confirmed_outlets),
            "todays_planned_outlets": planned_count,
            "plan_status": plan.status if plan else "none",
            "completed_visits": completed_visits,
            "draft_visits": draft_visits,
            "pending_follow_ups": len(pending_fus),
            "overdue_follow_ups": len(overdue_fus),
        },
        "status_breakdown": {
            s: sum(1 for o in outlets if o.derived_status == s)
            for s in ["ACTIVE", "DORMANT", "INACTIVE", "HOLD", "UNCLASSIFIED"]
        },
        "recommended_preview": recommended[:5],
        "reminders": [
            {
                "id": f.id,
                "outlet_code": f.outlet_code,
                "agreed_action": f.agreed_action,
                "due_date": f.due_date.isoformat() if f.due_date else None,
                "is_overdue": bool(f.status == "Overdue" or (f.due_date and f.due_date < today)),
            }
            for f in (overdue_fus + [x for x in pending_fus if x not in overdue_fus])[:5]
        ],
        "calculation_note": "Derived statuses and priority scores are application-defined prototype assumptions, not official company definitions.",
    }


@router.post("/copilot")
def bdm_copilot(
    payload: CopilotQueryRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    bdm_code = user.bdm_code
    if not bdm_code:
        # For manager/admin demo, default to BDM002 (Madurai) if none specified
        first_bdm = db.query(BDM).order_by(BDM.bdm_code).first()
        bdm_code = first_bdm.bdm_code if first_bdm else None
    if not bdm_code:
        raise HTTPException(status_code=400, detail="No BDM territory found.")
    return answer_bdm_copilot(db, bdm_code, payload.question, payload.outlet_code)
