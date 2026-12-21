"""
End-to-end API workflow tests covering all 15 project test requirements.

Uses an isolated temporary SQLite database during pytest so tests run reliably
in offline/sandbox environments without mutating any production Neon PostgreSQL database.
All SQLAlchemy models, constraints, and business logic match PostgreSQL exactly.
"""
import io
import os
import tempfile
from pathlib import Path

import pytest
from PIL import Image
from fastapi.testclient import TestClient

# Configure isolated test DB & temp uploads BEFORE importing app
_TMP_DIR = Path(tempfile.mkdtemp(prefix="ms_test_"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP_DIR / 'test_microsystems.db').as_posix()}"
os.environ["UPLOAD_DIR"] = str(_TMP_DIR / "uploads")
os.environ["DEMO_OTP_CODE"] = "246810"
os.environ["DEMO_USER_PASSWORD"] = "Demo@2026"

from app.config import get_settings  # noqa: E402
get_settings.cache_clear()

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import HistoricalVisit, Outlet  # noqa: E402
from app.seed import run_seed  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        summary = run_seed(db)
        assert summary["bdms_added"] == 12
        assert summary["outlets_added"] == 820
        assert summary["historical_visits_added"] == 5904
    finally:
        db.close()

    with TestClient(app) as c:
        yield c


