# Data Quality Report

## Source integrity

- `bdms.csv`: SHA-256 `cf8c3a65c66efa655c99080fab8344625ea278f96c4a3d9f5ebb4dfa9eb20d18`
- `outlets.csv`: SHA-256 `62afd51b3750cef0325602734ac8821617973b6d35bc260f9972e191f6e24b4f`
- `billing-monthly.csv`: SHA-256 `982156716c8f816d48f05332c5dcbdc9fd85c81bc311df280d9cf5e58e0f19ba`
- `visit-log.csv`: SHA-256 `d047e6d15e38255e5b67b1aafbd15ffad82381246c2008b6e8184e47c9339fb4`

## Dataset inspection

### bdms

- Rows: 12
- Columns: 5
- Column names: BDM Code | Name | Territory | Phone | Joined
- Data types: BDM Code:string | Name:string | Territory:string | Phone:string | Joined:string
- Duplicate records: 0
- Duplicate IDs: BDM Code:0
- Invalid dates: Joined:0
- Invalid numeric values: none

| Column | Data type | Missing | Unique categorical values |
|---|---|---:|---|
| BDM Code | string | 0 | BDM001 \| BDM002 \| BDM003 \| BDM004 \| BDM005 \| BDM006 \| BDM007 \| BDM008 \| BDM009 \| BDM010 \| BDM011 \| BDM012 |
| Name | string | 0 | Ashok Kumar \| Dhanush P \| Gowtham S \| Ilango M \| Jegan R \| Mohan Raj \| Prakash M \| Praveen K \| Sathya N \| Sundar R \| Vetri S \| Yuvaraj S |
| Territory | string | 0 | Chennai \| Coimbatore \| Dindigul \| Erode \| Karur \| Madurai \| Salem \| Thanjavur \| Tirunelveli \| Tirupur \| Trichy \| Vellore |
| Phone | string | 1 | +91 60508 47944 \| +91 62606 11554 \| 0 \| 62215-26210 \| 6302394524 \| 6432997261 \| 8572067946 \| 8753745738 \| 9.16783E+11 \| 9.17204E+11 \| 9312227368 |
| Joined | string | 0 | 04-01-2022 \| 06-09-2023 \| 08-03-2024 \| 13-03-2021 \| 16-04-2024 \| 19-09-2023 \| 21-04-2025 \| 22-02-2023 \| 23-01-2021 \| 25-03-2025 \| 29-10-2023 \| 31-03-2023 |

### outlets

- Rows: 820
- Columns: 11
- Column names: Outlet Code | Outlet Name | Type | Town | Owner Name | Phone | Onboarded | Credit Days | Latitude | Longitude | Status
- Data types: Outlet Code:string | Outlet Name:string | Type:string | Town:string | Owner Name:string | Phone:string | Onboarded:string | Credit Days:string | Latitude:string | Longitude:string | Status:string
- Duplicate records: 0
- Duplicate IDs: Outlet Code:0
- Invalid dates: Onboarded:0
- Invalid numeric values: Latitude:0 | Longitude:0

