"""Add app_notifications and order_requests tables.

Revision ID: 0002_notifications_and_orders
Revises: 0001_initial_schema
Create Date: 2026-12-20
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0002_notifications_and_orders"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "app_notifications",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("notif_code", sa.String(length=60), nullable=True, unique=True),
        sa.Column("recipient_bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=True),
        sa.Column("sender_username", sa.String(length=80), nullable=False, server_default="manager"),
        sa.Column("category", sa.String(length=40), nullable=False, server_default="visit_review"),
        sa.Column("severity", sa.String(length=20), nullable=False, server_default="medium"),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="SET NULL"), nullable=True),
        sa.Column("visit_code", sa.String(length=30), nullable=True),
        sa.Column("is_demo_sample", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sent_to_bdm", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_notifications_bdm_read", "app_notifications", ["recipient_bdm_code", "is_read"])

    op.create_table(
        "order_requests",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("order_code", sa.String(length=30), nullable=False, unique=True),
        sa.Column("bdm_code", sa.String(length=20), sa.ForeignKey("bdms.bdm_code", ondelete="CASCADE"), nullable=False),
        sa.Column("outlet_code", sa.String(length=20), sa.ForeignKey("outlets.outlet_code", ondelete="CASCADE"), nullable=False),
        sa.Column("product_model", sa.String(length=120), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("estimated_value", sa.Numeric(14, 2), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="Demo Request Logged"),
        sa.Column("is_demo_request", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("order_requests")
    op.drop_table("app_notifications")
