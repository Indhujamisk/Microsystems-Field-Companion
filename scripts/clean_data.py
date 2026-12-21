from __future__ import annotations

import hashlib
import re
from datetime import date
from pathlib import Path

import pandas as pd


BASE_DIR = Path(__file__).resolve().parents[1]
RAW_DIR = BASE_DIR / "data" / "raw"
CLEAN_DIR = BASE_DIR / "data" / "cleaned"
REPORT_DIR = BASE_DIR / "data" / "reports"
CALCULATION_DATE = date(2026, 12, 20)
STATUS_RULE_VERSION = "prototype-v1"


def read_raw(name: str) -> pd.DataFrame:
    return pd.read_csv(RAW_DIR / name, dtype="string", keep_default_na=False)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def trim_string(value: object) -> object:
    if pd.isna(value):
        return pd.NA
    text = str(value)
    text = re.sub(r"\s+", " ", text).strip()
    return text if text else pd.NA


def parse_mixed_dates(series: pd.Series, formats: list[str]) -> pd.Series:
    parsed = pd.Series(pd.NaT, index=series.index, dtype="datetime64[ns]")
    values = series
    remaining = series.notna()
    for fmt in formats:
        candidate = pd.to_datetime(values.where(remaining), format=fmt, errors="coerce")
        mask = remaining & candidate.notna()
        parsed.loc[mask] = candidate.loc[mask]
        remaining.loc[mask] = False
    candidate = pd.to_datetime(values.where(remaining), format="mixed", errors="coerce")
    mask = remaining & candidate.notna()
    parsed.loc[mask] = candidate.loc[mask]
    return parsed


def iso_dates(series: pd.Series, formats: list[str]) -> pd.Series:
    parsed = parse_mixed_dates(series.map(lambda v: trim_string(v)), formats)
    return parsed.dt.strftime("%Y-%m-%d")


def normalize_text(series: pd.Series) -> pd.Series:
    return series.map(lambda v: trim_string(v)).str.casefold()


def normalize_town(series: pd.Series) -> pd.Series:
    def town(value: object) -> object:
        value = trim_string(value)
        if pd.isna(value):
            return pd.NA
        text = str(value)
        if text.upper() in {"CBE"}:
            return "Cbe"
        return text.title()

    return series.map(town)


def normalize_phone(series: pd.Series) -> pd.Series:
    return series.map(trim_string)


def normalize_credit(value: object) -> object:
    value = trim_string(value)
    if pd.isna(value):
        return pd.NA
    text = str(value).strip().casefold()
    if text in {"0", "cod", "cod 0"}:
        return "No credit (COD)"
    match = re.fullmatch(r"(\d+)\s*(?:days?)?", text)
    if match:
        days = int(match.group(1))
        return str(days)
    return text


def cleaned_copy(frame: pd.DataFrame) -> pd.DataFrame:
    return frame.replace("", pd.NA).copy()


def clean_bdms() -> pd.DataFrame:
    frame = cleaned_copy(read_raw("bdms.csv"))
    frame["BDM Code_normalized"] = normalize_text(frame["BDM Code"])
    frame["Phone_normalized"] = normalize_phone(frame["Phone"])
    frame["Joined_normalized"] = iso_dates(frame["Joined"], ["%d-%m-%Y"])
    return frame


def clean_outlets() -> pd.DataFrame:
    frame = cleaned_copy(read_raw("outlets.csv"))
    frame["Outlet Code_normalized"] = normalize_text(frame["Outlet Code"])
    frame["Town_normalized"] = normalize_town(frame["Town"])
    frame["Phone_normalized"] = normalize_phone(frame["Phone"])
    frame["Onboarded_normalized"] = iso_dates(frame["Onboarded"], ["%d-%m-%Y", "%d-%b-%y", "%d-%b-%Y"])
    frame["Credit Terms_normalized"] = frame["Credit Days"].map(normalize_credit)
    frame["Status_normalized"] = normalize_text(frame["Status"])
    return frame


def clean_billing() -> pd.DataFrame:
    frame = cleaned_copy(read_raw("billing-monthly.csv"))
    frame["Outlet Code_normalized"] = normalize_text(frame["Outlet Code"])
    frame["Month_normalized"] = iso_dates(frame["Month"], ["%Y-%m"])
    frame["Units_numeric"] = pd.to_numeric(frame["Units"], errors="coerce")
    frame["Value_numeric"] = pd.to_numeric(frame["Value"], errors="coerce")
    return frame


