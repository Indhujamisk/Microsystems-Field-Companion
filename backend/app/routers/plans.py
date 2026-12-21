from datetime import date, datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import BeatPlan, BeatPlanOutlet, Outlet, User, Visit
from app.schemas import BeatPlanConfirmRequest, BeatPlanSaveRequest
from app.security import get_current_user
from app.services.outlet_helpers import build_outlet_context, serialize_outlet_card
from app.services.routing import (
    compute_leg_distances,
    fetch_osrm_route,
    nearest_neighbour_order,
    simulated_start_near,
)

router = APIRouter(prefix="/plans", tags=["Beat Planning & Routing"])


def _resolve_bdm_code(user: User, db: Session, requested_bdm: Optional[str] = None) -> str:
    if user.role == "bdm":
        if not user.bdm_code:
            raise HTTPException(status_code=400, detail="BDM user has no assigned territory.")
        return user.bdm_code
    if requested_bdm:
        return requested_bdm
    return "BDM002"


def _serialize_plan(plan: Optional[BeatPlan], db: Session) -> Optional[dict]:
    if not plan:
        return None
    items = (
        db.query(BeatPlanOutlet)
        .filter(BeatPlanOutlet.beat_plan_id == plan.id)
        .order_by(BeatPlanOutlet.sequence_order.asc())
        .all()
    )
    outlets = [db.get(Outlet, it.outlet_code) for it in items]
    outlets = [o for o in outlets if o is not None]
    ctx = build_outlet_context(db, outlets)
    omap = {o.outlet_code: serialize_outlet_card(o, ctx) for o in outlets}

    # Monthly visit frequency check
    month_start = plan.plan_date.replace(day=1)
    planned_this_month_map = {}
    if outlets:
        codes = [o.outlet_code for o in outlets]
        rows = (
            db.query(BeatPlanOutlet.outlet_code, BeatPlan.plan_date)
            .join(BeatPlan, BeatPlan.id == BeatPlanOutlet.beat_plan_id)
            .filter(
                BeatPlanOutlet.outlet_code.in_(codes),
                BeatPlan.plan_date >= month_start,
                BeatPlan.id != plan.id,
            )
            .all()
        )
        for oc, pdt in rows:
            planned_this_month_map.setdefault(oc, []).append(pdt.isoformat())

    serialized_items = []
    for it in items:
        card = omap.get(it.outlet_code)
        if not card:
            continue
        serialized_items.append(
            {
                "id": it.id,
                "sequence_order": it.sequence_order,
                "outlet_code": it.outlet_code,
                "outlet": card,
                "priority_score_at_plan": it.priority_score_at_plan,
                "override_flag": it.override_flag,
                "override_reason": it.override_reason,
                "leg_distance_km": it.leg_distance_km,
                "other_plans_this_month": planned_this_month_map.get(it.outlet_code, []),
            }
        )

    # Active today visits for quick start/continue status
    today_visits = (
        db.query(Visit)
        .filter(Visit.bdm_code == plan.bdm_code, Visit.visit_date == plan.plan_date)
        .all()
    )
    visit_by_outlet = {v.outlet_code: {"id": v.id, "visit_code": v.visit_code, "status": v.status} for v in today_visits}
    for s in serialized_items:
        s["today_visit"] = visit_by_outlet.get(s["outlet_code"])
        s["visit_completed_today"] = bool(s["today_visit"] and s["today_visit"]["status"] == "submitted")

    completed_today_count = sum(1 for s in serialized_items if s["visit_completed_today"])
    remaining_count = len(serialized_items) - completed_today_count

    return {
        "id": plan.id,
        "bdm_code": plan.bdm_code,
        "plan_date": plan.plan_date.isoformat(),
        "status": plan.status,
        "start_point": {
            "lat": plan.start_lat,
            "lng": plan.start_lng,
            "label": plan.start_label or "SIMULATED START LOCATION",
            "is_simulated": plan.is_simulated_start,
        }
        if plan.start_lat is not None and plan.start_lng is not None
        else None,
        "route_method": plan.route_method,
        "route_distance_label": "Estimated road distance (OSRM)" if plan.route_method == "osrm" else "Straight-line distance (Haversine)",
        "total_distance_km": plan.total_distance_km,
        "route_geometry": plan.route_geometry_json,
        "confirmed_at": plan.confirmed_at.isoformat() if plan.confirmed_at else None,
        "selected_count": len(serialized_items),
        "completed_today_count": completed_today_count,
        "remaining_count": remaining_count,
        "outlets": serialized_items,
        "missing_coord_count": sum(1 for s in serialized_items if s["outlet"]["latitude"] is None or s["outlet"]["longitude"] is None),
    }


