from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
from typing import Iterable

import pandas as pd


BASE_DIR = Path(__file__).resolve().parents[1]
RAW_DIR = BASE_DIR / "data" / "raw"
REPORT_DIR = BASE_DIR / "data" / "reports"


def read_text_csv(path: Path) -> pd.DataFrame:
    return pd.read_csv(path, dtype="string", keep_default_na=False)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_dates(series: pd.Series, formats: Iterable[str]) -> pd.Series:
    parsed = pd.Series([pd.NaT] * len(series), index=series.index, dtype="datetime64[ns]")
    remaining = pd.Series(True, index=series.index)
    for fmt in formats:
        candidate = pd.to_datetime(series.where(remaining), format=fmt, errors="coerce")
        mask = remaining & candidate.notna()
        parsed.loc[mask] = candidate.loc[mask]
        remaining.loc[mask] = False
    candidate = pd.to_datetime(series.where(remaining), format="mixed", errors="coerce")
    mask = remaining & candidate.notna()
    parsed.loc[mask] = candidate.loc[mask]
    return parsed


def identify_invalid_numeric(series: pd.Series) -> pd.Series:
    stripped = series.astype("string").str.strip()
    numeric = pd.to_numeric(stripped, errors="coerce")
    return stripped.ne("") & numeric.isna()


def inspection_tables(raw_dir: Path = RAW_DIR) -> tuple[dict[str, pd.DataFrame], dict[str, pd.DataFrame]]:
    files = {
        "bdms": raw_dir / "bdms.csv",
        "outlets": raw_dir / "outlets.csv",
        "billing_monthly": raw_dir / "billing-monthly.csv",
        "visit_log": raw_dir / "visit-log.csv",
    }
    frames = {name: read_text_csv(path) for name, path in files.items()}
    summaries: dict[str, pd.DataFrame] = {}
    details: dict[str, pd.DataFrame] = {}

    date_columns = {
        "bdms": ("Joined", ["%d-%m-%Y"]),
        "outlets": ("Onboarded", ["%d-%m-%Y", "%d-%b-%y", "%d-%b-%Y"]),
        "visit_log": ("Visit Date", ["%d-%m-%Y"]),
        "billing_monthly": ("Month", ["%Y-%m"]),
    }
    numeric_columns = {
        "bdms": (),
        "outlets": ("Latitude", "Longitude"),
        "billing_monthly": ("Units", "Value"),
        "visit_log": ("Duration (mins)",),
    }

    for name, frame in frames.items():
        missing = frame.replace("", pd.NA).isna().sum()
        duplicate_records = int(frame.duplicated(keep=False).sum())
        id_candidates = [column for column in frame.columns if column.lower() in {"bdm code", "outlet code", "visit id"}]
        duplicate_ids: dict[str, int] = {}
        for column in id_candidates:
            duplicate_ids[column] = int(frame[column].replace("", pd.NA).duplicated(keep=False).sum())

        invalid_dates: dict[str, int] = {}
        if name in date_columns:
            column, formats = date_columns[name]
            if column in frame:
                values = frame[column].astype("string").str.strip()
                parsed = parse_dates(values, formats)
                invalid_dates[column] = int(values.ne("").fillna(False).sum() - parsed.notna().sum())

        invalid_numeric: dict[str, int] = {}
        for column in numeric_columns[name]:
            if column in frame:
                invalid_numeric[column] = int(identify_invalid_numeric(frame[column]).sum())

        summaries[name] = pd.DataFrame(
            {
                "dataset": [name],
                "rows": [len(frame)],
                "columns": [len(frame.columns)],
                "column_names": [" | ".join(frame.columns)],
                "dtypes": [" | ".join(f"{c}:{str(frame[c].dtype)}" for c in frame.columns)],
                "duplicate_records": [duplicate_records],
                "duplicate_ids": [" | ".join(f"{c}:{n}" for c, n in duplicate_ids.items()) or "none"],
                "invalid_dates": [" | ".join(f"{c}:{n}" for c, n in invalid_dates.items()) or "none"],
                "invalid_numeric": [" | ".join(f"{c}:{n}" for c, n in invalid_numeric.items()) or "none"],
            }
        )
        detail_rows = []
        for column in frame.columns:
            values = frame[column].replace("", pd.NA)
            categorical = column not in numeric_columns[name]
            unique_values = " | ".join(sorted(str(v) for v in values.dropna().unique()))
            if len(unique_values) > 300:
                unique_values = unique_values[:297] + "..."
            detail_rows.append(
                {
                    "dataset": name,
                    "column": column,
                    "dtype": str(frame[column].dtype),
                    "missing": int(values.isna().sum()),
                    "unique_categorical_values": unique_values if categorical else "",
                }
            )
        details[name] = pd.DataFrame(detail_rows)

    unmatched_rows = []
    bdms = frames["bdms"]
    outlets = frames["outlets"]
    billing = frames["billing_monthly"]
    visits = frames["visit_log"]

    for source_name, source, source_column, target_name, target, target_column in (
        ("billing_monthly", billing, "Outlet Code", "outlets", outlets, "Outlet Code"),
        ("visit_log", visits, "Outlet Code", "outlets", outlets, "Outlet Code"),
        ("visit_log", visits, "BDM Code", "bdms", bdms, "BDM Code"),
    ):
        source_ids = set(source[source_column].where(source[source_column].ne("")).dropna())
        target_ids = set(target[target_column].where(target[target_column].ne("")).dropna())
        for identifier in sorted(source_ids - target_ids):
            unmatched_rows.append({
                "dataset": source_name,
                "identifier_type": source_column,
                "identifier": identifier,
                "target_dataset": target_name,
                "status": "unmatched",
            })
    details["unmatched"] = pd.DataFrame(unmatched_rows)
    return summaries, details