def _auth_header(client: TestClient, username: str, password: str = "Demo@2026") -> dict:
    resp = client.post("/api/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _make_jpeg_bytes() -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (64, 64), color=(30, 64, 175))
    img.save(buf, format="JPEG")
    buf.seek(0)
    return buf.getvalue()


def test_01_bdm_login_and_territory_scoping(client):
    # Invalid password rejected
    bad = client.post("/api/auth/login", json={"username": "bdm.madurai", "password": "wrong"})
    assert bad.status_code == 401

    headers = _auth_header(client, "bdm.madurai")
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["role"] == "bdm"
    assert me.json()["bdm_code"] == "BDM002"

    # Cannot access management overview as BDM
    denied = client.get("/api/management/overview", headers=headers)
    assert denied.status_code == 403


def test_02_outlet_recommendations_and_priority_formula(client):
    headers = _auth_header(client, "bdm.madurai")
    my_day = client.get("/api/bdm/my-day", headers=headers)
    assert my_day.status_code == 200
    data = my_day.json()
    assert data["metrics"]["total_outlets"] > 0
    assert data["metrics"]["recommended_outlets"] > 0

    outlets = client.get("/api/outlets", headers=headers)
    assert outlets.status_code == 200
    items = outlets.json()["items"]
    assert len(items) == data["metrics"]["total_outlets"]
    # Verify priority breakdown fields exist and scores stay in 0..100
    first = items[0]
    assert 0 <= first["priority_score"] <= 100
    assert first["priority_reason"]
    assert first["priority_detail"]["components"]


def test_03_call_outcome_and_phone_update(client):
    headers = _auth_header(client, "bdm.madurai")
    # OA0812 is Meenakshi Traders - Branch in Madurai
    res = client.post(
        "/api/outlets/OA0812/call",
        headers=headers,
        json={
            "outcome": "available",
            "notes": "Owner confirmed available at 3 PM",
            "updated_phone": "9840123456",
        },
    )
    assert res.status_code == 200, res.text
    assert res.json()["outcome"] == "available"
    assert res.json()["updated_phone"] == "+91 98401 23456"

    # Invalid phone format rejected
    bad_phone = client.post(
        "/api/outlets/OA0812/call",
        headers=headers,
        json={"outcome": "number_incorrect", "updated_phone": "12345"},
    )
    assert bad_phone.status_code == 422


def test_04_05_06_plan_selection_reorder_and_route(client):
    headers = _auth_header(client, "bdm.madurai")
    outlets = client.get("/api/outlets", headers=headers).json()["items"]
    pick = [o["outlet_code"] for o in outlets if o["latitude"] is not None][:3]
    assert len(pick) == 3

    # Save plan in custom order
    save = client.post(
        "/api/plans/save",
        headers=headers,
        json={
            "outlets": [
                {"outlet_code": pick[0], "sequence_order": 1},
                {"outlet_code": pick[1], "sequence_order": 2},
                {"outlet_code": pick[2], "sequence_order": 3, "override_flag": True, "override_reason": "Owner requested visit"},
            ]
        },
    )
    assert save.status_code == 200, save.text
    assert save.json()["selected_count"] == 3

    # Manual reorder (reverse first two)
    reordered = client.post(
        "/api/plans/save",
        headers=headers,
        json={
            "outlets": [
                {"outlet_code": pick[1], "sequence_order": 1},
                {"outlet_code": pick[0], "sequence_order": 2},
                {"outlet_code": pick[2], "sequence_order": 3},
            ]
        },
    )
    assert reordered.status_code == 200
    assert reordered.json()["outlets"][0]["outlet_code"] == pick[1]

    # Confirm plan (use_osrm=False for offline deterministic test, verifies Haversine & simulated start)
    confirmed = client.post("/api/plans/confirm", headers=headers, json={"use_osrm": False})
    assert confirmed.status_code == 200, confirmed.text
    pdata = confirmed.json()
    assert pdata["status"] == "confirmed"
    assert pdata["start_point"]["is_simulated"] is True
    assert pdata["start_point"]["label"] == "SIMULATED START LOCATION"
    assert pdata["total_distance_km"] is not None
    assert pdata["route_method"] == "haversine"


def test_07_to_12_full_three_page_visit_workflow(client):
    headers = _auth_header(client, "bdm.madurai")

    # Page 1 briefing
    brief = client.get("/api/outlets/OA0812/briefing", headers=headers)
    assert brief.status_code == 200
    bdata = brief.json()
    assert len(bdata["groups"]["billing_six_months"]) == 6
    assert bdata["checklist_template"]["questions"]
    assert len(bdata["checklist_template"]["questions"]) == 5

    # Check-in (test GPS denied path — never fabricates coordinates!)
    start_denied = client.post(
        "/api/visits/start",
        headers=headers,
        json={
            "outlet_code": "OA0812",
            "purpose": "Follow up",
            "location_status": "denied",
            "check_in_lat": 12.34,  # backend MUST strip when status != captured
            "check_in_lng": 78.90,
        },
    )
    assert start_denied.status_code == 200
    v_denied = start_denied.json()
    assert v_denied["check_in_lat"] is None
    assert v_denied["check_in_lng"] is None
    assert v_denied["location_status"] == "denied"

    # Real captured GPS check-in for main visit submission
    start = client.post(
        "/api/visits/start",
        headers=headers,
        json={
            "outlet_code": "OA0812",
            "purpose": "Stock check",
            "location_status": "captured",
            "check_in_lat": 9.8865,
            "check_in_lng": 78.0942,
            "gps_accuracy_m": 12.5,
        },
    )
    assert start.status_code == 200
    visit_id = start.json()["id"]

    # Reject wrong OTP
    bad_otp = client.post(f"/api/visits/{visit_id}/verify-otp", headers=headers, json={"otp_code": "000000"})
    assert bad_otp.status_code == 400

    # Reject submit before OTP & photo
    early_sub = client.post(
        f"/api/visits/{visit_id}/submit",
        headers=headers,
        json={"responses": [], "agreed_next_action": "Coordinate replenishment tomorrow."},
    )
    assert early_sub.status_code == 400

    # Page 2 Demo OTP
    otp_ok = client.post(f"/api/visits/{visit_id}/verify-otp", headers=headers, json={"otp_code": "246810"})
    assert otp_ok.status_code == 200
    assert otp_ok.json()["verification_mode"] == "demo"
    assert otp_ok.json()["verification_status"] == "demo_verified"

    # Reject invalid file type
    bad_file = client.post(
        f"/api/visits/{visit_id}/evidence",
        headers=headers,
        files={"file": ("notes.txt", b"not an image", "text/plain")},
    )
    assert bad_file.status_code == 400

    # Page 3 Question 1 photo upload
    ev = client.post(
        f"/api/visits/{visit_id}/evidence",
        headers=headers,
        files={"file": ("shelf.jpg", _make_jpeg_bytes(), "image/jpeg")},
    )
    assert ev.status_code == 200, ev.text
    assert ev.json()["verification_label"] == "Demo evidence uploaded"
    att_id = ev.json()["id"]

    # Submit visit with Q2-Q4 & Q5
    sub = client.post(
        f"/api/visits/{visit_id}/submit",
        headers=headers,
        json={
            "responses": [
                {"question_order": 2, "response_text": "High demand", "response_options": ["High demand"]},
                {"question_order": 3, "response_options": ["Stock availability", "Customer demand"]},
                {"question_order": 4, "response_options": ["Stock replenishment", "Next order discussion"]},
            ],
            "agreed_next_action": "BDM will coordinate stock replenishment and follow up on Friday.",
            "next_action_due_date": "2026-12-25",
            "purpose": "Stock check",
        },
    )
    assert sub.status_code == 200, sub.text
    sdata = sub.json()
    assert sdata["status"] == "submitted"
    assert sdata["check_out_time"] is not None
    assert sdata["duration_minutes"] is not None
    assert sdata["duration_minutes"] >= 0
    assert sdata["checklist_completed_count"] == 5
    assert sdata["evidence_uploaded"] is True

    # Follow-up automatically created
    fus = client.get("/api/follow-ups", headers=headers).json()["items"]
    assert any(f["visit_id"] == visit_id for f in fus)

    # Protected attachment download works for owner BDM and fails unauthenticated
    unauth_att = client.get(f"/api/visits/attachments/{att_id}")
    assert unauth_att.status_code == 401
    ok_att = client.get(f"/api/visits/attachments/{att_id}", headers=headers)
    assert ok_att.status_code == 200
    assert ok_att.headers["content-type"] == "image/jpeg"


def test_13_14_15_manager_review_historical_preservation_and_missing_data(client):
    mgr_headers = _auth_header(client, "manager")

    # Overview reflects real database totals
    ov = client.get("/api/management/overview", headers=mgr_headers).json()
    assert ov["kpis"]["total_outlets"] == 820
    assert ov["kpis"]["total_bdms"] == 12
    assert ov["kpis"]["submitted_visits"] >= 1
    assert ov["kpis"]["historical_visits"] == 5904

    # BDM performance preserves missing historical durations (never coerced to 0)
    perf = client.get("/api/management/bdm-performance", headers=mgr_headers).json()["items"]
    assert len(perf) == 12
    assert sum(p["historical_missing_duration_count"] for p in perf) == 811

    # Visit detail accessible to manager
    visits = client.get("/api/management/visits?source=app", headers=mgr_headers).json()["items"]
    submitted_app = next(v for v in visits if v["submission_status"] == "submitted")
    detail = client.get(f"/api/management/visits/{submitted_app['id']}", headers=mgr_headers)
    assert detail.status_code == 200
    assert len(detail.json()["checklist_responses"]) == 5

    # Data quality flags include Meenakshi Traders OA0812 conflict without overwriting historical_visits
    dq = client.get("/api/management/data-quality", headers=mgr_headers).json()
    # 57 blank + 32 literal "0" phone values flagged in data quality queue
    assert dq["summary"]["by_category"]["missing_owner_phone"] == 89
    assert dq["summary"]["by_category"]["missing_outlet_coordinates"] == 108
    assert dq["summary"]["by_category"]["missing_historical_duration"] == 811
    mt_case = [f for f in dq["highlighted_case"] if f["outlet_code"] == "OA0812"]
    assert len(mt_case) >= 1

    # Manager reviews flag without modifying source historical record
    flag_id = mt_case[0]["id"]
    rev = client.patch(
        f"/api/management/data-quality/{flag_id}/review",
        headers=mgr_headers,
        json={"review_status": "assigned", "assigned_bdm_code": "BDM002", "review_note": "Verify onboarding date"},
    )
    assert rev.status_code == 200
    assert rev.json()["review_status"] == "assigned"

    # Confirm historical visit count & original record untouched
    db = SessionLocal()
    try:
        assert db.query(HistoricalVisit).count() == 5904
        hv = db.get(HistoricalVisit, "V02417")
        assert hv is not None
        assert hv.purpose_raw == "New onboarding"
        # Confirm 9 outlets still have NULL outlet_name (never invented)
        assert db.query(Outlet).filter(Outlet.outlet_name.is_(None)).count() == 9
        # Confirm OA0812 original_status still preserved as NULL
        assert db.get(Outlet, "OA0812").original_status is None
    finally:
        db.close()

    # Admin checklist update works
    admin_headers = _auth_header(client, "admin")
    cls = client.get("/api/admin/checklists", headers=admin_headers).json()["items"]
    assert len(cls) == 4
    # Confirm different outlet types have distinct question wording
    q2_texts = {next(q["question_text"] for q in c["questions"] if q["question_order"] == 2) for c in cls}
    assert len(q2_texts) == 4

    # BDM Copilot grounded answer
    bdm_headers = _auth_header(client, "bdm.madurai")
    cop = client.post("/api/bdm/copilot", headers=bdm_headers, json={"question": "Which outlets should I prioritise?"})
    assert cop.status_code == 200
    assert cop.json()["mode"] == "database_rule_based"
    assert len(cop.json()["evidence"]) > 0


def test_16_notifications_orders_and_remaining_visit_removal(client):
    mgr_headers = _auth_header(client, "manager")
    bdm_headers = _auth_header(client, "bdm.madurai")

    # Manager sees seeded demo review notifications
    mgr_notifs = client.get("/api/notifications", headers=mgr_headers).json()
    assert len(mgr_notifs["items"]) >= 4
    unsent = [n for n in mgr_notifs["items"] if n["recipient_bdm_code"] == "BDM002" and not n["sent_to_bdm"]]
    assert len(unsent) >= 1

    # One-click send to BDM002
    sent = client.post(f"/api/notifications/{unsent[0]['id']}/send", headers=mgr_headers)
    assert sent.status_code == 200
    assert sent.json()["sent_to_bdm"] is True

    # BDM receives it & marks read
    bdm_notifs = client.get("/api/notifications", headers=bdm_headers).json()
    received = next(n for n in bdm_notifs["items"] if n["id"] == unsent[0]["id"])
    assert received["is_read"] is False
    rd = client.patch(f"/api/notifications/{received['id']}/read", headers=bdm_headers)
    assert rd.status_code == 200
    assert rd.json()["is_read"] is True

    # Orders: demo order request separate from real billing history
    ord_res = client.post(
        "/api/orders",
        headers=bdm_headers,
        json={"outlet_code": "OA0812", "product_model": "iPhone 16 (128GB)", "quantity": 5, "notes": "Demo inquiry"},
    )
    assert ord_res.status_code == 200
    assert ord_res.json()["is_demo_request"] is True

    ord_list = client.get("/api/orders", headers=bdm_headers).json()
    assert len(ord_list["demo_requests"]) >= 1
    assert len(ord_list["historical_billing"]) >= 1

    # Plan tracks remaining vs completed visits today (OA0812 was submitted earlier in test_07_to_12)
    outlets = client.get("/api/outlets", headers=bdm_headers).json()["items"]
    other_code = next(o["outlet_code"] for o in outlets if o["outlet_code"] != "OA0812")
    client.post(
        "/api/plans/save",
        headers=bdm_headers,
        json={
            "outlets": [
                {"outlet_code": "OA0812", "sequence_order": 1},
                {"outlet_code": other_code, "sequence_order": 2},
            ]
        },
    )
    plan_today = client.get("/api/plans/today", headers=bdm_headers).json()["plan"]
    assert plan_today["selected_count"] == 2
    assert plan_today["completed_today_count"] == 1
    assert plan_today["remaining_count"] == 1

