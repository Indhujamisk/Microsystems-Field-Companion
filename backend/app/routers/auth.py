from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import BDM, User
from app.schemas import LoginRequest, LoginResponse, UserOut
from app.security import create_access_token, get_current_user, verify_password

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _user_to_out(user: User, db: Session) -> UserOut:
    territory = None
    if user.bdm_code:
        bdm = db.get(BDM, user.bdm_code)
        territory = bdm.territory if bdm else None
    return UserOut(
        id=user.id,
        username=user.username,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        bdm_code=user.bdm_code,
        territory=territory,
        is_active=user.is_active,
    )


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    username = payload.username.strip().lower()
    user = db.query(User).filter(User.username == username).first()
    if not user or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )
    token = create_access_token(
        user_id=user.id,
        role=user.role,
        username=user.username,
        bdm_code=user.bdm_code,
    )
    return LoginResponse(access_token=token, user=_user_to_out(user, db))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _user_to_out(user, db)


@router.get("/demo-accounts")
def demo_accounts(db: Session = Depends(get_db)):
    """Return clearly labelled demo accounts for evaluation login convenience."""
    users = db.query(User).filter(User.is_active.is_(True)).order_by(User.role, User.username).all()
    bdms = {b.bdm_code: b for b in db.query(BDM).all()}
    featured = []
    for u in users:
        if u.role in ("manager", "admin") or u.username in ("bdm.madurai", "bdm.chennai", "bdm.coimbatore", "bdm.trichy"):
            bdm = bdms.get(u.bdm_code) if u.bdm_code else None
            featured.append(
                {
                    "username": u.username,
                    "full_name": u.full_name,
                    "role": u.role,
                    "bdm_code": u.bdm_code,
                    "territory": bdm.territory if bdm else "All Territories",
                    "label": "DEMO ACCOUNT",
                }
            )
    return {
        "accounts": featured,
        "demo_password_hint": get_settings().DEMO_USER_PASSWORD,
        "note": "All accounts use scrypt-hashed passwords. Credentials are provided strictly for prototype evaluation.",
    }
