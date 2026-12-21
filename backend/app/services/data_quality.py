from sqlalchemy.orm import Session
from app.models import (
    BillingMonthly,
    DataQualityFlag,
    HistoricalVisit,
    Outlet,
    Visit,
    VisitAttachment,
)


def generate_data_quality_flags(db: Session) -> dict:
    """
    Scan source and application records to populate/refresh data_quality_flags
    WITHOUT ever modifying or overwriting source records.
    Preserves existing manager review notes/resolutions on already-existing flag_codes.
    """
    existing_codes = {row[0] for row in db.query(DataQualityFlag.flag_code).all()}
    new_flags: list[DataQualityFlag] = []
    counts: dict[str, int] = {}

    def add_flag(
        flag_code: str,
        category: str,
        severity: str,
        entity_type: str,
        description: str,
        outlet_code: str = None,
        historical_visit_id: str = None,
        visit_id: int = None,
        source_snapshot_json: dict = None,
    ):
        counts[category] = counts.get(category, 0) + 1
        if flag_code in existing_codes:
            return
        existing_codes.add(flag_code)
        new_flags.append(
            DataQualityFlag(
                flag_code=flag_code,
                category=category,
                severity=severity,
                entity_type=entity_type,
                outlet_code=outlet_code,
                historical_visit_id=historical_visit_id,
                visit_id=visit_id,
                description=description,
                source_snapshot_json=source_snapshot_json,
                review_status="open",
            )
        )

    outlets = db.query(Outlet).all()
    outlet_map = {o.outlet_code: o for o in outlets}

    # Billing summary per outlet for status/billing inconsistency check
    billed_outlets = {
        row[0] for row in db.query(BillingMonthly.outlet_code).distinct().all()
    }

    for o in outlets:
        # 1. Missing owner phone
        if not o.phone_normalized or o.phone_normalized.strip() in ("", "0"):
            add_flag(
                flag_code=f"DQ-PHONE-{o.outlet_code}",
                category="missing_owner_phone",
                severity="high",
                entity_type="outlet",
                outlet_code=o.outlet_code,
                description=f"Outlet {o.outlet_code} ({o.outlet_name or 'Unnamed'}) is missing a valid owner phone number (raw: {o.phone_raw!r}).",
                source_snapshot_json={"phone_raw": o.phone_raw, "town": o.town_normalized},
            )

        # 2. Missing outlet coordinates
        if o.latitude is None or o.longitude is None:
            add_flag(
                flag_code=f"DQ-COORD-{o.outlet_code}",
                category="missing_outlet_coordinates",
                severity="medium",
                entity_type="outlet",
                outlet_code=o.outlet_code,
                description=f"Outlet {o.outlet_code} ({o.outlet_name or 'Unnamed'}) is missing latitude/longitude coordinates.",
                source_snapshot_json={"town": o.town_normalized, "latitude": o.latitude, "longitude": o.longitude},
            )

        # 3. Status / billing inconsistencies
        orig = (o.status_normalized or "").lower()
        if orig in ("inactive", "dormant", "hold") and o.derived_status == "ACTIVE":
            add_flag(
                flag_code=f"DQ-STAT-{o.outlet_code}",
                category="status_billing_inconsistency",
                severity="high",
                entity_type="outlet",
                outlet_code=o.outlet_code,
                description=f"Outlet {o.outlet_code} ({o.outlet_name or 'Unnamed'}) has original status '{o.original_status}' but derived status is ACTIVE based on billing in latest two months.",
                source_snapshot_json={
                    "original_status": o.original_status,
                    "derived_status": o.derived_status,
                    "reason": o.derived_status_reason,
                },
            )
        elif orig == "active" and o.derived_status in ("INACTIVE", "DORMANT"):
            add_flag(
                flag_code=f"DQ-STAT-{o.outlet_code}",
                category="status_billing_inconsistency",
                severity="medium",
                entity_type="outlet",
                outlet_code=o.outlet_code,
                description=f"Outlet {o.outlet_code} ({o.outlet_name or 'Unnamed'}) has original status '{o.original_status}' but derived status is {o.derived_status} ({'no billing records' if o.outlet_code not in billed_outlets else 'recent billing gap'}).",
                source_snapshot_json={
                    "original_status": o.original_status,
                    "derived_status": o.derived_status,
                    "has_any_billing": o.outlet_code in billed_outlets,
                },
            )

    # Historical visits checks
    hist_visits = db.query(HistoricalVisit).all()
    for hv in hist_visits:
        outlet = outlet_map.get(hv.outlet_code) if hv.outlet_code else None
        purpose_norm = (hv.purpose_normalized or "").strip().lower()

        # 4. Historical onboarding-purpose conflict (> 60 days after onboarded_date)
        if purpose_norm == "new onboarding" and outlet and outlet.onboarded_date and hv.visit_date:
            delta_days = (hv.visit_date - outlet.onboarded_date).days
            if delta_days > 60:
                is_meenakshi = bool(outlet.outlet_name and "meenakshi traders" in outlet.outlet_name.lower())
                add_flag(
                    flag_code=f"DQ-ONB-{hv.visit_id}",
                    category="historical_onboarding_conflict",
                    severity="high" if is_meenakshi else "medium",
                    entity_type="historical_visit",
                    outlet_code=hv.outlet_code,
                    historical_visit_id=hv.visit_id,
                    description=(
                        f"Historical visit {hv.visit_id} on {hv.visit_date} for {outlet.outlet_code} "
                        f"({outlet.outlet_name or 'Unnamed'}) is labelled 'New onboarding', "
                        f"but the outlet was onboarded {delta_days} days earlier on {outlet.onboarded_date}."
                    ),
                    source_snapshot_json={
                        "visit_id": hv.visit_id,
                        "outlet_name": outlet.outlet_name,
                        "bdm_code": hv.bdm_code,
                        "visit_date": hv.visit_date.isoformat(),
                        "onboarded_date": outlet.onboarded_date.isoformat(),
                        "days_after_onboarding": delta_days,
                        "purpose_raw": hv.purpose_raw,
                        "remarks": hv.remarks,
                    },
                )

        # 5. Missing historical visit duration
        if hv.duration_mins is None:
            add_flag(
                flag_code=f"DQ-DUR-{hv.visit_id}",
                category="missing_historical_duration",
                severity="low",
                entity_type="historical_visit",
                outlet_code=hv.outlet_code,
                historical_visit_id=hv.visit_id,
                description=f"Historical visit {hv.visit_id} on {hv.visit_date_raw} is missing visit duration (preserved as unavailable).",
                source_snapshot_json={"visit_id": hv.visit_id, "bdm_code": hv.bdm_code, "check_in": hv.check_in_raw},
            )

        # 6. Missing visit purpose
        if not hv.purpose_normalized or hv.purpose_normalized.strip() == "":
            add_flag(
                flag_code=f"DQ-PURP-{hv.visit_id}",
                category="missing_visit_purpose",
                severity="low",
                entity_type="historical_visit",
                outlet_code=hv.outlet_code,
                historical_visit_id=hv.visit_id,
                description=f"Historical visit {hv.visit_id} on {hv.visit_date_raw} has no recorded purpose.",
                source_snapshot_json={"visit_id": hv.visit_id, "bdm_code": hv.bdm_code},
            )

        # 7. Missing visit action / remarks
        if not hv.remarks or hv.remarks.strip() == "":
            add_flag(
                flag_code=f"DQ-ACT-{hv.visit_id}",
                category="missing_visit_action",
                severity="low",
                entity_type="historical_visit",
                outlet_code=hv.outlet_code,
                historical_visit_id=hv.visit_id,
                description=f"Historical visit {hv.visit_id} on {hv.visit_date_raw} has no recorded remarks or agreed action.",
                source_snapshot_json={"visit_id": hv.visit_id, "bdm_code": hv.bdm_code},
            )

    # New application visits checks
    app_visits = db.query(Visit).all()
    att_visit_ids = {r[0] for r in db.query(VisitAttachment.visit_id).distinct().all()}
    for v in app_visits:
        if v.status != "submitted":
            add_flag(
                flag_code=f"DQ-INCOMP-{v.visit_code}",
                category="incomplete_new_visit",
                severity="medium",
                entity_type="visit",
                outlet_code=v.outlet_code,
                visit_id=v.id,
                description=f"Application visit {v.visit_code} is still in '{v.status}' state without check-out submission.",
                source_snapshot_json={"visit_code": v.visit_code, "bdm_code": v.bdm_code, "status": v.status},
            )
        if v.status == "submitted" and v.id not in att_visit_ids:
            add_flag(
                flag_code=f"DQ-EVID-{v.visit_code}",
                category="missing_required_evidence",
                severity="high",
                entity_type="visit",
                outlet_code=v.outlet_code,
                visit_id=v.id,
                description=f"Submitted visit {v.visit_code} is missing required stock/product photo evidence.",
                source_snapshot_json={"visit_code": v.visit_code, "bdm_code": v.bdm_code},
            )

    if new_flags:
        # Bulk save in chunks for fast Neon PostgreSQL insertion
        chunk = 500
        for i in range(0, len(new_flags), chunk):
            db.add_all(new_flags[i : i + chunk])
            db.flush()
        db.commit()

    return {"created": len(new_flags), "scanned_counts": counts}
