from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BDM, ChecklistQuestion, ChecklistTemplate, User
from app.schemas import ChecklistTemplateUpdate, UserCreateRequest, UserUpdateRequest
from app.security import hash_password, require_roles

router = APIRouter(prefix="/admin", tags=["Admin Management"])
admin_dep = require_roles("admin")
checklist_read_dep = require_roles("admin", "manager")


@router.get("/users")
def list_users(user: User = Depends(admin_dep), db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.role, User.username).all()
    bdms = {b.bdm_code: b for b in db.query(BDM).all()}
    return {
        "items": [
            {
                "id": u.id,
                "username": u.username,
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role,
                "bdm_code": u.bdm_code,
                "territory": bdms[u.bdm_code].territory if u.bdm_code and u.bdm_code in bdms else None,
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
            for u in users
        ],
        "bdms": [{"bdm_code": b.bdm_code, "name": b.name, "territory": b.territory} for b in bdms.values()],
    }


@router.post("/users")
def create_user(payload: UserCreateRequest, user: User = Depends(admin_dep), db: Session = Depends(get_db)):
    uname = payload.username.strip().lower()
    if db.query(User).filter(User.username == uname).first():
        raise HTTPException(status_code=400, detail="Username already exists.")
    if db.query(User).filter(User.email == payload.email.strip().lower()).first():
        raise HTTPException(status_code=400, detail="Email already exists.")
    if payload.role == "bdm" and payload.bdm_code and not db.get(BDM, payload.bdm_code):
        raise HTTPException(status_code=400, detail="Invalid BDM code.")

    new_user = User(
        username=uname,
        email=payload.email.strip().lower(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        bdm_code=payload.bdm_code if payload.role == "bdm" else None,
        is_active=True,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return {"id": new_user.id, "username": new_user.username, "role": new_user.role, "is_active": new_user.is_active}


@router.patch("/users/{user_id}")
def update_user(user_id: int, payload: UserUpdateRequest, user: User = Depends(admin_dep), db: Session = Depends(get_db)):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if payload.full_name is not None:
        target.full_name = payload.full_name.strip()
    if payload.role is not None:
        target.role = payload.role
    if payload.bdm_code is not None:
        target.bdm_code = payload.bdm_code or None
    if payload.is_active is not None:
        target.is_active = payload.is_active
    if payload.password:
        target.password_hash = hash_password(payload.password)
    db.commit()
    return {"id": target.id, "username": target.username, "role": target.role, "is_active": target.is_active}


@router.get("/checklists")
def list_checklists(user: User = Depends(checklist_read_dep), db: Session = Depends(get_db)):
    templates = db.query(ChecklistTemplate).order_by(ChecklistTemplate.id).all()
    return {
        "items": [
            {
                "id": t.id,
                "outlet_type": t.outlet_type,
                "name": t.name,
                "description": t.description,
                "is_active": t.is_active,
                "updated_by": t.updated_by,
                "updated_at": t.updated_at.isoformat() if t.updated_at else None,
                "questions": [
                    {
                        "id": q.id,
                        "question_order": q.question_order,
                        "question_code": q.question_code,
                        "question_text": q.question_text,
                        "question_type": q.question_type,
                        "options": q.options_json or [],
                        "is_required": q.is_required,
                        "is_common": q.is_common,
                    }
                    for q in sorted(t.questions, key=lambda x: x.question_order)
                ],
            }
            for t in templates
        ]
    }


@router.put("/checklists/{template_id}")
def update_checklist(
    template_id: int,
    payload: ChecklistTemplateUpdate,
    user: User = Depends(admin_dep),
    db: Session = Depends(get_db),
):
    tpl = db.get(ChecklistTemplate, template_id)
    if not tpl:
        raise HTTPException(status_code=404, detail="Checklist template not found.")
    if len(payload.questions) > 5:
        raise HTTPException(status_code=400, detail="Checklist cannot contain more than 5 questions.")

    if payload.name is not None:
        tpl.name = payload.name.strip()
    if payload.description is not None:
        tpl.description = payload.description.strip()
    if payload.is_active is not None:
        tpl.is_active = payload.is_active
    tpl.updated_by = user.username

    existing_by_order = {q.question_order: q for q in tpl.questions}
    for q_in in payload.questions:
        if q_in.question_order in existing_by_order:
            q = existing_by_order[q_in.question_order]
            q.question_text = q_in.question_text.strip()
            q.question_type = q_in.question_type
            q.options_json = q_in.options
            q.is_required = q_in.is_required
        else:
            db.add(
                ChecklistQuestion(
                    template_id=tpl.id,
                    question_order=q_in.question_order,
                    question_code=f"Q{q_in.question_order}_CUSTOM",
                    question_text=q_in.question_text.strip(),
                    question_type=q_in.question_type,
                    options_json=q_in.options,
                    is_required=q_in.is_required,
                    is_common=(q_in.question_order in (1, 5)),
                )
            )
    db.commit()
    db.refresh(tpl)
    return {"id": tpl.id, "outlet_type": tpl.outlet_type, "updated_by": tpl.updated_by, "question_count": len(tpl.questions)}