def _recompute_haversine_on_plan(plan: BeatPlan, outlet_objs: list[dict]) -> tuple[list[dict], float]:
    first_with_coord = next((o for o in outlet_objs if o.get("latitude") is not None and o.get("longitude") is not None), None)
    if not first_with_coord:
        plan.start_lat = None
        plan.start_lng = None
        plan.start_label = "SIMULATED START LOCATION (unavailable — no outlet coordinates)"
        plan.is_simulated_start = True
        plan.route_method = "haversine"
        plan.total_distance_km = None
        plan.route_geometry_json = None
        return [{**o, "leg_distance_km": None} for o in outlet_objs], 0.0

    start_lat, start_lng = simulated_start_near(first_with_coord["latitude"], first_with_coord["longitude"])
    plan.start_lat = start_lat
    plan.start_lng = start_lng
    plan.start_label = "SIMULATED START LOCATION"
    plan.is_simulated_start = True

    with_legs, total_km = compute_leg_distances(start_lat, start_lng, outlet_objs)
    polyline = [[start_lat, start_lng]]
    for o in with_legs:
        if o.get("latitude") is not None and o.get("longitude") is not None:
            polyline.append([o["latitude"], o["longitude"]])
    plan.route_method = "haversine"
    plan.total_distance_km = total_km
    plan.route_geometry_json = polyline
    return with_legs, total_km