def write_inspection_report(summaries: dict[str, pd.DataFrame], details: dict[str, pd.DataFrame]) -> None:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    lines = ["# Data Quality Report", "", "## Source integrity", ""]
    for name, path in (
        ("bdms", RAW_DIR / "bdms.csv"),
        ("outlets", RAW_DIR / "outlets.csv"),
        ("billing_monthly", RAW_DIR / "billing-monthly.csv"),
        ("visit_log", RAW_DIR / "visit-log.csv"),
    ):
        lines.append(f"- `{path.name}`: SHA-256 `{sha256(path)}`")

    lines += ["", "## Dataset inspection", ""]
    for name, summary in summaries.items():
        row = summary.iloc[0]
        lines += [
            f"### {name}",
            "",
            f"- Rows: {row['rows']}",
            f"- Columns: {row['columns']}",
            f"- Column names: {row['column_names']}",
            f"- Data types: {row['dtypes']}",
            f"- Duplicate records: {row['duplicate_records']}",
            f"- Duplicate IDs: {row['duplicate_ids']}",
            f"- Invalid dates: {row['invalid_dates']}",
            f"- Invalid numeric values: {row['invalid_numeric']}",
            "",
            "| Column | Data type | Missing | Unique categorical values |",
            "|---|---|---:|---|",
        ]
        for _, detail in details[name].iterrows():
            values = str(detail["unique_categorical_values"]).replace("|", "\\|").replace("\n", " ")
            lines.append(
                f"| {detail['column']} | {detail['dtype']} | {detail['missing']} | {values} |"
            )
        lines.append("")

    lines += ["## Unmatched identifiers", ""]
    unmatched = details["unmatched"]
    if unmatched.empty:
        lines.append("None.")
    else:
        lines += [
            "| Dataset | Identifier type | Identifier | Target dataset |",
            "|---|---|---|---|",
        ]
        for _, row in unmatched.iterrows():
            lines.append(f"| {row['dataset']} | {row['identifier_type']} | {row['identifier']} | {row['target_dataset']} |")
    (REPORT_DIR / "data_quality_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Inspect the raw Microsystems FDE CSV files.")
    parser.parse_args()
    summaries, details = inspection_tables()
    write_inspection_report(summaries, details)
    for name, summary in summaries.items():
        row = summary.iloc[0]
        print(f"{name}: {row['rows']} rows, {row['columns']} columns")
    unmatched = details["unmatched"]
    print(f"Unmatched identifiers: {len(unmatched)}")
    print(f"Report: {REPORT_DIR / 'data_quality_report.md'}")


if __name__ == "__main__":
    main()
