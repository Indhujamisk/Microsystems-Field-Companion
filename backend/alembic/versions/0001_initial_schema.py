"""Initial schema for Microsystems Smart Field Sales and Outlet Intelligence Platform.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-20
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "bdms",
        sa.Column("bdm_code", sa.String(length=20), primary_key=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("territory", sa.String(length=80), nullable=False),
        sa.Column("phone_raw", sa.String(length=60), nullable=True),
        sa.Column("phone_normalized", sa.String(length=40), nullable=True),
        sa.Column("joined_raw", sa.String(length=40), nullable=True),
        sa.Column("joined_date", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_bdms_territory", "bdms", ["territory"])

    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("username", sa.String(length=80), nullable=False, unique=True),
        sa.Column("email", sa.String(length=160), nullable=False, unique=True),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="SET NULL"), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_users_username", "users", ["username"], unique=True)
    op.create_index("ix_users_role", "users", ["role"])

    op.create_table(
        "outlets",
        sa.Column("outlet_code", sa.String(length=20), primary_key=True),
        sa.Column("outlet_name_raw", sa.String(length=200), nullable=True),
        sa.Column("outlet_name", sa.String(length=200), nullable=True),
        sa.Column("outlet_type", sa.String(length=60), nullable=False),
        sa.Column("town_raw", sa.String(length=80), nullable=True),
        sa.Column("town_normalized", sa.String(length=80), nullable=True),
        sa.Column("assigned_territory", sa.String(length=80), nullable=True),
        sa.Column("assigned_bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="SET NULL"), nullable=True),
        sa.Column("owner_name", sa.String(length=140), nullable=True),
        sa.Column("phone_raw", sa.String(length=60), nullable=True),
        sa.Column("phone_normalized", sa.String(length=40), nullable=True),
        sa.Column("phone_updated_by", sa.String(length=80), nullable=True),
        sa.Column("phone_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("onboarded_raw", sa.String(length=40), nullable=True),
        sa.Column("onboarded_date", sa.Date(), nullable=True),
        sa.Column("credit_days_raw", sa.String(length=40), nullable=True),
        sa.Column("credit_terms_normalized", sa.String(length=40), nullable=True),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("original_status", sa.String(length=40), nullable=True),
        sa.Column("status_normalized", sa.String(length=40), nullable=True),
        sa.Column("derived_status", sa.String(length=30), nullable=False, server_default="UNCLASSIFIED"),
        sa.Column("derived_status_reason", sa.Text(), nullable=True),
        sa.Column("status_rule_version", sa.String(length=40), nullable=False, server_default="prototype-v1"),
        sa.Column("status_calculation_date", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_outlets_type", "outlets", ["outlet_type"])
    op.create_index("ix_outlets_bdm", "outlets", ["assigned_bdm_code"])
    op.create_index("ix_outlets_derived_status", "outlets", ["derived_status"])
    op.create_index("ix_outlets_town", "outlets", ["town_normalized"])

    op.create_table(
        "billing_monthly",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False),
        sa.Column("month_raw", sa.String(length=20), nullable=False),
        sa.Column("month_date", sa.Date(), nullable=True),
        sa.Column("units", sa.Integer(), nullable=False),
        sa.Column("value", sa.Numeric(14, 2), nullable=False),
        sa.UniqueConstraint("outlet_code", "month_raw", name="uq_billing_outlet_month"),
    )
    op.create_index("ix_billing_outlet_code", "billing_monthly", ["outlet_code"])
    op.create_index("ix_billing_month_date", "billing_monthly", ["month_date"])

    op.create_table(
        "historical_visits",
        sa.Column("visit_id", sa.String(length=20), primary_key=True),
        sa.Column("bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="SET NULL"), nullable=True),
        sa.Column("bdm_name", sa.String(length=120), nullable=True),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="SET NULL"), nullable=True),
        sa.Column("outlet_name_raw", sa.String(length=200), nullable=True),
        sa.Column("visit_date_raw", sa.String(length=30), nullable=True),
        sa.Column("visit_date", sa.Date(), nullable=True),
        sa.Column("check_in_raw", sa.String(length=20), nullable=True),
        sa.Column("duration_mins_raw", sa.String(length=20), nullable=True),
        sa.Column("duration_mins", sa.Integer(), nullable=True),
        sa.Column("purpose_raw", sa.String(length=100), nullable=True),
        sa.Column("purpose_normalized", sa.String(length=100), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("source_file", sa.String(length=120), nullable=False, server_default="visit_log_historical_cleaned.csv"),
    )
    op.create_index("ix_hist_visits_outlet_date", "historical_visits", ["outlet_code", "visit_date"])
    op.create_index("ix_hist_visits_bdm_date", "historical_visits", ["bdm_code", "visit_date"])

    op.create_table(
        "outlet_status_snapshots",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False),
        sa.Column("calculation_date", sa.Date(), nullable=False),
        sa.Column("rule_version", sa.String(length=40), nullable=False),
        sa.Column("original_status", sa.String(length=40), nullable=True),
        sa.Column("derived_status", sa.String(length=30), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("billing_months_considered", sa.JSON(), nullable=True),
        sa.Column("latest_month_units", sa.Integer(), nullable=True),
        sa.Column("prev_month_units", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("outlet_code", "calculation_date", "rule_version", name="uq_status_snapshot"),
    )

    op.create_table(
        "daily_call_checks",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False),
        sa.Column("bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=False),
        sa.Column("call_date", sa.Date(), nullable=False),
        sa.Column("outcome", sa.String(length=40), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("phone_used", sa.String(length=40), nullable=True),
        sa.Column("updated_phone", sa.String(length=40), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_call_checks_bdm_date", "daily_call_checks", ["bdm_code", "call_date"])

    op.create_table(
        "beat_plans",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=False),
        sa.Column("plan_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
        sa.Column("start_lat", sa.Float(), nullable=True),
        sa.Column("start_lng", sa.Float(), nullable=True),
        sa.Column("start_label", sa.String(length=120), nullable=True),
        sa.Column("is_simulated_start", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("route_method", sa.String(length=20), nullable=False, server_default="haversine"),
        sa.Column("total_distance_km", sa.Float(), nullable=True),
        sa.Column("route_geometry_json", sa.JSON(), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("bdm_code", "plan_date", name="uq_beat_plan_bdm_date"),
    )

    op.create_table(
        "beat_plan_outlets",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("beat_plan_id", sa.Integer(), sa.ForeignKey("beat_plans.id", ondelete="CASCADE"), nullable=False),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False),
        sa.Column("sequence_order", sa.Integer(), nullable=False),
        sa.Column("priority_score_at_plan", sa.Float(), nullable=True),
        sa.Column("override_flag", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("override_reason", sa.Text(), nullable=True),
        sa.Column("leg_distance_km", sa.Float(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("beat_plan_id", "outlet_code", name="uq_beat_plan_outlet"),
    )

    op.create_table(
        "visits",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("visit_code", sa.String(length=30), nullable=False, unique=True),
        sa.Column("bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="RESTRICT"), nullable=False),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="RESTRICT"), nullable=False),
        sa.Column("beat_plan_id", sa.Integer(), sa.ForeignKey("beat_plans.id", ondelete="SET NULL"), nullable=True),
        sa.Column("visit_date", sa.Date(), nullable=False),
        sa.Column("purpose", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
        sa.Column("check_in_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("check_out_time", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_minutes", sa.Float(), nullable=True),
        sa.Column("check_in_lat", sa.Float(), nullable=True),
        sa.Column("check_in_lng", sa.Float(), nullable=True),
        sa.Column("gps_accuracy_m", sa.Float(), nullable=True),
        sa.Column("location_status", sa.String(length=20), nullable=False, server_default="unavailable"),
        sa.Column("location_note", sa.Text(), nullable=True),
        sa.Column("verification_mode", sa.String(length=20), nullable=False, server_default="demo"),
        sa.Column("verification_status", sa.String(length=30), nullable=False, server_default="pending"),
        sa.Column("otp_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("agreed_next_action", sa.Text(), nullable=True),
        sa.Column("next_action_due_date", sa.Date(), nullable=True),
        sa.Column("client_sync_id", sa.String(length=80), nullable=True, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_visits_bdm_date", "visits", ["bdm_code", "visit_date"])
    op.create_index("ix_visits_outlet_date", "visits", ["outlet_code", "visit_date"])

    op.create_table(
        "checklist_templates",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("outlet_type", sa.String(length=60), nullable=False, unique=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("updated_by", sa.String(length=80), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "checklist_questions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("template_id", sa.Integer(), sa.ForeignKey("checklist_templates.id", ondelete="CASCADE"), nullable=False),
        sa.Column("question_order", sa.Integer(), nullable=False),
        sa.Column("question_code", sa.String(length=40), nullable=False),
        sa.Column("question_text", sa.Text(), nullable=False),
        sa.Column("question_type", sa.String(length=30), nullable=False),
        sa.Column("options_json", sa.JSON(), nullable=True),
        sa.Column("is_required", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_common", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("template_id", "question_order", name="uq_template_q_order"),
    )

    op.create_table(
        "visit_checklist_responses",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("visit_id", sa.Integer(), sa.ForeignKey("visits.id", ondelete="CASCADE"), nullable=False),
        sa.Column("question_id", sa.Integer(), sa.ForeignKey("checklist_questions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("question_order", sa.Integer(), nullable=False),
        sa.Column("question_text_snapshot", sa.Text(), nullable=False),
        sa.Column("response_text", sa.Text(), nullable=True),
        sa.Column("response_options_json", sa.JSON(), nullable=True),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("visit_id", "question_order", name="uq_visit_q_order"),
    )

    op.create_table(
        "visit_attachments",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("visit_id", sa.Integer(), sa.ForeignKey("visits.id", ondelete="CASCADE"), nullable=False),
        sa.Column("attachment_type", sa.String(length=40), nullable=False, server_default="stock_evidence"),
        sa.Column("stored_filename", sa.String(length=255), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=80), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("verification_label", sa.String(length=80), nullable=False, server_default="Demo evidence uploaded"),
        sa.Column("uploaded_by", sa.String(length=80), nullable=True),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "follow_ups",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False),
        sa.Column("visit_id", sa.Integer(), sa.ForeignKey("visits.id", ondelete="SET NULL"), nullable=True),
        sa.Column("bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=False),
        sa.Column("agreed_action", sa.Text(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="Pending"),
        sa.Column("completion_note", sa.Text(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_follow_ups_bdm_status", "follow_ups", ["bdm_code", "status"])

    op.create_table(
        "data_quality_flags",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("flag_code", sa.String(length=80), nullable=False, unique=True),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("severity", sa.String(length=20), nullable=False, server_default="medium"),
        sa.Column("entity_type", sa.String(length=40), nullable=False),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="SET NULL"), nullable=True),
        sa.Column("historical_visit_id", sa.String(length=20), sa.ForeignKey("historical_visits.visit_id", ondelete="SET NULL"), nullable=True),
        sa.Column("visit_id", sa.Integer(), sa.ForeignKey("visits.id", ondelete="SET NULL"), nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("source_snapshot_json", sa.JSON(), nullable=True),
        sa.Column("review_status", sa.String(length=30), nullable=False, server_default="open"),
        sa.Column("assigned_bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="SET NULL"), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column("resolution", sa.Text(), nullable=True),
        sa.Column("reviewed_by", sa.String(length=80), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_dq_category_status", "data_quality_flags", ["category", "review_status"])


def downgrade() -> None:
    for table in [
        "data_quality_flags",
        "follow_ups",
        "visit_attachments",
        "visit_checklist_responses",
        "checklist_questions",
        "checklist_templates",
        "visits",
        "beat_plan_outlets",
        "beat_plans",
        "daily_call_checks",
        "outlet_status_snapshots",
        "historical_visits",
        "billing_monthly",
        "outlets",
        "users",
        "bdms",
    ]:
        op.drop_table(table)
