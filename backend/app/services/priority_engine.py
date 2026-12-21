from datetime import date
from typing import Optional


WEIGHTS = {
    "B": 30.0,  # billing decline score
    "D": 25.0,  # days since last visit score
    "F": 20.0,  # follow-up urgency score
    "N": 15.0,  # new/reactivation need score
    "R": 10.0,  # historical billing importance score
}


def compute_priority_score(
    outlet_derived_status: str,
    onboarded_date: Optional[date],
    billing_records: list[dict],
    all_months: list[str],
    last_visit_date: Optional[date],
    has_overdue_followup: bool,
    has_pending_followup: bool,
    max_historical_value_in_dataset: float,
    reference_date: date,
) -> dict:
    """
    Transparent rule-based priority formula:
      P = 30B + 25D + 20F + 15N + 10R

    Each component is normalized to [0, 1].
    If a component's underlying data is missing, it is NOT invented — available weights
    are renormalised to sum to 100.
    """
    components: dict[str, Optional[float]] = {"B": None, "D": None, "F": None, "N": None, "R": None}
    reasons: list[str] = []

    sorted_months = sorted(all_months)
    billing_map = {b["month"]: b for b in billing_records}

    # --- B: Billing decline score (0..1) ---
    if len(sorted_months) >= 3:
        recent_3 = sorted_months[-3:]
        earlier_3 = sorted_months[-6:-3] if len(sorted_months) >= 6 else sorted_months[:-3]
        has_recent = any(m in billing_map for m in recent_3)
        has_earlier = any(m in billing_map for m in earlier_3)
        if has_earlier and not has_recent:
            components["B"] = 1.0
            reasons.append("No billing in recent three months")
        elif has_earlier and has_recent:
            early_avg = sum(float(billing_map[m]["value"]) for m in earlier_3 if m in billing_map) / len(
                [m for m in earlier_3 if m in billing_map]
            )
            recent_avg = sum(float(billing_map[m]["value"]) for m in recent_3 if m in billing_map) / len(
                [m for m in recent_3 if m in billing_map]
            )
            if early_avg > 0:
                decline_ratio = max(0.0, min(1.0, (early_avg - recent_avg) / early_avg))
                components["B"] = round(decline_ratio, 4)
                if decline_ratio >= 0.4:
                    reasons.append(f"Billing declined ~{int(decline_ratio * 100)}% vs earlier months")
        elif not has_earlier and has_recent:
            # Check latest 2 vs earlier if present
            latest_m = sorted_months[-1]
            prev_m = sorted_months[-2]
            if latest_m not in billing_map and prev_m in billing_map:
                components["B"] = 0.7
                reasons.append(f"Billing dropped off in latest month ({latest_m})")
            else:
                components["B"] = 0.1
        # If NO billing history at all in dataset, B stays None (missing — renormalised!)

    # --- D: Days since last visit score (0..1) ---
    if last_visit_date is not None:
        days_since = max(0, (reference_date - last_visit_date).days)
        # Scale: 0 days -> 0.0, 90+ days -> 1.0
        d_score = min(1.0, days_since / 90.0)
        components["D"] = round(d_score, 4)
        if days_since >= 60:
            reasons.append(f"Last visited {days_since} days ago")
    # If never visited / missing date, leave None so weight renormalises

    # --- F: Follow-up urgency score (0..1) ---
    if has_overdue_followup:
        components["F"] = 1.0
        reasons.append("Follow-up overdue")
    elif has_pending_followup:
        components["F"] = 0.65
        reasons.append("Pending follow-up action")
    else:
        components["F"] = 0.0

    # --- N: New / reactivation need score (0..1) ---
    if outlet_derived_status == "HOLD":
        components["N"] = 0.95
        reasons.append("Newly onboarded outlet approaching its first review")
    elif outlet_derived_status == "DORMANT":
        components["N"] = 0.90
        reasons.append("Dormant outlet needing reactivation check")
    elif outlet_derived_status == "INACTIVE":
        components["N"] = 0.75
        reasons.append("Inactive outlet with no recent billing")
    elif outlet_derived_status == "UNCLASSIFIED":
        components["N"] = 0.50
        reasons.append("Unclassified billing pattern needs field verification")
    elif outlet_derived_status == "ACTIVE":
        components["N"] = 0.20

    # --- R: Historical billing importance score (0..1) ---
    if billing_records and max_historical_value_in_dataset > 0:
        total_val = sum(float(b["value"]) for b in billing_records)
        r_score = min(1.0, total_val / max_historical_value_in_dataset)
        components["R"] = round(r_score, 4)
        if r_score >= 0.35:
            reasons.append("Previously high billing value")
    # If no billing records exist, leave R as None (do not invent)

    # Renormalise available weights
    available_weight = sum(WEIGHTS[k] for k, v in components.items() if v is not None)
    if available_weight <= 0:
        final_score = 0.0
    else:
        weighted_sum = sum(WEIGHTS[k] * v for k, v in components.items() if v is not None)
        final_score = round((weighted_sum / available_weight) * 100.0, 1)

    missing_components = [k for k, v in components.items() if v is None]
    if not reasons:
        reasons.append("Routine territory coverage check")

    return {
        "score": final_score,
        "components": components,
        "weights_base": WEIGHTS,
        "available_weight_sum": available_weight,
        "missing_components": missing_components,
        "reason": reasons[0],
        "all_reasons": reasons,
        "formula": "P = 30B + 25D + 20F + 15N + 10R (renormalised for missing data)",
    }
