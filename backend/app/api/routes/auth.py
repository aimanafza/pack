from fastapi import APIRouter, HTTPException, Depends, UploadFile, File
from typing import Literal
from pydantic import BaseModel
from datetime import datetime, timedelta
import random
import string
from app.models.user import User, UserPreferences
from app.models.item import WardrobeItem
from app.models.waitlist import WaitlistEntry
from app.core.security import hash_password, password_problem, verify_password
from app.services.auth_service import create_access_token
from app.services.cloudinary_service import upload_profile_picture
from app.services.email import send_reset_code_email
from app.api.deps import get_current_user

router = APIRouter()


class RegisterBody(BaseModel):
    email: str
    password: str
    name: str
    invite_token: str


class LoginBody(BaseModel):
    email: str
    password: str


class ForgotPasswordBody(BaseModel):
    email: str


class ResetPasswordBody(BaseModel):
    email: str
    code: str
    new_password: str


# Accounts made before the new onboarding existed have no onboarded_at. Those that
# have already been used (pieces in the wardrobe, or an avatar) count as finished and
# are marked so once; those that haven't still see onboarding, on every device.
ONBOARDING_LAUNCH = datetime(2026, 12, 8)
ONBOARDING_STEPS = ("welcome", "wardrobe", "tour", "avatar")


async def _settle_onboarding(user: User) -> None:
    if user.onboarded_at is not None or user.created_at >= ONBOARDING_LAUNCH:
        return
    has_avatar = bool(user.avatar and user.avatar.base_url)
    has_pieces = has_avatar or await WardrobeItem.find(WardrobeItem.user_id == user.id).count() > 0
    if has_pieces:
        await user.set({"onboarded_at": user.created_at})


def _is_onboarded(user: User) -> bool:
    return user.onboarded_at is not None


def _user_profile(user: User) -> dict:
    """Profile the frontend needs right after sign-in, so the dashboard can
    pick its hero image without waiting for a second request."""
    return {
        "id": str(user.id),
        "name": user.name,
        "email": user.email,
        "profile_picture": user.profile_picture,
        "preferences": user.preferences.model_dump(),
        "style_dna": user.style_dna.model_dump() if user.style_dna else None,
        "avatar": user.avatar.model_dump() if user.avatar else None,
        "dashboard_carpet_url": user.dashboard_carpet_url,
        "weight_unit": user.weight_unit,
        "onboarded": _is_onboarded(user),
        "onboarding_step": user.onboarding_step,
    }


@router.post("/register")
async def register(body: RegisterBody):
    problem = password_problem(body.password)
    if problem:
        raise HTTPException(status_code=400, detail=problem)
    waitlist_entry = await WaitlistEntry.find_one(WaitlistEntry.invite_token == body.invite_token)
    if not waitlist_entry or waitlist_entry.status != "approved" or waitlist_entry.token_used:
        raise HTTPException(status_code=403, detail="Invalid or already used invite token.")
    if waitlist_entry.invite_token_expires and datetime.utcnow() > waitlist_entry.invite_token_expires:
        raise HTTPException(status_code=403, detail="This invite has expired. Ask for a new invite.")
    if waitlist_entry.email != body.email:
        raise HTTPException(status_code=403, detail="This invite is for a different email address.")

    existing = await User.find_one(User.email == body.email)
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user = User(
        email=body.email,
        password_hash=hash_password(body.password),
        name=body.name,
    )
    await user.insert()

    waitlist_entry.token_used = True
    await waitlist_entry.save()

    token = create_access_token(str(user.id))
    return {
        "success": True,
        "data": {"token": token, "user": _user_profile(user)},
        "message": "",
    }


@router.post("/login")
async def login(body: LoginBody):
    user = await User.find_one(User.email == body.email)
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    await _settle_onboarding(user)
    token = create_access_token(str(user.id))
    return {
        "success": True,
        "data": {"token": token, "user": _user_profile(user)},
        "message": "",
    }


@router.post("/forgot-password")
async def forgot_password(body: ForgotPasswordBody):
    user = await User.find_one(User.email == body.email)
    if not user:
        raise HTTPException(status_code=404, detail="No account found for that email.")

    code = "".join(random.choices(string.digits, k=6))
    user.reset_code = code
    user.reset_code_expires = datetime.utcnow() + timedelta(minutes=15)
    await user.save()

    send_reset_code_email(user.email, code)
    return {
        "success": True,
        "data": None,
        "message": "A reset code has been sent.",
    }


@router.post("/reset-password")
async def reset_password(body: ResetPasswordBody):
    user = await User.find_one(User.email == body.email)
    if not user or not user.reset_code:
        raise HTTPException(status_code=400, detail="Invalid or expired reset code.")
    if user.reset_code != body.code:
        raise HTTPException(status_code=400, detail="Incorrect reset code.")
    if datetime.utcnow() > user.reset_code_expires:
        raise HTTPException(status_code=400, detail="Reset code expired. Request a new one.")
    problem = password_problem(body.new_password)
    if problem:
        raise HTTPException(status_code=400, detail=problem)

    user.password_hash = hash_password(body.new_password)
    user.reset_code = None
    user.reset_code_expires = None
    await user.save()

    return {"success": True, "data": None, "message": "Password updated. You can now sign in."}


@router.get("/me")
async def me(current_user: User = Depends(get_current_user)):
    await _settle_onboarding(current_user)
    return {"success": True, "data": _user_profile(current_user), "message": ""}


@router.post("/me/onboarded")
async def mark_onboarded(current_user: User = Depends(get_current_user)):
    """Onboarding is finished or skipped: it won't be shown again, on any device."""
    if current_user.onboarded_at is None:
        await current_user.set({"onboarded_at": datetime.utcnow(), "onboarding_step": None})
    return {"success": True, "data": _user_profile(current_user), "message": ""}


class OnboardingStepBody(BaseModel):
    step: Literal["welcome", "wardrobe", "tour", "avatar"]


@router.patch("/me/onboarding-step")
async def save_onboarding_step(body: OnboardingStepBody, current_user: User = Depends(get_current_user)):
    """The step reached, so signing in on another device continues from there."""
    if current_user.onboarded_at is None:
        await current_user.set({"onboarding_step": body.step})
    return {"success": True, "data": {"onboarding_step": body.step}, "message": ""}


class WeightUnitBody(BaseModel):
    weight_unit: Literal["kg", "lb"]


# Its own route because /me/preferences replaces the whole preferences object
@router.patch("/me/weight-unit")
async def update_weight_unit(body: WeightUnitBody, current_user: User = Depends(get_current_user)):
    await current_user.set({"weight_unit": body.weight_unit})
    return {"success": True, "data": {"weight_unit": body.weight_unit}, "message": "Weight unit saved"}


@router.patch("/me/preferences")
async def update_preferences(
    body: UserPreferences,
    current_user: User = Depends(get_current_user),
):
    current_user.preferences = body
    await current_user.save()
    return {
        "success": True,
        "data": {"preferences": current_user.preferences.model_dump()},
        "message": "Preferences saved",
    }


@router.patch("/me/profile-picture")
async def update_profile_picture(
    image: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    image_data = await image.read()
    result = await upload_profile_picture(image_data, str(current_user.id))
    current_user.profile_picture = result["url"]
    await current_user.save()
    return {
        "success": True,
        "data": {"profile_picture_url": result["url"]},
        "message": "Profile picture updated",
    }