def clean_visits() -> pd.DataFrame:
    frame = cleaned_copy(read_raw("visit-log.csv"))
    for column in ("Visit ID", "BDM Code", "Outlet Code"):
        frame[f"{column}_normalized"] = normalize_text(frame[column])
    frame["Visit Date_normalized"] = iso_dates(frame["Visit Date"], ["%d-%m-%Y"])
    frame["Duration (mins)_normalized"] = pd.to_numeric(frame["Duration (mins)"], errors="coerce")
    frame["Purpose_normalized"] = normalize_text(frame["Purpose"])
    return frame


def available_months(billing: pd.DataFrame) -> list[pd.Period]:
    months = pd.to_datetime(billing["Month"], format="%Y-%m", errors="coerce").dt.to_period("M")
    return sorted(months.dropna().unique().tolist())


def less_than_two_months(onboarded: object) -> bool:
    if pd.isna(onboarded):
        return False
    parsed = pd.to_datetime(onboarded, errors="coerce")
    if pd.isna(parsed):
        return False
    current = pd.Timestamp(CALCULATION_DATE)
    onboarded_ts = pd.Timestamp(parsed)
    if onboarded_ts > current:
        return False
    # Calendar months: onboarded is in the current or immediately prior month.
    current_month = current.to_period("M")
    onboarded_month = onboarded_ts.to_period("M")
    return (current_month.ordinal - onboarded_month.ordinal) < 2


def derive_statuses(outlets: pd.DataFrame, billing: pd.DataFrame) -> pd.DataFrame:
    outlets = outlets.copy()
    months = available_months(billing)
    # Build index directly to avoid ambiguity from pandas itertuples.
    billing_index = {}
    billing_work = billing.assign(_units=pd.to_numeric(billing["Units"], errors="coerce"))
    for outlet, period, units in billing_work[["Outlet Code", "Month", "_units"]].itertuples(index=False, name=None):
        parsed = pd.to_datetime(period, format="%Y-%m", errors="coerce")
        if pd.isna(parsed) or pd.isna(outlet):
            continue
        billing_index[(str(outlet), parsed.to_period("M"))] = units

    statuses = []
    explanations = []
    for _, row in outlets.iterrows():
        outlet = str(row["Outlet Code"])
        if less_than_two_months(row["Onboarded_normalized"]):
            statuses.append("HOLD")
            explanations.append("Onboarded less than two calendar months ago")
            continue

        records = [billing_index.get((outlet, month)) for month in months]
        if len(months) >= 2:
            latest_two = records[-2:]
            if all(pd.notna(v) for v in latest_two) and all(float(v) > 0 for v in latest_two):
                statuses.append("ACTIVE")
                explanations.append("Billing exists in both latest dataset months and units > 0")
                continue

        if len(months) >= 4:
            if all(pd.isna(billing_index.get((outlet, month))) for month in months[-4:]):
                statuses.append("INACTIVE")
                explanations.append("No billing records in the latest four consecutive dataset months")
                continue

        if len(months) >= 6:
            if all(pd.isna(billing_index.get((outlet, month))) for month in months[-3:]) and pd.notna(
                billing_index.get((outlet, months[-4]))
            ):
                statuses.append("DORMANT")
                explanations.append("No billing in latest three dataset months; billing exists in fourth month back")
                continue
        statuses.append("UNCLASSIFIED")
        explanations.append("Insufficient information under prototype rules")

    outlets["derived_status"] = statuses
    outlets["derived_status_reason"] = explanations
    outlets["status_rule_version"] = STATUS_RULE_VERSION
    outlets["status_calculation_date"] = CALCULATION_DATE.isoformat()
    return outlets


