from datetime import date, datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class BDM(Base):
    __tablename__ = "bdms"

    bdm_code = Column(String(20), primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    territory = Column(String(80), nullable=False, index=True)
    phone_raw = Column(String(60), nullable=True)
    phone_normalized = Column(String(40), nullable=True)
    joined_raw = Column(String(40), nullable=True)
    joined_date = Column(Date, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    users = relationship("User", back_populates="bdm")
    outlets = relationship("Outlet", back_populates="assigned_bdm")
    historical_visits = relationship("HistoricalVisit", back_populates="bdm")
    visits = relationship("Visit", back_populates="bdm")
    beat_plans = relationship("BeatPlan", back_populates="bdm")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(80), unique=True, nullable=False, index=True)
    email = Column(String(160), unique=True, nullable=False, index=True)
    full_name = Column(String(120), nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, index=True)  # bdm | manager | admin
    bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="SET NULL"), nullable=True, index=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    bdm = relationship("BDM", back_populates="users")


class Outlet(Base):
    __tablename__ = "outlets"

    outlet_code = Column(String(20), primary_key=True, index=True)
    outlet_name_raw = Column(String(200), nullable=True)
    outlet_name = Column(String(200), nullable=True, index=True)
    outlet_type = Column(String(60), nullable=False, index=True)
    town_raw = Column(String(80), nullable=True)
    town_normalized = Column(String(80), nullable=True, index=True)
    assigned_territory = Column(String(80), nullable=True, index=True)
    assigned_bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="SET NULL"), nullable=True, index=True)
    owner_name = Column(String(140), nullable=True)
    phone_raw = Column(String(60), nullable=True)
    phone_normalized = Column(String(40), nullable=True)
    phone_updated_by = Column(String(80), nullable=True)
    phone_updated_at = Column(DateTime(timezone=True), nullable=True)
    onboarded_raw = Column(String(40), nullable=True)
    onboarded_date = Column(Date, nullable=True)
    credit_days_raw = Column(String(40), nullable=True)
    credit_terms_normalized = Column(String(40), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    # Original source status preserved untouched
    original_status = Column(String(40), nullable=True, index=True)
    status_normalized = Column(String(40), nullable=True)
    # Prototype derived status (separate from original_status)
    derived_status = Column(String(30), nullable=False, default="UNCLASSIFIED", index=True)
    derived_status_reason = Column(Text, nullable=True)
    status_rule_version = Column(String(40), nullable=False, default="prototype-v1")
    status_calculation_date = Column(Date, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    assigned_bdm = relationship("BDM", back_populates="outlets")
    billing_records = relationship("BillingMonthly", back_populates="outlet", cascade="all, delete-orphan")
    historical_visits = relationship("HistoricalVisit", back_populates="outlet")
    status_snapshots = relationship("OutletStatusSnapshot", back_populates="outlet", cascade="all, delete-orphan")
    visits = relationship("Visit", back_populates="outlet")
    follow_ups = relationship("FollowUp", back_populates="outlet")


class BillingMonthly(Base):
    __tablename__ = "billing_monthly"
    __table_args__ = (
        UniqueConstraint("outlet_code", "month_raw", name="uq_billing_outlet_month"),
        Index("ix_billing_month_date", "month_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False, index=True)
    month_raw = Column(String(20), nullable=False)
    month_date = Column(Date, nullable=True)
    units = Column(Integer, nullable=False)
    value = Column(Numeric(14, 2), nullable=False)

    outlet = relationship("Outlet", back_populates="billing_records")


class HistoricalVisit(Base):
    __tablename__ = "historical_visits"
    __table_args__ = (
        Index("ix_hist_visits_outlet_date", "outlet_code", "visit_date"),
        Index("ix_hist_visits_bdm_date", "bdm_code", "visit_date"),
    )

    visit_id = Column(String(20), primary_key=True, index=True)
    bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="SET NULL"), nullable=True, index=True)
    bdm_name = Column(String(120), nullable=True)
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="SET NULL"), nullable=True, index=True)
    outlet_name_raw = Column(String(200), nullable=True)
    visit_date_raw = Column(String(30), nullable=True)
    visit_date = Column(Date, nullable=True, index=True)
    check_in_raw = Column(String(20), nullable=True)
    duration_mins_raw = Column(String(20), nullable=True)
    duration_mins = Column(Integer, nullable=True)  # NULL preserved — never coerced to 0
    purpose_raw = Column(String(100), nullable=True)
    purpose_normalized = Column(String(100), nullable=True, index=True)
    remarks = Column(Text, nullable=True)
    source_file = Column(String(120), nullable=False, default="visit_log_historical_cleaned.csv")

    bdm = relationship("BDM", back_populates="historical_visits")
    outlet = relationship("Outlet", back_populates="historical_visits")