| Column | Data type | Missing | Unique categorical values |
|---|---|---:|---|
| Outlet Code | string | 0 | OA0001 \| OA0002 \| OA0003 \| OA0004 \| OA0005 \| OA0006 \| OA0007 \| OA0008 \| OA0009 \| OA0010 \| OA0011 \| OA0012 \| OA0013 \| OA0014 \| OA0015 \| OA0016 \| OA0017 \| OA0018 \| OA0019 \| OA0020 \| OA0021 \| OA0022 \| OA0023 \| OA0024 \| OA0025 \| OA0026 \| OA0027 \| OA0028 \| OA0029 \| OA0030 \| OA0031 \| OA0032 \| OA0033 \| ... |
| Outlet Name | string | 9 | Amman Agencies \| Amman Agencies  \| Amman Cellpoint \| Amman Communications \| Amman Digital \| Amman Electronics \| Amman Enterprises \| Amman Gadgets \| Amman Mobile \| Amman Mobiles \| Amman Telecom \| Amman Traders \| Anandha Agencies \| Anandha Cellpoint \| Anandha Communications \| Anandha Digital \| Anan... |
| Type | string | 0 | General Trade \| Mobile Specialist \| Multi-Yard \| Premium Reseller |
| Town | string | 0 | CBE \| CHENNAI \| COIMBATORE \| Cbe \| Chennai \| Coimbatore \| DINDIGUL \| Dindigul \| ERODE \| Erode \| KARUR \| Karur \| MADURAI \| Madras \| Madurai \| Mdu \| Nellai \| SALEM \| Salem \| THANJAVUR \| TIRUNELVELI \| TIRUPUR \| TRICHY \| Tanjore \| Thanjavur \| Tiruchirappalli \| Tirunelveli \| Tiruppur \| Tirupur \| Trich... |
| Owner Name | string | 0 | Anand Babu \| Anand Krishnan \| Anand Kumar \| Anand M \| Anand Murugan \| Anand Nathan \| Anand R \| Anand Raj \| Anand S \| Anand V \| Arun Babu \| Arun Krishnan \| Arun Kumar \| Arun M \| Arun Murugan \| Arun Nathan \| Arun R \| Arun Raj \| Arun S \| Arun V \| Bala Babu \| Bala Krishnan \| Bala Kumar \| Bala M \| Bal... |
| Phone | string | 57 | +91 60084 21610 \| +91 60173 33779 \| +91 60422 96990 \| +91 60925 85006 \| +91 61363 17488 \| +91 61374 35341 \| +91 61548 38944 \| +91 62545 23998 \| +91 63773 25855 \| +91 63779 91158 \| +91 63966 56620 \| +91 64331 24807 \| +91 65047 43780 \| +91 65251 05935 \| +91 65787 03321 \| +91 66231 85647 \| +91 67348... |
| Onboarded | string | 0 | 01-01-2023 \| 01-01-2025 \| 01-02-2020 \| 01-02-2024 \| 01-03-2024 \| 01-04-2021 \| 01-04-2023 \| 01-05-2021 \| 01-05-2022 \| 01-06-2025 \| 01-08-2019 \| 01-08-2023 \| 01-09-2020 \| 01-09-2022 \| 01-09-2024 \| 01-10-2022 \| 01-10-2023 \| 01-11-2020 \| 01-11-2021 \| 01-11-2023 \| 01-12-2024 \| 01-Apr-21 \| 01-Aug-19 \| ... |
| Credit Days | string | 108 | 0 \| 15 \| 30 \| 30 days \| 45 \| COD |
| Latitude | string | 108 |  |
| Longitude | string | 108 |  |
| Status | string | 77 | ACTIVE \| Active \| Dormant \| Hold \| Inactive \| active \| dormant |

### billing_monthly

- Rows: 2142
- Columns: 4
- Column names: Outlet Code | Month | Units | Value
- Data types: Outlet Code:string | Month:string | Units:string | Value:string
- Duplicate records: 0
- Duplicate IDs: Outlet Code:2062
- Invalid dates: Month:0
- Invalid numeric values: Units:0 | Value:0

| Column | Data type | Missing | Unique categorical values |
|---|---|---:|---|
| Outlet Code | string | 0 | OA0001 \| OA0006 \| OA0007 \| OA0008 \| OA0010 \| OA0011 \| OA0014 \| OA0015 \| OA0016 \| OA0019 \| OA0020 \| OA0023 \| OA0024 \| OA0025 \| OA0027 \| OA0028 \| OA0030 \| OA0031 \| OA0032 \| OA0033 \| OA0034 \| OA0036 \| OA0037 \| OA0038 \| OA0040 \| OA0041 \| OA0042 \| OA0043 \| OA0046 \| OA0049 \| OA0051 \| OA0053 \| OA0054 \| ... |
| Month | string | 0 | 2026-02 \| 2026-03 \| 2026-04 \| 2026-05 \| 2026-06 \| 2026-07 |
| Units | string | 0 |  |
| Value | string | 0 |  |

### visit_log

- Rows: 5904
- Columns: 10
- Column names: Visit ID | BDM Code | BDM Name | Outlet Code | Outlet Name | Visit Date | Check In | Duration (mins) | Purpose | Remarks
- Data types: Visit ID:string | BDM Code:string | BDM Name:string | Outlet Code:string | Outlet Name:string | Visit Date:string | Check In:string | Duration (mins):string | Purpose:string | Remarks:string
- Duplicate records: 0
- Duplicate IDs: Visit ID:0 | BDM Code:5904 | Outlet Code:5896
- Invalid dates: Visit Date:0
- Invalid numeric values: Duration (mins):0

