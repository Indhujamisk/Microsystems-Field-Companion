"""
Idempotent database seeding pipeline from data/cleaned/*.csv.

Run:
    python -m app.seed
"""
from datetime import date
from pathlib import Path
from typing import Optional
import pandas as pd
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.models import (
    AppNotification,
    BDM,
    BillingMonthly,
    ChecklistQuestion,
    ChecklistTemplate,
    HistoricalVisit,
    Outlet,
    OutletStatusSnapshot,
    User,
)
from app.security import hash_password
from app.services.data_quality import generate_data_quality_flags
from app.services.status_engine import derive_outlet_status, resolve_territory


def _clean_str(val) -> Optional[str]:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    s = str(val).strip()
    if s == "" or s.lower() == "nan":
        return None
    return s


def _parse_date(val) -> Optional[date]:
    s = _clean_str(val)
    if not s:
        return None
    try:
        dt = pd.to_datetime(s, errors="coerce")
        if pd.isna(dt):
            return None
        return dt.date()
    except Exception:
        return None


def _parse_float(val) -> Optional[float]:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    s = str(val).strip()
    if not s or s.lower() == "nan":
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _parse_int(val) -> Optional[int]:
    f = _parse_float(val)
    if f is None:
        return None
    return int(round(f))


DEFAULT_TEMPLATES = [
    {
        "outlet_type": "General Trade",
        "name": "General Trade Visit Checklist",
        "description": "Tailored 5-question conversation checklist for multi-brand General Trade retail counters.",
        "questions": [
            {
                "order": 1,
                "code": "Q1_STOCK_EVIDENCE",
                "text": "Upload a photo showing available iPhone models, new variants, regular stock, in-demand stock, order sheet, or billing document.",
                "type": "photo",
                "options": None,
                "required": True,
                "common": True,
            },
            {
                "order": 2,
                "code": "Q2_DEMAND_AVAIL",
                "text": "At this General Trade counter, what is the current customer demand and iPhone stock availability?",
                "type": "single_select",
                "options": [
                    "High demand",
                    "Moderate demand",
                    "Low demand",
                    "Frequently out of stock",
                    "Adequate stock",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 3,
                "code": "Q3_SALES_DRIVERS",
                "text": "What factor is most affecting counter sales at this General Trade store?",
                "type": "multi_select",
                "options": [
                    "Customer demand",
                    "Pricing",
                    "Stock availability",
                    "Competition",
                    "Product awareness",
                    "Payment issues",
                    "Other",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 4,
                "code": "Q4_SUPPORT_REQ",
                "text": "What immediate support or commercial follow-up does this General Trade owner require?",
                "type": "multi_select",
                "options": [
                    "Stock replenishment",
                    "Payment discussion",
                    "Credit support discussion",
                    "Sales support",
                    "Display or promotional support",
                    "Next order discussion",
                    "No immediate support required",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 5,
                "code": "Q5_NEXT_ACTION",
                "text": "Agreed next action (one short sentence with clear owner/timing).",
                "type": "text",
                "options": None,
                "required": True,
                "common": True,
            },
        ],
    },
    {
        "outlet_type": "Premium Reseller",
        "name": "Premium Reseller Visit Checklist",
        "description": "Tailored 5-question conversation checklist for Premium Reseller showrooms focusing on demo display, Pro/new variants, and sell-out.",
        "questions": [
            {
                "order": 1,
                "code": "Q1_STOCK_EVIDENCE",
                "text": "Upload a photo showing available iPhone models, new variants, regular stock, in-demand stock, order sheet, or billing document.",
                "type": "photo",
                "options": None,
                "required": True,
                "common": True,
            },
            {
                "order": 2,
                "code": "Q2_DEMAND_AVAIL",
                "text": "How are premium iPhone variants and demo units performing in demand and shelf availability today?",
                "type": "single_select",
                "options": [
                    "High demand",
                    "Moderate demand",
                    "Low demand",
                    "Frequently out of stock",
                    "Adequate stock",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 3,
                "code": "Q3_SALES_DRIVERS",
                "text": "Which commercial or showroom factors are influencing sell-out at this Premium Reseller?",
                "type": "multi_select",
                "options": [
                    "Customer demand",
                    "Pricing",
                    "Stock availability",
                    "Competition",
                    "Product awareness",
                    "Payment issues",
                    "Other",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 4,
                "code": "Q4_SUPPORT_REQ",
                "text": "What distribution or brand-merchandising support is required for the next cycle?",
                "type": "multi_select",
                "options": [
                    "Stock replenishment",
                    "Payment discussion",
                    "Credit support discussion",
                    "Sales support",
                    "Display or promotional support",
                    "Next order discussion",
                    "No immediate support required",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 5,
                "code": "Q5_NEXT_ACTION",
                "text": "Agreed next action (one short sentence with clear owner/timing).",
                "type": "text",
                "options": None,
                "required": True,
                "common": True,
            },
        ],
    },
    {
        "outlet_type": "Specialist",
        "name": "Mobile Specialist Visit Checklist",
        "description": "Tailored 5-question conversation checklist for Mobile Specialist stores handling high-volume smartphone buyers.",
        "questions": [
            {
                "order": 1,
                "code": "Q1_STOCK_EVIDENCE",
                "text": "Upload a photo showing available iPhone models, new variants, regular stock, in-demand stock, order sheet, or billing document.",
                "type": "photo",
                "options": None,
                "required": True,
                "common": True,
            },
            {
                "order": 2,
                "code": "Q2_DEMAND_AVAIL",
                "text": "What is the specialist counter's current demand and fast-moving SKU availability?",
                "type": "single_select",
                "options": [
                    "High demand",
                    "Moderate demand",
                    "Low demand",
                    "Frequently out of stock",
                    "Adequate stock",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 3,
                "code": "Q3_SALES_DRIVERS",
                "text": "Which market or conversion issues are affecting iPhone sales at this Specialist outlet?",
                "type": "multi_select",
                "options": [
                    "Customer demand",
                    "Pricing",
                    "Stock availability",
                    "Competition",
                    "Product awareness",
                    "Payment issues",
                    "Other",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 4,
                "code": "Q4_SUPPORT_REQ",
                "text": "Which sales, replenishment, or credit support action is needed for this Specialist partner?",
                "type": "multi_select",
                "options": [
                    "Stock replenishment",
                    "Payment discussion",
                    "Credit support discussion",
                    "Sales support",
                    "Display or promotional support",
                    "Next order discussion",
                    "No immediate support required",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 5,
                "code": "Q5_NEXT_ACTION",
                "text": "Agreed next action (one short sentence with clear owner/timing).",
                "type": "text",
                "options": None,
                "required": True,
                "common": True,
            },
        ],
    },
    {
        "outlet_type": "Multi-Yard",
        "name": "Multi-Yard Partner Checklist",
        "description": "Tailored 5-question conversation checklist for Multi-Yard regional distribution partners.",
        "questions": [
            {
                "order": 1,
                "code": "Q1_STOCK_EVIDENCE",
                "text": "Upload a photo showing available iPhone models, new variants, regular stock, in-demand stock, order sheet, or billing document.",
                "type": "photo",
                "options": None,
                "required": True,
                "common": True,
            },
            {
                "order": 2,
                "code": "Q2_DEMAND_AVAIL",
                "text": "Across this Multi-Yard partner's locations, what is the current demand and stock availability?",
                "type": "single_select",
                "options": [
                    "High demand",
                    "Moderate demand",
                    "Low demand",
                    "Frequently out of stock",
                    "Adequate stock",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 3,
                "code": "Q3_SALES_DRIVERS",
                "text": "Which factors are impacting multi-store sell-through for this partner?",
                "type": "multi_select",
                "options": [
                    "Customer demand",
                    "Pricing",
                    "Stock availability",
                    "Competition",
                    "Product awareness",
                    "Payment issues",
                    "Other",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 4,
                "code": "Q4_SUPPORT_REQ",
                "text": "What multi-branch allocation or commercial support action is required?",
                "type": "multi_select",
                "options": [
                    "Stock replenishment",
                    "Payment discussion",
                    "Credit support discussion",
                    "Sales support",
                    "Display or promotional support",
                    "Next order discussion",
                    "No immediate support required",
                ],
                "required": True,
                "common": False,
            },
            {
                "order": 5,
                "code": "Q5_NEXT_ACTION",
                "text": "Agreed next action (one short sentence with clear owner/timing).",
                "type": "text",
                "options": None,
                "required": True,
                "common": True,
            },
        ],
    },
]


def seed_checklist_templates(db: Session) -> int:
    created = 0
    for tpl_data in DEFAULT_TEMPLATES:
        tpl = db.query(ChecklistTemplate).filter(ChecklistTemplate.outlet_type == tpl_data["outlet_type"]).first()
        if not tpl:
            tpl = ChecklistTemplate(
                outlet_type=tpl_data["outlet_type"],
                name=tpl_data["name"],
                description=tpl_data["description"],
                is_active=True,
                updated_by="system_seed",
            )
            db.add(tpl)
            db.flush()
            created += 1
            for q in tpl_data["questions"]:
                db.add(
                    ChecklistQuestion(
                        template_id=tpl.id,
                        question_order=q["order"],
                        question_code=q["code"],
                        question_text=q["text"],
                        question_type=q["type"],
                        options_json=q["options"],
                        is_required=q["required"],
                        is_common=q["common"],
                    )
                )
    db.commit()
    return created


def seed_users(db: Session, bdms: list[BDM]) -> int:
    settings = get_settings()
    demo_pw_hash = hash_password(settings.DEMO_USER_PASSWORD)
    created = 0

    def ensure_user(username: str, email: str, full_name: str, role: str, bdm_code: Optional[str] = None):
        nonlocal created
        if db.query(User).filter(User.username == username).first():
            return
        db.add(
            User(
                username=username,
                email=email,
                full_name=full_name,
                password_hash=demo_pw_hash,
                role=role,
                bdm_code=bdm_code,
                is_active=True,
            )
        )
        created += 1

    ensure_user("admin", "admin@microsystems-demo.local", "System Administrator (Demo)", "admin", None)
    ensure_user("manager", "manager@microsystems-demo.local", "Regional Sales Manager (Demo)", "manager", None)

    for b in bdms:
        uname = f"bdm.{b.territory.lower().replace(' ', '')}"
        email = f"{uname}@microsystems-demo.local"
        ensure_user(uname, email, b.name, "bdm", b.bdm_code)

    db.commit()
    return created


def run_seed(db: Session, data_dir: Optional[Path] = None) -> dict:
    settings = get_settings()
    cleaned_dir = data_dir or Path(settings.DATA_CLEANED_DIR)

    bdms_df = pd.read_csv(cleaned_dir / "bdms_cleaned.csv", dtype=str, keep_default_na=False)
    outlets_df = pd.read_csv(cleaned_dir / "outlets_cleaned.csv", dtype=str, keep_default_na=False)
    billing_df = pd.read_csv(cleaned_dir / "billing_monthly_cleaned.csv", dtype=str, keep_default_na=False)
    visits_df = pd.read_csv(cleaned_dir / "visit_log_historical_cleaned.csv", dtype=str, keep_default_na=False)

    # 1. Seed BDMs
    territory_to_bdm: dict[str, str] = {}
    bdm_count = 0
    for _, row in bdms_df.iterrows():
        code = _clean_str(row.get("BDM Code"))
        if not code:
            continue
        territory = _clean_str(row.get("Territory")) or "Unknown"
        territory_to_bdm[territory] = code
        if not db.get(BDM, code):
            db.add(
                BDM(
                    bdm_code=code,
                    name=_clean_str(row.get("Name")) or code,
                    territory=territory,
                    phone_raw=_clean_str(row.get("Phone")),
                    phone_normalized=_clean_str(row.get("Phone_normalized")),
                    joined_raw=_clean_str(row.get("Joined")),
                    joined_date=_parse_date(row.get("Joined_normalized") or row.get("Joined")),
                )
            )
            bdm_count += 1
    db.commit()

    # 2. Precompute billing map & dataset months for derived status
    all_months = sorted({m for m in (_clean_str(x) for x in billing_df["Month"]) if m})
    billing_by_outlet: dict[str, dict[str, int]] = {}
    for _, row in billing_df.iterrows():
        oc = _clean_str(row.get("Outlet Code"))
        m = _clean_str(row.get("Month"))
        u = _parse_int(row.get("Units_numeric") or row.get("Units"))
        if oc and m and u is not None:
            billing_by_outlet.setdefault(oc, {})[m] = u

    # 3. Determine fallback BDM per outlet from historical visits if town alias ever unknown
    hist_bdm_counts: dict[str, dict[str, int]] = {}
    for _, row in visits_df.iterrows():
        oc = _clean_str(row.get("Outlet Code"))
        bc = _clean_str(row.get("BDM Code"))
        if oc and bc:
            hist_bdm_counts.setdefault(oc, {})[bc] = hist_bdm_counts.get(oc, {}).get(bc, 0) + 1

    # 4. Seed Outlets (preserving original status and missing values!)
    calc_date = date.today()
    outlet_count = 0
    existing_outlets = {r[0] for r in db.query(Outlet.outlet_code).all()}
    new_outlets = []
    for _, row in outlets_df.iterrows():
        oc = _clean_str(row.get("Outlet Code"))
        if not oc or oc in existing_outlets:
            continue
        town_norm = _clean_str(row.get("Town_normalized")) or _clean_str(row.get("Town"))
        territory = resolve_territory(town_norm)
        assigned_bdm = territory_to_bdm.get(territory) if territory else None
        if not assigned_bdm and oc in hist_bdm_counts:
            assigned_bdm = max(hist_bdm_counts[oc].items(), key=lambda kv: kv[1])[0]

        onboarded_dt = _parse_date(row.get("Onboarded_normalized") or row.get("Onboarded"))
        raw_calc_dt = _parse_date(row.get("status_calculation_date")) or calc_date
        derived_status, derived_reason = derive_outlet_status(
            onboarded_date=onboarded_dt,
            billing_by_month=billing_by_outlet.get(oc, {}),
            all_dataset_months=all_months,
            calculation_date=raw_calc_dt,
        )

        new_outlets.append(
            Outlet(
                outlet_code=oc,
                outlet_name_raw=_clean_str(row.get("Outlet Name")),
                outlet_name=_clean_str(row.get("Outlet Name")),  # Keep NULL if missing in source!
                outlet_type=_clean_str(row.get("Type")) or "General Trade",
                town_raw=_clean_str(row.get("Town")),
                town_normalized=town_norm,
                assigned_territory=territory,
                assigned_bdm_code=assigned_bdm,
                owner_name=_clean_str(row.get("Owner Name")),
                phone_raw=_clean_str(row.get("Phone")),
                phone_normalized=_clean_str(row.get("Phone_normalized")),
                onboarded_raw=_clean_str(row.get("Onboarded")),
                onboarded_date=onboarded_dt,
                credit_days_raw=_clean_str(row.get("Credit Days")),
                credit_terms_normalized=_clean_str(row.get("Credit Terms_normalized")),
                latitude=_parse_float(row.get("Latitude")),
                longitude=_parse_float(row.get("Longitude")),
                original_status=_clean_str(row.get("Status")),
                status_normalized=_clean_str(row.get("Status_normalized")),
                derived_status=derived_status,
                derived_status_reason=derived_reason,
                status_rule_version=_clean_str(row.get("status_rule_version")) or settings.STATUS_RULE_VERSION,
                status_calculation_date=raw_calc_dt,
            )
        )
        outlet_count += 1

    if new_outlets:
        db.add_all(new_outlets)
        db.commit()

    # 5. Seed Billing Monthly
    existing_billing = {(r[0], r[1]) for r in db.query(BillingMonthly.outlet_code, BillingMonthly.month_raw).all()}
    new_billing = []
    for _, row in billing_df.iterrows():
        oc = _clean_str(row.get("Outlet Code"))
        m = _clean_str(row.get("Month"))
        if not oc or not m or (oc, m) in existing_billing:
            continue
        existing_billing.add((oc, m))
        units = _parse_int(row.get("Units_numeric") or row.get("Units")) or 0
        val = _parse_float(row.get("Value_numeric") or row.get("Value")) or 0.0
        new_billing.append(
            BillingMonthly(
                outlet_code=oc,
                month_raw=m,
                month_date=_parse_date(row.get("Month_normalized") or f"{m}-01"),
                units=units,
                value=val,
            )
        )
    if new_billing:
        for i in range(0, len(new_billing), 500):
            db.add_all(new_billing[i : i + 500])
            db.flush()
        db.commit()

    # 6. Seed Historical Visits (SEPARATE from app visits, never overwrite!)
    existing_hv = {r[0] for r in db.query(HistoricalVisit.visit_id).all()}
    new_hv = []
    for _, row in visits_df.iterrows():
        vid = _clean_str(row.get("Visit ID"))
        if not vid or vid in existing_hv:
            continue
        existing_hv.add(vid)
        dur_int = _parse_int(row.get("Duration (mins)_normalized") or row.get("Duration (mins)"))
        new_hv.append(
            HistoricalVisit(
                visit_id=vid,
                bdm_code=_clean_str(row.get("BDM Code")),
                bdm_name=_clean_str(row.get("BDM Name")),
                outlet_code=_clean_str(row.get("Outlet Code")),
                outlet_name_raw=_clean_str(row.get("Outlet Name")),
                visit_date_raw=_clean_str(row.get("Visit Date")),
                visit_date=_parse_date(row.get("Visit Date_normalized") or row.get("Visit Date")),
                check_in_raw=_clean_str(row.get("Check In")),
                duration_mins_raw=_clean_str(row.get("Duration (mins)")),
                duration_mins=dur_int,  # NULL preserved!
                purpose_raw=_clean_str(row.get("Purpose")),
                purpose_normalized=_clean_str(row.get("Purpose_normalized")),
                remarks=_clean_str(row.get("Remarks")),
                source_file="visit_log_historical_cleaned.csv",
            )
        )
    if new_hv:
        for i in range(0, len(new_hv), 500):
            db.add_all(new_hv[i : i + 500])
            db.flush()
        db.commit()

    # 7. Seed Outlet Status Snapshots
    all_outlets = db.query(Outlet).all()
    existing_snaps = {
        (r[0], r[1], r[2])
        for r in db.query(
            OutletStatusSnapshot.outlet_code,
            OutletStatusSnapshot.calculation_date,
            OutletStatusSnapshot.rule_version,
        ).all()
    }
    sorted_months = sorted(all_months)
    latest_m = sorted_months[-1] if sorted_months else None
    prev_m = sorted_months[-2] if len(sorted_months) >= 2 else None
    new_snaps = []
    for o in all_outlets:
        cd = o.status_calculation_date or calc_date
        rv = o.status_rule_version or settings.STATUS_RULE_VERSION
        if (o.outlet_code, cd, rv) in existing_snaps:
            continue
        bmap = billing_by_outlet.get(o.outlet_code, {})
        new_snaps.append(
            OutletStatusSnapshot(
                outlet_code=o.outlet_code,
                calculation_date=cd,
                rule_version=rv,
                original_status=o.original_status,
                derived_status=o.derived_status,
                reason=o.derived_status_reason,
                billing_months_considered=sorted_months,
                latest_month_units=bmap.get(latest_m) if latest_m else None,
                prev_month_units=bmap.get(prev_m) if prev_m else None,
            )
        )
    if new_snaps:
        for i in range(0, len(new_snaps), 500):
            db.add_all(new_snaps[i : i + 500])
            db.flush()
        db.commit()

    # 8. Seed Checklist Templates & Demo Users
    tpl_count = seed_checklist_templates(db)
    all_bdms = db.query(BDM).order_by(BDM.bdm_code).all()
    user_count = seed_users(db, all_bdms)

    # 9. Generate Data Quality Flags (non-destructive)
    dq_result = generate_data_quality_flags(db)

    # 10. Seed sample demo review notifications for Manager/Admin -> BDM workflow
    demo_notifs = [
        {
            "notif_code": "NTF-DEMO-MT1",
            "recipient_bdm_code": "BDM002",
            "category": "data_quality",
            "severity": "high",
            "title": "Onboarding-purpose conflict on OA0812 (Meenakshi Traders)",
            "message": "[DEMO REVIEW] Historical visit V02417 (2026-06-21) is tagged 'New onboarding', though OA0812 was onboarded on 2020-08-21 and billed all 6 months. Please verify visit purpose during next call and confirm original outlet status.",
            "outlet_code": "OA0812",
            "visit_code": "V02417",
            "sent_to_bdm": False,
        },
        {
            "notif_code": "NTF-DEMO-PH1",
            "recipient_bdm_code": "BDM005",
            "category": "visit_review",
            "severity": "medium",
            "title": "Missing owner phone number — Universal Electronics (OA0011)",
            "message": "[DEMO REVIEW] Source phone is '0' for OA0011. Please collect and update the verified owner mobile number during your next visit.",
            "outlet_code": "OA0011",
            "visit_code": None,
            "sent_to_bdm": False,
        },
        {
            "notif_code": "NTF-DEMO-RM1",
            "recipient_bdm_code": "BDM006",
            "category": "visit_review",
            "severity": "medium",
            "title": "Missing duration on historical visit V00002",
            "message": "[DEMO REVIEW] Historical visit V00002 (OA0662) has no duration recorded and remarks note 'owner not available'. Please confirm availability before planning the next visit.",
            "outlet_code": "OA0662",
            "visit_code": "V00002",
            "sent_to_bdm": False,
        },
        {
            "notif_code": "NTF-DEMO-FU1",
            "recipient_bdm_code": "BDM002",
            "category": "follow_up_reminder",
            "severity": "low",
            "title": "Pre-call check reminder for Madurai beat",
            "message": "[DEMO REMINDER] Confirm owner availability via call before starting your route. Completed visits automatically move out of your remaining Visit List.",
            "outlet_code": None,
            "visit_code": None,
            "sent_to_bdm": True,
        },
    ]
    notif_added = 0
    for dn in demo_notifs:
        if not db.query(AppNotification).filter(AppNotification.notif_code == dn["notif_code"]).first():
            db.add(AppNotification(**dn, sender_username="manager", is_demo_sample=True))
            notif_added += 1
    if notif_added:
        db.commit()

    return {
        "bdms_added": bdm_count,
        "outlets_added": outlet_count,
        "billing_added": len(new_billing),
        "historical_visits_added": len(new_hv),
        "status_snapshots_added": len(new_snaps),
        "templates_added": tpl_count,
        "users_added": user_count,
        "demo_notifications_added": notif_added,
        "data_quality_flags": dq_result,
    }


def main():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        summary = run_seed(db)
        print("Seed completed successfully:", summary)
    finally:
        db.close()


if __name__ == "__main__":
    main()
