import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BDM, BillingMonthly, OrderRequest, Outlet, User
from app.schemas import OrderRequestCreate
from app.security import get_current_user

router = APIRouter(prefix="/orders", tags=["Orders & Billing History"])

# Reference iPhone catalog labels for demo order requests (no fabricated stock counts!)
DEMO_CATALOG_MODELS = [
    {"model": "iPhone 16 Pro Max (256GB)", "segment": "Flagship"},
    {"model": "iPhone 16 Pro (128GB)", "segment": "Flagship"},
    {"model": "iPhone 16 (128GB)", "segment": "Core"},
    {"model": "iPhone 15 (128GB)", "segment": "Volume"},
    {"model": "iPhone 14 (128GB)", "segment": "Value"},
]


@router.get("")
def list_orders(
    outlet_code: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Returns BOTH:
      1. demo_requests — new order requests logged via this app (clearly flagged as demo requests).
      2. historical_billing — actual read-only invoice billing rows from billing_monthly_cleaned.csv.
    """
    req_q = db.query(OrderRequest)
    out_q = db.query(Outlet)
    if user.role == "bdm":
        req_q = req_q.filter(OrderRequest.bdm_code == user.bdm_code)
        out_q = out_q.filter(Outlet.assigned_bdm_code == user.bdm_code)
    if outlet_code:
        req_q = req_q.filter(OrderRequest.outlet_code == outlet_code)
        out_q = out_q.filter(Outlet.outlet_code == outlet_code)

    outlets = {o.outlet_code: o for o in out_q.all()}
    bdms = {b.bdm_code: b for b in db.query(BDM).all()}
    requests = req_q.order_by(OrderRequest.created_at.desc()).limit(100).all()

    codes = list(outlets.keys())
    billing_rows = []
    if codes:
        billing_rows = (
            db.query(BillingMonthly)
            .filter(BillingMonthly.outlet_code.in_(codes))
            .order_by(BillingMonthly.month_raw.desc(), BillingMonthly.value.desc())
            .limit(80)
            .all()
        )

    return {
        "catalog": DEMO_CATALOG_MODELS,
        "demo_requests": [
            {
                "id": r.id,
                "order_code": r.order_code,
                "outlet_code": r.outlet_code,
                "outlet_name": outlets[r.outlet_code].outlet_name if r.outlet_code in outlets else None,
                "bdm_code": r.bdm_code,
                "bdm_name": bdms[r.bdm_code].name if r.bdm_code in bdms else r.bdm_code,
                "product_model": r.product_model,
                "quantity": r.quantity,
                "notes": r.notes,
                "status": r.status,
                "is_demo_request": r.is_demo_request,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in requests
        ],
        "historical_billing": [
            {
                "id": b.id,
                "outlet_code": b.outlet_code,
                "outlet_name": outlets[b.outlet_code].outlet_name if b.outlet_code in outlets else None,
                "town": outlets[b.outlet_code].town_normalized if b.outlet_code in outlets else None,
                "month": b.month_raw,
                "units": b.units,
                "value": float(b.value),
            }
            for b in billing_rows
        ],
        "note": "Historical billing rows reflect invoice records only (not physical stock receipt). New order requests logged here are clearly marked DEMO REQUEST and are not posted to an ERP.",
    }


@router.post("")
def create_demo_order_request(
    payload: OrderRequestCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    outlet = db.get(Outlet, payload.outlet_code)
    if not outlet:
        raise HTTPException(status_code=404, detail="Outlet not found.")
    if user.role == "bdm" and outlet.assigned_bdm_code != user.bdm_code:
        raise HTTPException(status_code=403, detail="Cannot create an order request for an outlet outside your territory.")

    bdm_code = user.bdm_code or outlet.assigned_bdm_code
    if not bdm_code:
        raise HTTPException(status_code=400, detail="No BDM code available.")

    order = OrderRequest(
        order_code=f"ORD-DEMO-{uuid.uuid4().hex[:6].upper()}",
        bdm_code=bdm_code,
        outlet_code=outlet.outlet_code,
        product_model=payload.product_model.strip(),
        quantity=payload.quantity,
        estimated_value=None,  # Do NOT invent unit prices or invoice values
        notes=payload.notes.strip() if payload.notes else None,
        status="Demo Request Logged",
        is_demo_request=True,
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return {
        "id": order.id,
        "order_code": order.order_code,
        "outlet_code": order.outlet_code,
        "product_model": order.product_model,
        "quantity": order.quantity,
        "status": order.status,
        "is_demo_request": True,
        "note": "Demo order request logged — no ERP invoice or price invented.",
    }