def billing_analysis(billing: pd.DataFrame) -> pd.DataFrame:
    months = available_months(billing)
    outlets = pd.unique(billing["Outlet Code"].replace("", pd.NA).dropna()).tolist()
    # Outlets with no billing are added by the caller; this function also accepts an outlet set below.
    records = {}
    for outlet, month, units, value in billing[["Outlet Code", "Month", "Units_numeric", "Value_numeric"]].itertuples(index=False, name=None):
        parsed = pd.to_datetime(month, format="%Y-%m", errors="coerce")
        if pd.isna(parsed):
            continue
        records[(str(outlet), parsed.to_period("M"))] = (units, value)

    rows = []
    for outlet in outlets:
        latest = None
        for month in reversed(months):
            if (str(outlet), month) in records:
                latest = str(month)
                break
        absent_run = 0
        previous_present = None
        for month in months:
            key = (str(outlet), month)
            present = key in records
            units = records[key][0] if present else pd.NA
            value = records[key][1] if present else pd.NA
            units_change = pd.NA
            value_change = pd.NA
            if present and previous_present is not None:
                units_change = units - previous_present[0]
                value_change = value - previous_present[1]
            if present:
                absent_run = 0
                previous_present = (units, value)
            else:
                absent_run += 1
            rows.append({
                "Outlet Code": outlet,
                "Month": str(month),
                "billing_record_present": present,
                "Units": units,
                "Value": value,
                "Units_change_from_previous_billing_record": units_change,
                "Value_change_from_previous_billing_record": value_change,
                "consecutive_absent_months": absent_run,
                "latest_available_billing_month": latest,
            })
    return pd.DataFrame(rows)


def historical_review(visits: pd.DataFrame, outlets: pd.DataFrame) -> pd.DataFrame:
    outlet_names = dict(zip(outlets["Outlet Code"].astype("string"), outlets["Outlet Name"].astype("string")))
    outlet_onboarded = dict(zip(outlets["Outlet Code"].astype("string"), outlets["Onboarded_normalized"].astype("string")))
    valid_outlet_codes = set(outlets["Outlet Code"].dropna())
    repeated = visits["Visit ID"].replace("", pd.NA).duplicated(keep=False)
    rows = []
    for idx, row in visits.iterrows():
        flags = []
        if pd.isna(row["Duration (mins)"]):
            flags.append("missing_duration")
        if pd.isna(row["Purpose"]):
            flags.append("missing_purpose")
        if pd.isna(row["Remarks"]):
            flags.append("missing_remarks")
        if pd.isna(row["Outlet Name"]):
            flags.append("missing_outlet_name")
        if pd.isna(row["Outlet Code"]) or str(row["Outlet Code"]) not in valid_outlet_codes:
            flags.append("unmatched_outlet_code")
        if bool(repeated.loc[idx]):
            flags.append("repeated_visit_id")
        duration = pd.to_numeric(row["Duration (mins)"], errors="coerce")
        if pd.notna(duration) and duration <= 5:
            flags.append("very_short_duration")
        purpose = str(row["Purpose"]).casefold() if pd.notna(row["Purpose"]) else ""
        if "onboarding" in purpose:
            onboarded = outlet_onboarded.get(str(row["Outlet Code"]), pd.NA)
            visited = row["Visit Date_normalized"]
            if pd.isna(onboarded) or pd.isna(visited):
                flags.append("onboarding_conflict_review")
            else:
                delta = (pd.Timestamp(str(visited)) - pd.Timestamp(str(onboarded))).days
                if abs(delta) > 30:
                    flags.append("onboarding_conflict_review")
        if flags:
            rows.append({
                "Visit ID": row["Visit ID"],
                "Visit Date": row["Visit Date"],
                "Outlet Code": row["Outlet Code"],
                "Purpose": row["Purpose"],
                "flags": "; ".join(flags),
                "management_review_required": "yes",
            })
    return pd.DataFrame(rows)