@router.get("/today")
def get_today_plan(
    plan_date: Optional[date] = Query(default=None),
    bdm_code: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_date = plan_date or date.today()
    resolved_bdm = _resolve_bdm_code(user, db, bdm_code)
    plan = (
        db.query(BeatPlan)
        .filter(BeatPlan.bdm_code == resolved_bdm, BeatPlan.plan_date == target_date)
        .first()
    )
    return {
        "plan_date": target_date.isoformat(),
        "bdm_code": resolved_bdm,
        "monthly_frequency_default": get_settings().MAX_PLANNED_VISITS_PER_OUTLET_PER_MONTH,
        "plan": _serialize_plan(plan, db),
    }


@router.post("/save")
def save_plan(
    payload: BeatPlanSaveRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_date = payload.plan_date or date.today()
    resolved_bdm = _resolve_bdm_code(user, db)

    plan = (
        db.query(BeatPlan)
        .filter(BeatPlan.bdm_code == resolved_bdm, BeatPlan.plan_date == target_date)
        .first()
    )
    if not plan:
        plan = BeatPlan(
            bdm_code=resolved_bdm,
            plan_date=target_date,
            status="draft",
            start_label="SIMULATED START LOCATION",
            is_simulated_start=True,
            route_method="haversine",
        )
        db.add(plan)
        db.flush()

    # Validate outlets belong to BDM territory if BDM role
    codes = [it.outlet_code for it in payload.outlets]
    unique_codes = list(dict.fromkeys(codes))
    outlets = db.query(Outlet).filter(Outlet.outlet_code.in_(unique_codes)).all() if unique_codes else []
    omap = {o.outlet_code: o for o in outlets}
    if user.role == "bdm":
        for o in outlets:
            if o.assigned_bdm_code != resolved_bdm:
                raise HTTPException(status_code=403, detail=f"Outlet {o.outlet_code} is outside your assigned territory.")

    ctx = build_outlet_context(db, outlets)
    score_map = {o.outlet_code: serialize_outlet_card(o, ctx)["priority_score"] for o in outlets}

    # Build ordered list
    ordered_inputs = []
    seen = set()
    for it in sorted(payload.outlets, key=lambda x: x.sequence_order):
        if it.outlet_code in omap and it.outlet_code not in seen:
            seen.add(it.outlet_code)
            o = omap[it.outlet_code]
            ordered_inputs.append(
                {
                    "outlet_code": it.outlet_code,
                    "latitude": o.latitude,
                    "longitude": o.longitude,
                    "override_flag": it.override_flag,
                    "override_reason": it.override_reason,
                    "priority_score": score_map.get(it.outlet_code),
                }
            )

    if payload.optimize and ordered_inputs:
        first_c = next((x for x in ordered_inputs if x["latitude"] is not None and x["longitude"] is not None), None)
        if first_c:
            slat, slng = simulated_start_near(first_c["latitude"], first_c["longitude"])
            ordered_inputs = nearest_neighbour_order(slat, slng, ordered_inputs)

    with_legs, _ = _recompute_haversine_on_plan(plan, ordered_inputs)

    # Replace plan items cleanly
    db.query(BeatPlanOutlet).filter(BeatPlanOutlet.beat_plan_id == plan.id).delete()
    db.flush()
    for idx, item in enumerate(with_legs, start=1):
        db.add(
            BeatPlanOutlet(
                beat_plan_id=plan.id,
                outlet_code=item["outlet_code"],
                sequence_order=idx,
                priority_score_at_plan=item.get("priority_score"),
                override_flag=bool(item.get("override_flag", False)),
                override_reason=item.get("override_reason"),
                leg_distance_km=item.get("leg_distance_km"),
            )
        )
    db.commit()
    db.refresh(plan)
    return _serialize_plan(plan, db)


@router.post("/confirm")
async def confirm_plan(
    payload: BeatPlanConfirmRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_date = payload.plan_date or date.today()
    resolved_bdm = _resolve_bdm_code(user, db)

    if payload.outlets is not None:
        save_plan(
            BeatPlanSaveRequest(plan_date=target_date, outlets=payload.outlets, optimize=False),
            user=user,
            db=db,
        )

    plan = (
        db.query(BeatPlan)
        .filter(BeatPlan.bdm_code == resolved_bdm, BeatPlan.plan_date == target_date)
        .first()
    )
    if not plan:
        raise HTTPException(status_code=404, detail="No draft beat plan found for today.")

    items = (
        db.query(BeatPlanOutlet)
        .filter(BeatPlanOutlet.beat_plan_id == plan.id)
        .order_by(BeatPlanOutlet.sequence_order.asc())
        .all()
    )
    if not items:
        raise HTTPException(status_code=400, detail="Select at least one outlet before confirming the daily plan.")

    outlet_objs = []
    for it in items:
        o = db.get(Outlet, it.outlet_code)
        if o:
            outlet_objs.append({"item": it, "outlet_code": o.outlet_code, "latitude": o.latitude, "longitude": o.longitude})

    with_legs, total_km = _recompute_haversine_on_plan(plan, outlet_objs)

    # Attempt OSRM road route if requested & coordinates exist
    if payload.use_osrm and plan.start_lat is not None and plan.start_lng is not None:
        osrm = await fetch_osrm_route(plan.start_lat, plan.start_lng, outlet_objs)
        if osrm:
            plan.route_method = "osrm"
            plan.total_distance_km = osrm["total_distance_km"]
            plan.route_geometry_json = osrm["geometry"]
            # Map leg distances back to items that have coordinates
            coord_items = [x for x in with_legs if x["latitude"] is not None and x["longitude"] is not None]
            for idx, x in enumerate(coord_items):
                if idx < len(osrm["leg_distances_km"]):
                    x["item"].leg_distance_km = osrm["leg_distances_km"][idx]
        else:
            for x in with_legs:
                x["item"].leg_distance_km = x["leg_distance_km"]
    else:
        for x in with_legs:
            x["item"].leg_distance_km = x["leg_distance_km"]

    plan.status = "confirmed"
    plan.confirmed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(plan)
    return _serialize_plan(plan, db)