| Column | Data type | Missing | Unique categorical values |
|---|---|---:|---|
| Visit ID | string | 0 | V00001 \| V00002 \| V00003 \| V00004 \| V00005 \| V00006 \| V00007 \| V00008 \| V00009 \| V00010 \| V00011 \| V00012 \| V00013 \| V00014 \| V00015 \| V00016 \| V00017 \| V00018 \| V00019 \| V00020 \| V00021 \| V00022 \| V00023 \| V00024 \| V00025 \| V00026 \| V00027 \| V00028 \| V00029 \| V00030 \| V00031 \| V00032 \| V00033 \| ... |
| BDM Code | string | 0 | BDM001 \| BDM002 \| BDM003 \| BDM004 \| BDM005 \| BDM006 \| BDM007 \| BDM008 \| BDM009 \| BDM010 \| BDM011 \| BDM012 |
| BDM Name | string | 0 | Ashok Kumar \| Dhanush P \| Gowtham S \| Ilango M \| Jegan R \| Mohan Raj \| Prakash M \| Praveen K \| Sathya N \| Sundar R \| Vetri S \| Yuvaraj S |
| Outlet Code | string | 0 | OA0001 \| OA0002 \| OA0003 \| OA0004 \| OA0005 \| OA0006 \| OA0007 \| OA0008 \| OA0009 \| OA0010 \| OA0011 \| OA0012 \| OA0013 \| OA0014 \| OA0015 \| OA0016 \| OA0017 \| OA0018 \| OA0019 \| OA0020 \| OA0021 \| OA0022 \| OA0023 \| OA0024 \| OA0025 \| OA0026 \| OA0027 \| OA0028 \| OA0029 \| OA0030 \| OA0031 \| OA0032 \| OA0033 \| ... |
| Outlet Name | string | 231 | Amman Agencies \| Amman Agencies  \| Amman Cellpoint \| Amman Communications \| Amman Digital \| Amman Electronics \| Amman Enterprises \| Amman Gadgets \| Amman Mobile \| Amman Mobiles \| Amman Telecom \| Amman Traders \| Anandha Agencies \| Anandha Cellpoint \| Anandha Communications \| Anandha Digital \| Anan... |
| Visit Date | string | 0 | 01-05-2026 \| 01-06-2026 \| 01-07-2026 \| 02-05-2026 \| 02-06-2026 \| 02-07-2026 \| 03-05-2026 \| 03-06-2026 \| 03-07-2026 \| 04-05-2026 \| 04-06-2026 \| 04-07-2026 \| 05-05-2026 \| 05-06-2026 \| 05-07-2026 \| 06-05-2026 \| 06-06-2026 \| 06-07-2026 \| 07-05-2026 \| 07-06-2026 \| 07-07-2026 \| 08-05-2026 \| 08-06-2026 ... |
| Check In | string | 14 | 01:10 \| 01:12 \| 01:15 \| 01:24 \| 01:26 \| 01:34 \| 01:43 \| 01:46 \| 01:50 \| 01:57 \| 02:14 \| 02:21 \| 02:24 \| 02:25 \| 02:34 \| 02:41 \| 02:42 \| 02:53 \| 03:02 \| 03:08 \| 03:12 \| 03:13 \| 03:19 \| 03:30 \| 03:47 \| 03:55 \| 10:00 \| 10:01 \| 10:02 \| 10:03 \| 10:04 \| 10:05 \| 10:06 \| 10:07 \| 10:08 \| 10:09 \| 10:10 \| 1... |
| Duration (mins) | string | 811 |  |
| Purpose | string | 534 | Collection \| Complaint \| Follow up \| New onboarding \| Order \| Routine visit \| Stock check \| followup \| routine |
| Remarks | string | 2262 | asked for better margin \| collection pending \| discussed scheme \| display not as per norms \| owner not available \| shop closed \| stock displayed \| will order next week |

## Unmatched identifiers

None.

## Cleaning transformations and assumptions

- Original columns and values are retained in cleaned outputs; additional normalized/calculated columns are separate.
- String edges and repeated whitespace are trimmed for normalized fields. Raw source columns are not overwritten.
- Identifier, phone, and categorical text is retained as text; normalized comparison values use case folding or title casing where specified.
- Town names are whitespace/case formatted for comparison/display (`CBE` is rendered as `Cbe`; no unsupported town alias mapping is applied).
- Mixed source dates are parsed without estimated values and invalid or missing dates remain blank in normalized date columns.
- Credit terms are normalized: COD/0 to `No credit (COD)` and `30`/`30 days` to `30`; other values are retained as normalized text/numeric form where possible.
- Missing visit duration and remarks/purpose/name fields are preserved as missing; no historical visit duration is estimated.
- Missing coordinates and historical billing records are preserved as missing, not converted to zero.
- Status precedence is HOLD, ACTIVE, INACTIVE, DORMANT, UNCLASSIFIED. HOLD means onboarded less than two calendar months before the calculation date.
- ACTIVE uses the latest two available dataset-wide billing months and positive units in both records.
- INACTIVE uses no billing records in the latest four available consecutive dataset-wide calendar months.
- DORMANT uses at least six available dataset-wide months, no records in the latest three, and a record in the fourth month back.
- A billing record is distinct from actual stock receipt; no stock_received field is inferred.
- Status rule version and calculation date are stored in outlet output columns.
- Billing analysis changes compare a billing record with the previous available billing record; absent months remain absent and do not become zero.
