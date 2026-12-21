from datetime import date
from typing import Optional

# Explicit town alias -> BDM territory mapping derived strictly from historical visit logs
TOWN_TO_TERRITORY = {
    "chennai": "Chennai",
    "madras": "Chennai",
    "madurai": "Madurai",
    "mdu": "Madurai",
    "karur": "Karur",
    "tirupur": "Tirupur",
    "tiruppur": "Tirupur",
    "vellore": "Vellore",
    "thanjavur": "Thanjavur",
    "tanjore": "Thanjavur",
    "dindigul": "Dindigul",
    "coimbatore": "Coimbatore",
    "cbe": "Coimbatore",
    "trichy": "Trichy",
    "tiruchirappalli": "Trichy",
    "tirunelveli": "Tirunelveli",
    "nellai": "Tirunelveli",
    "erode": "Erode",
    "salem": "Salem",
}


def resolve_territory(town_normalized: Optional[str]) -> Optional[str]:
    if not town_normalized:
        return None
    return TOWN_TO_TERRITORY.get(town_normalized.strip().lower())


def _months_diff(start: date, end: date) -> int:
    return (end.year - start.year) * 12 + (end.month - start.month)


def derive_outlet_status(
    onboarded_date: Optional[date],
    billing_by_month: dict[str, int],
    all_dataset_months: list[str],
    calculation_date: date,
) -> tuple[str, str]:
    """
    Prototype derived_status rules (application-defined assumptions, NOT official company definitions).

    Priority order:
      1. HOLD         - Newly onboarded outlet (< 2 calendar months before calculation_date).
      2. ACTIVE       - Billing in both latest available months with units > 0 in both.
      3. INACTIVE     - No billing in latest four consecutive months.
      4. DORMANT      - 6-month history available, no billing in latest 3 months, billing in month 4 back.
      5. UNCLASSIFIED - Insufficient information.
    """
    # 1. HOLD
    if onboarded_date is not None:
        months_since = _months_diff(onboarded_date, calculation_date)
        day_adj = -1 if calculation_date.day < onboarded_date.day else 0
        if months_since + day_adj < 2:
            return (
                "HOLD",
                f"Onboarded on {onboarded_date.isoformat()}, less than two calendar months before calculation date {calculation_date.isoformat()}.",
            )

    sorted_months = sorted(all_dataset_months)
    if len(sorted_months) >= 2:
        latest_m = sorted_months[-1]
        prev_m = sorted_months[-2]
        latest_units = billing_by_month.get(latest_m)
        prev_units = billing_by_month.get(prev_m)

        # 2. ACTIVE
        if latest_units is not None and prev_units is not None and latest_units > 0 and prev_units > 0:
            return (
                "ACTIVE",
                f"Billing present in both latest months ({prev_m}: {prev_units} units, {latest_m}: {latest_units} units). Note: billing does not prove physical stock receipt.",
            )

    # 3. INACTIVE
    if len(sorted_months) >= 4:
        latest_four = sorted_months[-4:]
        if all(m not in billing_by_month for m in latest_four):
            return (
                "INACTIVE",
                f"No billing records in the latest four consecutive months ({', '.join(latest_four)}).",
            )

    # 4. DORMANT
    if len(sorted_months) >= 6:
        latest_three = sorted_months[-3:]
        fourth_back = sorted_months[-4]
        if all(m not in billing_by_month for m in latest_three) and fourth_back in billing_by_month:
            return (
                "DORMANT",
                f"Six-month history available; no billing in latest three months ({', '.join(latest_three)}), billing exists in {fourth_back} ({billing_by_month[fourth_back]} units).",
            )

    # 5. UNCLASSIFIED
    return (
        "UNCLASSIFIED",
        "Insufficient or mixed billing history under prototype status rules (application-defined assumption).",
    )


def map_outlet_type_to_template_key(outlet_type: Optional[str]) -> str:
    if not outlet_type:
        return "General Trade"
    t = outlet_type.strip().lower()
    if "premium" in t:
        return "Premium Reseller"
    if "specialist" in t:
        return "Specialist"
    if "multi" in t:
        return "Multi-Yard"
    return "General Trade"
