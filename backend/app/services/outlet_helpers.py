from datetime import date
from sqlalchemy.orm import Session
from app.models import (
    BDM,
    BillingMonthly,
    DailyCallCheck,
    FollowUp,
    HistoricalVisit,
    Outlet,
    Visit,
)
from app.services.priority_engine import compute_priority_score


def build_outlet_context(db: Session, outlets: list[Outlet], reference_date: date | None = None) -> dict:
    ref_date = reference_date or date.today()
    codes = [o.outlet_code for o in outlets]
    all_months = sorted({r[0] for r in db.query(BillingMonthly.month_raw).distinct().all()})

    bdm_map = {b.bdm_code: b for b in db.query(BDM).all()}

    billing_by_outlet: dict[str, list[dict]] = {}
    if codes:
        for b in db.query(BillingMonthly).filter(BillingMonthly.outlet_code.in_(codes)).all():
            billing_by_outlet.setdefault(b.outlet_code, []).append(
                {"month": b.month_raw, "units": b.units, "value": float(b.value)}
            )
    for k in billing_by_outlet:
        billing_by_outlet[k].sort(key=lambda r: r["month"])

    # Dataset-wide max total billing for consistent R normalization
    max_val = max(
        (sum(r["value"] for r in rows) for rows in billing_by_outlet.values()),
        default=0.0,
    )

    last_hist_map: dict[str, HistoricalVisit] = {}
    if codes:
        hvs = (
            db.query(HistoricalVisit)
            .filter(HistoricalVisit.outlet_code.in_(codes))
            .order_by(HistoricalVisit.visit_date.desc(), HistoricalVisit.visit_id.desc())
            .all()
        )
        for hv in hvs:
            if hv.outlet_code not in last_hist_map:
                last_hist_map[hv.outlet_code] = hv

    last_app_visit_map: dict[str, Visit] = {}
    if codes:
        avs = (
            db.query(Visit)
            .filter(Visit.outlet_code.in_(codes), Visit.status == "submitted")
            .order_by(Visit.visit_date.desc(), Visit.id.desc())
            .all()
        )
        for av in avs:
            if av.outlet_code not in last_app_visit_map:
                last_app_visit_map[av.outlet_code] = av

    latest_call_map: dict[str, DailyCallCheck] = {}
    if codes:
        calls = (
            db.query(DailyCallCheck)
            .filter(DailyCallCheck.outlet_code.in_(codes))
            .order_by(DailyCallCheck.call_date.desc(), DailyCallCheck.created_at.desc(), DailyCallCheck.id.desc())
            .all()
        )
        for c in calls:
            if c.outlet_code not in latest_call_map:
                latest_call_map[c.outlet_code] = c

    overdue_codes: set[str] = set()
    pending_codes: set[str] = set()
    if codes:
        for f in db.query(FollowUp).filter(FollowUp.outlet_code.in_(codes)).all():
            if f.status in ("Pending", "In Progress", "Overdue"):
                pending_codes.add(f.outlet_code)
                if f.status == "Overdue" or (f.due_date and f.due_date < ref_date):
                    overdue_codes.add(f.outlet_code)

    return {
        "all_months": all_months,
        "bdm_map": bdm_map,
        "billing_by_outlet": billing_by_outlet,
        "max_val": max_val,
        "last_hist_map": last_hist_map,
        "last_app_visit_map": last_app_visit_map,
        "latest_call_map": latest_call_map,
        "overdue_codes": overdue_codes,
        "pending_codes": pending_codes,
        "ref_date": ref_date,
    }


def serialize_outlet_card(o: Outlet, ctx: dict) -> dict:
    b_rows = ctx["billing_by_outlet"].get(o.outlet_code, [])
    all_months = ctx["all_months"]
    latest_m = all_months[-1] if all_months else None
    latest_bill = next((r for r in b_rows if r["month"] == latest_m), None)

    hv = ctx["last_hist_map"].get(o.outlet_code)
    av = ctx["last_app_visit_map"].get(o.outlet_code)
    # Pick the more recent visit date across historical and submitted app visits
    last_visit_date = None
    last_visit_source = None
    last_visit_purpose = None
    last_visit_remarks = None
    if hv and hv.visit_date:
        last_visit_date = hv.visit_date
        last_visit_source = "historical"
        last_visit_purpose = hv.purpose_raw
        last_visit_remarks = hv.remarks
    if av and av.visit_date and (last_visit_date is None or av.visit_date >= last_visit_date):
        last_visit_date = av.visit_date
        last_visit_source = "app"
        last_visit_purpose = av.purpose
        last_visit_remarks = av.agreed_next_action

    priority = compute_priority_score(
        outlet_derived_status=o.derived_status,
        onboarded_date=o.onboarded_date,
        billing_records=b_rows,
        all_months=all_months,
        last_visit_date=last_visit_date,
        has_overdue_followup=o.outlet_code in ctx["overdue_codes"],
        has_pending_followup=o.outlet_code in ctx["pending_codes"],
        max_historical_value_in_dataset=ctx["max_val"],
        reference_date=ctx["ref_date"],
    )

    call = ctx["latest_call_map"].get(o.outlet_code)
    bdm = ctx["bdm_map"].get(o.assigned_bdm_code) if o.assigned_bdm_code else None
    days_since_visit = (ctx["ref_date"] - last_visit_date).days if last_visit_date else None

    return {
        "outlet_code": o.outlet_code,
        "outlet_name": o.outlet_name,  # may be None (preserved!)
        "outlet_type": o.outlet_type,
        "town": o.town_normalized or o.town_raw,
        "territory": o.assigned_territory,
        "assigned_bdm_code": o.assigned_bdm_code,
        "assigned_bdm_name": bdm.name if bdm else None,
        "owner_name": o.owner_name,
        "phone": o.phone_normalized or o.phone_raw,
        "phone_raw": o.phone_raw,
        "onboarded_date": o.onboarded_date.isoformat() if o.onboarded_date else None,
        "credit_terms": o.credit_terms_normalized or o.credit_days_raw,
        "latitude": o.latitude,
        "longitude": o.longitude,
        "original_status": o.original_status,
        "derived_status": o.derived_status,
        "derived_status_reason": o.derived_status_reason,
        "status_rule_version": o.status_rule_version,
        "status_calculation_date": o.status_calculation_date.isoformat() if o.status_calculation_date else None,
        "priority_score": priority["score"],
        "priority_reason": priority["reason"],
        "priority_detail": priority,
        "billing_months_count": len(b_rows),
        "total_billing_value": round(sum(r["value"] for r in b_rows), 2),
        "total_billing_units": sum(r["units"] for r in b_rows),
        "latest_month": latest_m,
        "latest_month_billed": latest_bill is not None,
        "latest_month_units": latest_bill["units"] if latest_bill else None,
        "latest_month_value": latest_bill["value"] if latest_bill else None,
        "last_visit_date": last_visit_date.isoformat() if last_visit_date else None,
        "days_since_visit": days_since_visit,
        "last_visit_source": last_visit_source,
        "last_visit_purpose": last_visit_purpose,
        "last_visit_remarks": last_visit_remarks,
        "latest_call_outcome": call.outcome if call else None,
        "latest_call_date": call.call_date.isoformat() if call else None,
        "latest_call_notes": call.notes if call else None,
        "has_overdue_followup": o.outlet_code in ctx["overdue_codes"],
        "has_pending_followup": o.outlet_code in ctx["pending_codes"],
    }