class OutletStatusSnapshot(Base):
    __tablename__ = "outlet_status_snapshots"
    __table_args__ = (
        UniqueConstraint("outlet_code", "calculation_date", "rule_version", name="uq_status_snapshot"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False, index=True)
    calculation_date = Column(Date, nullable=False, index=True)
    rule_version = Column(String(40), nullable=False)
    original_status = Column(String(40), nullable=True)
    derived_status = Column(String(30), nullable=False, index=True)
    reason = Column(Text, nullable=True)
    billing_months_considered = Column(JSON, nullable=True)
    latest_month_units = Column(Integer, nullable=True)
    prev_month_units = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    outlet = relationship("Outlet", back_populates="status_snapshots")


class DailyCallCheck(Base):
    __tablename__ = "daily_call_checks"
    __table_args__ = (
        Index("ix_call_checks_bdm_date", "bdm_code", "call_date"),
        Index("ix_call_checks_outlet_date", "outlet_code", "call_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False)
    bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=False)
    call_date = Column(Date, nullable=False, default=date.today)
    outcome = Column(String(40), nullable=False)  # available | not_available | not_reachable | call_later | number_incorrect
    notes = Column(Text, nullable=True)
    phone_used = Column(String(40), nullable=True)
    updated_phone = Column(String(40), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class BeatPlan(Base):
    __tablename__ = "beat_plans"
    __table_args__ = (
        UniqueConstraint("bdm_code", "plan_date", name="uq_beat_plan_bdm_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=False, index=True)
    plan_date = Column(Date, nullable=False, index=True)
    status = Column(String(20), nullable=False, default="draft")  # draft | confirmed
    start_lat = Column(Float, nullable=True)
    start_lng = Column(Float, nullable=True)
    start_label = Column(String(120), nullable=True, default="SIMULATED START LOCATION")
    is_simulated_start = Column(Boolean, default=True, nullable=False)
    route_method = Column(String(20), nullable=False, default="haversine")  # haversine | osrm
    total_distance_km = Column(Float, nullable=True)
    route_geometry_json = Column(JSON, nullable=True)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    bdm = relationship("BDM", back_populates="beat_plans")
    plan_outlets = relationship(
        "BeatPlanOutlet",
        back_populates="beat_plan",
        cascade="all, delete-orphan",
        order_by="BeatPlanOutlet.sequence_order",
    )


class BeatPlanOutlet(Base):
    __tablename__ = "beat_plan_outlets"
    __table_args__ = (
        UniqueConstraint("beat_plan_id", "outlet_code", name="uq_beat_plan_outlet"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    beat_plan_id = Column(Integer, ForeignKey("beat_plans.id", ondelete="CASCADE"), nullable=False, index=True)
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False, index=True)
    sequence_order = Column(Integer, nullable=False, default=1)
    priority_score_at_plan = Column(Float, nullable=True)
    override_flag = Column(Boolean, default=False, nullable=False)
    override_reason = Column(Text, nullable=True)
    leg_distance_km = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    beat_plan = relationship("BeatPlan", back_populates="plan_outlets")
    outlet = relationship("Outlet")


class Visit(Base):
    __tablename__ = "visits"
    __table_args__ = (
        Index("ix_visits_bdm_date", "bdm_code", "visit_date"),
        Index("ix_visits_outlet_date", "outlet_code", "visit_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    visit_code = Column(String(30), unique=True, nullable=False, index=True)
    bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="RESTRICT"), nullable=False, index=True)
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="RESTRICT"), nullable=False, index=True)
    beat_plan_id = Column(Integer, ForeignKey("beat_plans.id", ondelete="SET NULL"), nullable=True)
    visit_date = Column(Date, nullable=False, default=date.today, index=True)
    purpose = Column(String(80), nullable=False, default="Planned visit")
    status = Column(String(20), nullable=False, default="draft", index=True)  # draft | submitted
    check_in_time = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    check_out_time = Column(DateTime(timezone=True), nullable=True)
    duration_minutes = Column(Float, nullable=True)  # ALWAYS computed on backend
    check_in_lat = Column(Float, nullable=True)
    check_in_lng = Column(Float, nullable=True)
    gps_accuracy_m = Column(Float, nullable=True)
    location_status = Column(String(20), nullable=False, default="unavailable")  # captured | denied | unavailable
    location_note = Column(Text, nullable=True)
    verification_mode = Column(String(20), nullable=False, default="demo")  # demo | sms_future
    verification_status = Column(String(30), nullable=False, default="pending")  # pending | demo_verified | verified
    otp_verified_at = Column(DateTime(timezone=True), nullable=True)
    agreed_next_action = Column(Text, nullable=True)
    next_action_due_date = Column(Date, nullable=True)
    client_sync_id = Column(String(80), unique=True, nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    bdm = relationship("BDM", back_populates="visits")
    outlet = relationship("Outlet", back_populates="visits")
    checklist_responses = relationship(
        "VisitChecklistResponse",
        back_populates="visit",
        cascade="all, delete-orphan",
        order_by="VisitChecklistResponse.question_order",
    )
    attachments = relationship("VisitAttachment", back_populates="visit", cascade="all, delete-orphan")
    follow_ups = relationship("FollowUp", back_populates="visit")


class ChecklistTemplate(Base):
    __tablename__ = "checklist_templates"

    id = Column(Integer, primary_key=True, autoincrement=True)
    outlet_type = Column(String(60), unique=True, nullable=False, index=True)
    name = Column(String(120), nullable=False)
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    updated_by = Column(String(80), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    questions = relationship(
        "ChecklistQuestion",
        back_populates="template",
        cascade="all, delete-orphan",
        order_by="ChecklistQuestion.question_order",
    )


class ChecklistQuestion(Base):
    __tablename__ = "checklist_questions"
    __table_args__ = (
        UniqueConstraint("template_id", "question_order", name="uq_template_q_order"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    template_id = Column(Integer, ForeignKey("checklist_templates.id", ondelete="CASCADE"), nullable=False, index=True)
    question_order = Column(Integer, nullable=False)  # 1..5
    question_code = Column(String(40), nullable=False)
    question_text = Column(Text, nullable=False)
    question_type = Column(String(30), nullable=False)  # photo | single_select | multi_select | text
    options_json = Column(JSON, nullable=True)
    is_required = Column(Boolean, default=True, nullable=False)
    is_common = Column(Boolean, default=False, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    template = relationship("ChecklistTemplate", back_populates="questions")


class VisitChecklistResponse(Base):
    __tablename__ = "visit_checklist_responses"
    __table_args__ = (
        UniqueConstraint("visit_id", "question_order", name="uq_visit_q_order"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    visit_id = Column(Integer, ForeignKey("visits.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id = Column(Integer, ForeignKey("checklist_questions.id", ondelete="SET NULL"), nullable=True)
    question_order = Column(Integer, nullable=False)
    question_text_snapshot = Column(Text, nullable=False)
    response_text = Column(Text, nullable=True)
    response_options_json = Column(JSON, nullable=True)
    answered_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    visit = relationship("Visit", back_populates="checklist_responses")


class VisitAttachment(Base):
    __tablename__ = "visit_attachments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    visit_id = Column(Integer, ForeignKey("visits.id", ondelete="CASCADE"), nullable=False, index=True)
    attachment_type = Column(String(40), nullable=False, default="stock_evidence")
    stored_filename = Column(String(255), nullable=False)
    original_filename = Column(String(255), nullable=False)
    mime_type = Column(String(80), nullable=False)
    file_size_bytes = Column(Integer, nullable=False)
    verification_label = Column(String(80), nullable=False, default="Demo evidence uploaded")
    uploaded_by = Column(String(80), nullable=True)
    uploaded_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    visit = relationship("Visit", back_populates="attachments")


class FollowUp(Base):
    __tablename__ = "follow_ups"
    __table_args__ = (
        Index("ix_follow_ups_bdm_status", "bdm_code", "status"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False, index=True)
    visit_id = Column(Integer, ForeignKey("visits.id", ondelete="SET NULL"), nullable=True, index=True)
    bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=False, index=True)
    agreed_action = Column(Text, nullable=False)
    due_date = Column(Date, nullable=True, index=True)
    status = Column(String(30), nullable=False, default="Pending", index=True)  # Pending | In Progress | Completed | Overdue
    completion_note = Column(Text, nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    outlet = relationship("Outlet", back_populates="follow_ups")
    visit = relationship("Visit", back_populates="follow_ups")


class DataQualityFlag(Base):
    __tablename__ = "data_quality_flags"
    __table_args__ = (
        Index("ix_dq_category_status", "category", "review_status"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    flag_code = Column(String(80), unique=True, nullable=False, index=True)
    category = Column(String(80), nullable=False, index=True)
    severity = Column(String(20), nullable=False, default="medium")  # high | medium | low
    entity_type = Column(String(40), nullable=False)  # outlet | historical_visit | visit
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="SET NULL"), nullable=True, index=True)
    historical_visit_id = Column(String(20), ForeignKey("historical_visits.visit_id", ondelete="SET NULL"), nullable=True, index=True)
    visit_id = Column(Integer, ForeignKey("visits.id", ondelete="SET NULL"), nullable=True, index=True)
    description = Column(Text, nullable=False)
    source_snapshot_json = Column(JSON, nullable=True)
    review_status = Column(String(30), nullable=False, default="open", index=True)  # open | assigned | reviewed | resolved
    assigned_bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="SET NULL"), nullable=True)
    review_note = Column(Text, nullable=True)
    resolution = Column(Text, nullable=True)
    reviewed_by = Column(String(80), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    outlet = relationship("Outlet")
    historical_visit = relationship("HistoricalVisit")


class AppNotification(Base):
    """In-app notifications & manager/admin review alerts sent to BDMs."""
    __tablename__ = "app_notifications"
    __table_args__ = (
        Index("ix_notifications_bdm_read", "recipient_bdm_code", "is_read"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    notif_code = Column(String(60), unique=True, nullable=True, index=True)
    recipient_bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=True, index=True)
    sender_username = Column(String(80), nullable=False, default="manager")
    category = Column(String(40), nullable=False, default="visit_review")  # visit_review | data_quality | follow_up_reminder | general
    severity = Column(String(20), nullable=False, default="medium")  # high | medium | low
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="SET NULL"), nullable=True)
    visit_code = Column(String(30), nullable=True)
    is_demo_sample = Column(Boolean, default=False, nullable=False)
    sent_to_bdm = Column(Boolean, default=False, nullable=False, index=True)
    sent_at = Column(DateTime(timezone=True), nullable=True)
    is_read = Column(Boolean, default=False, nullable=False)
    read_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class OrderRequest(Base):
    """Demo order requests logged by BDMs (separate from real billing_monthly records)."""
    __tablename__ = "order_requests"

    id = Column(Integer, primary_key=True, autoincrement=True)
    order_code = Column(String(30), unique=True, nullable=False, index=True)
    bdm_code = Column(String(20), ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=False, index=True)
    outlet_code = Column(String(20), ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False, index=True)
    product_model = Column(String(120), nullable=False)
    quantity = Column(Integer, nullable=False)
    estimated_value = Column(Numeric(14, 2), nullable=True)
    notes = Column(Text, nullable=True)
    status = Column(String(30), nullable=False, default="Demo Request Logged")
    is_demo_request = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