def unmatched_records(bdms: pd.DataFrame, outlets: pd.DataFrame, billing: pd.DataFrame, visits: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for dataset, source, source_col, target_name, target, target_col in (
        ("billing-monthly.csv", billing, "Outlet Code", "outlets.csv", outlets, "Outlet Code"),
        ("visit-log.csv", visits, "Outlet Code", "outlets.csv", outlets, "Outlet Code"),
        ("visit-log.csv", visits, "BDM Code", "bdms.csv", bdms, "BDM Code"),
    ):
        source_ids = set(source[source_col].dropna())
        target_ids = set(target[target_col].dropna())
        for identifier in sorted(source_ids - target_ids):
            rows.append({
                "dataset": dataset,
                "identifier_type": source_col,
                "identifier": identifier,
                "target_dataset": target_name,
            })
    if not rows:
        return pd.DataFrame(columns=["dataset", "identifier_type", "identifier", "target_dataset"])
    return pd.DataFrame(rows)


def write_outputs() -> None:
    CLEAN_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    bdms = clean_bdms()
    outlets = clean_outlets()
    billing = clean_billing()
    visits = clean_visits()

    outlets_status = derive_statuses(outlets, billing)
    status_distribution = (
        outlets_status["derived_status"].value_counts(dropna=False).rename_axis("derived_status").reset_index(name="count")
    )

    # Include outlets with no billing in the analysis as absent for all available months.
    analysis = billing_analysis(billing)
    billed_outlets = set(analysis["Outlet Code"].dropna())
    all_outlets = set(outlets["Outlet Code"].dropna())
    months = available_months(billing)
    if all_outlets - billed_outlets:
        extra = []
        for outlet in sorted(all_outlets - billed_outlets):
            for absent_index, month in enumerate(months, start=1):
                extra.append({
                    "Outlet Code": outlet,
                    "Month": str(month),
                    "billing_record_present": False,
                    "Units": pd.NA,
                    "Value": pd.NA,
                    "Units_change_from_previous_billing_record": pd.NA,
                    "Value_change_from_previous_billing_record": pd.NA,
                    "consecutive_absent_months": absent_index,
                    "latest_available_billing_month": pd.NA,
                })
        analysis = pd.concat([analysis, pd.DataFrame(extra)], ignore_index=True)

    bdms.to_csv(CLEAN_DIR / "bdms_cleaned.csv", index=False)
    outlets_status.to_csv(CLEAN_DIR / "outlets_cleaned.csv", index=False)
    billing.to_csv(CLEAN_DIR / "billing_monthly_cleaned.csv", index=False)
    visits.to_csv(CLEAN_DIR / "visit_log_historical_cleaned.csv", index=False)
    status_distribution.to_csv(REPORT_DIR / "status_distribution.csv", index=False)
    analysis.sort_values(["Outlet Code", "Month"]).to_csv(REPORT_DIR / "billing_analysis.csv", index=False)
    unmatched_records(bdms, outlets_status, billing, visits).to_csv(REPORT_DIR / "unmatched_records.csv", index=False)
    historical_review(visits, outlets_status).to_csv(REPORT_DIR / "historical_visit_review.csv", index=False)

    from inspect_data import write_inspection_report, inspection_tables

    summaries, details = inspection_tables(RAW_DIR)
    write_inspection_report(summaries, details)
    report = REPORT_DIR / "data_quality_report.md"
    with report.open("a", encoding="utf-8") as handle:
        handle.write(
            "\n## Cleaning transformations and assumptions\n\n"
            "- Original columns and values are retained in cleaned outputs; additional normalized/calculated columns are separate.\n"
            "- String edges and repeated whitespace are trimmed for normalized fields. Raw source columns are not overwritten.\n"
            "- Identifier, phone, and categorical text is retained as text; normalized comparison values use case folding or title casing where specified.\n"
            "- Town names are whitespace/case formatted for comparison/display (`CBE` is rendered as `Cbe`; no unsupported town alias mapping is applied).\n"
            "- Mixed source dates are parsed without estimated values and invalid or missing dates remain blank in normalized date columns.\n"
            "- Credit terms are normalized: COD/0 to `No credit (COD)` and `30`/`30 days` to `30`; other values are retained as normalized text/numeric form where possible.\n"
            "- Missing visit duration and remarks/purpose/name fields are preserved as missing; no historical visit duration is estimated.\n"
            "- Missing coordinates and historical billing records are preserved as missing, not converted to zero.\n"
            "- Status precedence is HOLD, ACTIVE, INACTIVE, DORMANT, UNCLASSIFIED. HOLD means onboarded less than two calendar months before the calculation date.\n"
            "- ACTIVE uses the latest two available dataset-wide billing months and positive units in both records.\n"
            "- INACTIVE uses no billing records in the latest four available consecutive dataset-wide calendar months.\n"
            "- DORMANT uses at least six available dataset-wide months, no records in the latest three, and a record in the fourth month back.\n"
            "- A billing record is distinct from actual stock receipt; no stock_received field is inferred.\n"
            "- Status rule version and calculation date are stored in outlet output columns.\n"
            "- Billing analysis changes compare a billing record with the previous available billing record; absent months remain absent and do not become zero.\n"
        )


def main() -> None:
    write_outputs()
    print(f"Cleaned outputs written to {CLEAN_DIR}")
    print(f"Reports written to {REPORT_DIR}")
    print(f"Status rule: {STATUS_RULE_VERSION}; calculation date: {CALCULATION_DATE.isoformat()}")


if __name__ == "__main__":
    main()
