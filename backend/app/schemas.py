import re
from datetime import date, datetime
from typing import Any, Optional
from pydantic import BaseModel, Field, field_validator


PHONE_REGEX = re.compile(r"^\+?[0-9][0-9\s\-]{7,18}$")


def validate_indian_phone(phone: str) -> str:
    cleaned = phone.strip()
    if not PHONE_REGEX.match(cleaned):
        raise ValueError("Enter a valid phone number (8 to 15 digits, optional +91 prefix).")
    digits = re.sub(r"\D", "", cleaned)
    if digits.startswith("91") and len(digits) == 12:
        local = digits[2:]
    elif len(digits) == 10:
        local = digits
    else:
        raise ValueError("Phone number must contain 10 digits (or 12 digits with 91 country code).")
    if local[0] not in "6789":
        raise ValueError("Indian mobile numbers must start with 6, 7, 8, or 9.")
    return f"+91 {local[:5]} {local[5:]}"


# --- Auth ---
class LoginRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=80)
    password: str = Field(..., min_length=4, max_length=128)


class UserOut(BaseModel):
    id: int
    username: str
    email: str
    full_name: str
    role: str
    bdm_code: Optional[str] = None
    territory: Optional[str] = None
    is_active: bool

    model_config = {"from_attributes": True}


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreateRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=80)
    email: str = Field(..., min_length=5, max_length=160)
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)
    role: str = Field(..., pattern="^(bdm|manager|admin)$")
    bdm_code: Optional[str] = None


class UserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    role: Optional[str] = Field(default=None, pattern="^(bdm|manager|admin)$")
    bdm_code: Optional[str] = None
    is_active: Optional[bool] = None
    password: Optional[str] = Field(default=None, min_length=6, max_length=128)


# --- Call Check & Phone Update ---
class CallCheckCreate(BaseModel):
    outcome: str = Field(..., pattern="^(available|not_available|not_reachable|call_later|number_incorrect)$")
    notes: Optional[str] = Field(default=None, max_length=500)
    updated_phone: Optional[str] = None

    @field_validator("updated_phone")
    @classmethod
    def check_phone(cls, v):
        if v is None or v.strip() == "":
            return None
        return validate_indian_phone(v)


class PhoneUpdateRequest(BaseModel):
    phone: str

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v):
        return validate_indian_phone(v)


# --- Beat Plan ---
class BeatPlanItemInput(BaseModel):
    outlet_code: str
    sequence_order: int = Field(..., ge=1)
    override_flag: bool = False
    override_reason: Optional[str] = Field(default=None, max_length=300)


class BeatPlanSaveRequest(BaseModel):
    plan_date: Optional[date] = None
    outlets: list[BeatPlanItemInput]
    optimize: bool = False


class BeatPlanConfirmRequest(BaseModel):
    plan_date: Optional[date] = None
    outlets: Optional[list[BeatPlanItemInput]] = None
    use_osrm: bool = True


# --- Visits ---
class VisitStartRequest(BaseModel):
    outlet_code: str
    purpose: str = Field(default="Planned visit", max_length=80)
    beat_plan_id: Optional[int] = None
    check_in_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    check_in_lng: Optional[float] = Field(default=None, ge=-180, le=180)
    gps_accuracy_m: Optional[float] = Field(default=None, ge=0)
    location_status: str = Field(default="unavailable", pattern="^(captured|denied|unavailable)$")
    location_note: Optional[str] = Field(default=None, max_length=300)
    client_sync_id: Optional[str] = Field(default=None, max_length=80)


class OTPVerifyRequest(BaseModel):
    otp_code: str = Field(..., min_length=4, max_length=12)


class ChecklistAnswerInput(BaseModel):
    question_order: int = Field(..., ge=1, le=5)
    question_id: Optional[int] = None
    question_text_snapshot: Optional[str] = None
    response_text: Optional[str] = Field(default=None, max_length=1000)
    response_options: Optional[list[str]] = None


class VisitSubmitRequest(BaseModel):
    responses: list[ChecklistAnswerInput]
    agreed_next_action: str = Field(..., min_length=5, max_length=1000)
    next_action_due_date: Optional[date] = None
    purpose: Optional[str] = Field(default=None, max_length=80)


# --- Follow-ups ---
class FollowUpUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(Pending|In Progress|Completed|Overdue)$")
    completion_note: Optional[str] = Field(default=None, max_length=500)
    due_date: Optional[date] = None


# --- Data Quality Review ---
class DataQualityReviewRequest(BaseModel):
    review_status: str = Field(..., pattern="^(open|assigned|reviewed|resolved)$")
    assigned_bdm_code: Optional[str] = None
    review_note: Optional[str] = Field(default=None, max_length=1000)
    resolution: Optional[str] = Field(default=None, max_length=1000)


# --- Checklist Admin ---
class ChecklistQuestionUpdate(BaseModel):
    question_order: int = Field(..., ge=1, le=5)
    question_text: str = Field(..., min_length=5, max_length=500)
    question_type: str = Field(..., pattern="^(photo|single_select|multi_select|text)$")
    options: Optional[list[str]] = None
    is_required: bool = True


class ChecklistTemplateUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=500)
    is_active: Optional[bool] = None
    questions: list[ChecklistQuestionUpdate]


# --- Copilot ---
class CopilotQueryRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=500)
    outlet_code: Optional[str] = None


# --- Notifications ---
class NotificationCreateRequest(BaseModel):
    recipient_bdm_code: str = Field(..., min_length=2, max_length=20)
    category: str = Field(default="visit_review", pattern="^(visit_review|data_quality|follow_up_reminder|general)$")
    severity: str = Field(default="medium", pattern="^(high|medium|low)$")
    title: str = Field(..., min_length=3, max_length=160)
    message: str = Field(..., min_length=5, max_length=1000)
    outlet_code: Optional[str] = None
    visit_code: Optional[str] = None
    send_immediately: bool = True


# --- Orders (Demo Requests) ---
class OrderRequestCreate(BaseModel):
    outlet_code: str = Field(..., min_length=2, max_length=20)
    product_model: str = Field(..., min_length=2, max_length=120)
    quantity: int = Field(..., ge=1, le=500)
    notes: Optional[str] = Field(default=None, max_length=500)

