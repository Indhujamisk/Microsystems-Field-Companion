from datetime import date
from sqlalchemy.orm import Session
from app.models import BillingMonthly, FollowUp, HistoricalVisit, Outlet
from app.services.priority_engine import compute_priority_score


def answer_bdm_copilot(
    db: Session,
    bdm_code: str,
    question: str,
    outlet_code: str | None = None,
) -> dict:
    """
    Deterministic, fact-grounded BDM Copilot (rule-based database retrieval).
    Never invents billing values, owner information, visits, or payment details.
    Every statement cites actual PostgreSQL rows.
    """
    q = question.lower().strip()
    outlets = db.query(Outlet).filter(Outlet.assigned_bdm_code == bdm_code).all()
    outlet_codes = [o.outlet_code for o in outlets]
    if not outlets:
        return {
            "answer": "No outlets are currently assigned to your BDM account.",
            "evidence": [],
            "mode": "database_rule_based",
            "note": "No external LLM is active; answers are retrieved strictly from database records.",
        }

    all_months = sorted({r[0] for r in db.query(BillingMonthly.month_raw).distinct().all()})
    billing_rows = db.query(BillingMonthly).filter(BillingMonthly.outlet_code.in_(outlet_codes)).all()
    billing_by_outlet: dict[str, list[dict]] = {}
    for b in billing_rows:
        billing_by_outlet.setdefault(b.outlet_code, []).append(
            {"month": b.month_raw, "units": b.units, "value": float(b.value)}
        )
    max_val = max((sum(r["value"] for r in rows) for rows in billing_by_outlet.values()), default=0.0)

    # Last visit date per outlet
    hist_rows = (
        db.query(HistoricalVisit)
        .filter(HistoricalVisit.outlet_code.in_(outlet_codes))
        .order_by(HistoricalVisit.visit_date.desc())
        .all()
    )
    last_visit_map: dict[str, HistoricalVisit] = {}
    for hv in hist_rows:
        if hv.outlet_code not in last_visit_map:
            last_visit_map[hv.outlet_code] = hv

    # Follow-ups
    follow_ups = db.query(FollowUp).filter(FollowUp.bdm_code == bdm_code).all()
    today = date.today()

    # Specific outlet lookup
    target_outlet = None
    if outlet_code:
        target_outlet = next((o for o in outlets if o.outlet_code == outlet_code), None)
    if not target_outlet:
        for o in outlets:
            if o.outlet_code.lower() in q or (o.outlet_name and o.outlet_name.lower() in q):
                target_outlet = o
                break

    if "follow" in q or "overdue" in q:
        overdue = [f for f in follow_ups if f.status == "Overdue" or (f.status in ("Pending", "In Progress") and f.due_date and f.due_date < today)]
        pending = [f for f in follow_ups if f.status in ("Pending", "In Progress") and f not in overdue]
        if not overdue and not pending:
            return {
                "answer": "You currently have no pending or overdue follow-ups recorded in the system.",
                "evidence": [],
                "mode": "database_rule_based",
            }
        lines = []
        evidence = []
        for f in (overdue + pending)[:6]:
            tag = "OVERDUE" if f in overdue else f.status
            lines.append(f"- [{tag}] {f.outlet_code}: {f.agreed_action} (Due: {f.due_date or 'No due date'})")
            evidence.append({"type": "follow_up", "outlet_code": f.outlet_code, "due_date": str(f.due_date) if f.due_date else None, "status": tag})
        return {
            "answer": f"Found {len(overdue)} overdue and {len(pending)} pending follow-ups:\n" + "\n".join(lines),
            "evidence": evidence,
            "mode": "database_rule_based",
        }

    if ("previous visit" in q or "last visit" in q or "happened" in q) and target_outlet:
        hv = last_visit_map.get(target_outlet.outlet_code)
        if not hv:
            return {
                "answer": f"No historical visit is recorded for {target_outlet.outlet_code} ({target_outlet.outlet_name or 'Unnamed'}).",
                "evidence": [],
                "mode": "database_rule_based",
            }
        dur_text = f"{hv.duration_mins} mins" if hv.duration_mins is not None else "Unavailable (missing in source)"
        return {
            "answer": (
                f"Previous historical visit for {target_outlet.outlet_code} ({target_outlet.outlet_name or 'Unnamed'}): "
                f"Visit {hv.visit_id} on {hv.visit_date_raw}, Purpose: {hv.purpose_raw or 'Not recorded'}, "
                f"Duration: {dur_text}, Remarks: {hv.remarks or 'None recorded'}."
            ),
            "evidence": [{"type": "historical_visit", "visit_id": hv.visit_id, "visit_date": hv.visit_date_raw, "purpose": hv.purpose_raw, "remarks": hv.remarks}],
            "mode": "database_rule_based",
        }

    # Score outlets for prioritisation / "why" questions
    overdue_codes = {f.outlet_code for f in follow_ups if f.status == "Overdue" or (f.status in ("Pending", "In Progress") and f.due_date and f.due_date < today)}
    pending_codes = {f.outlet_code for f in follow_ups if f.status in ("Pending", "In Progress")}

    scored = []
    for o in outlets:
        hv = last_visit_map.get(o.outlet_code)
        p = compute_priority_score(
            outlet_derived_status=o.derived_status,
            onboarded_date=o.onboarded_date,
            billing_records=billing_by_outlet.get(o.outlet_code, []),
            all_months=all_months,
            last_visit_date=hv.visit_date if hv else None,
            has_overdue_followup=o.outlet_code in overdue_codes,
            has_pending_followup=o.outlet_code in pending_codes,
            max_historical_value_in_dataset=max_val,
            reference_date=today,
        )
        scored.append((o, p))

    if target_outlet and ("why" in q or "rank" in q or "score" in q or "explain" in q):
        match = next((pair for pair in scored if pair[0].outlet_code == target_outlet.outlet_code), None)
        if match:
            o, p = match
            missing_txt = f" Missing inputs renormalised: {', '.join(p['missing_components'])}." if p["missing_components"] else ""
            return {
                "answer": (
                    f"{o.outlet_code} ({o.outlet_name or 'Unnamed'}) has priority score {p['score']}/100 "
                    f"(Derived status: {o.derived_status}; Original: {o.original_status or 'Missing'}). "
                    f"Reasons: {'; '.join(p['all_reasons'])}.{missing_txt}"
                ),
                "evidence": [{"type": "priority_breakdown", "outlet_code": o.outlet_code, "components": p["components"], "score": p["score"]}],
                "mode": "database_rule_based",
            }

    # Default: top 5 prioritised outlets
    scored.sort(key=lambda pair: pair[1]["score"], reverse=True)
    top5 = scored[:5]
    lines = [
        f"{idx+1}. {o.outlet_code} — {o.outlet_name or 'Unnamed'} ({o.town_normalized}, {o.derived_status}) · Score {p['score']}: {p['reason']}"
        for idx, (o, p) in enumerate(top5)
    ]
    return {
        "answer": "Top 5 recommended outlets in your territory (rule-based formula P = 30B + 25D + 20F + 15N + 10R):\n" + "\n".join(lines),
        "evidence": [
            {"type": "outlet_priority", "outlet_code": o.outlet_code, "score": p["score"], "reason": p["reason"], "derived_status": o.derived_status}
            for o, p in top5
        ],
        "mode": "database_rule_based",
        "note": "Grounded strictly in PostgreSQL records. No external LLM is used.",
    }
