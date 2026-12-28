from fastapi import APIRouter, HTTPException, Depends, UploadFile, File
from typing import Literal, Optional
from pydantic import BaseModel, Field
import asyncio
import logging
from datetime import datetime, timedelta
import random
import string
from app.models.user import User, UserPreferences
from app.models.item import WardrobeItem
from app.models.waitlist import WaitlistEntry
from app.core.security import hash_password, password_problem, verify_password
from app.services.auth_service import create_access_token
from app.services.cloudinary_service import upload_profile_picture
from app.services.email import send_deletion_request, send_reset_code_email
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
ONBOARDING_STEPS = ("welcome", "wardrobe", "style", "tour", "avatar")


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
        "height_unit": user.height_unit,
        "deletion_requested_at": user.deletion_requested_at.isoformat() if user.deletion_requested_at else None,
        "calendar_provider": (user.calendar.provider if user.calendar else ""),
        "extension_access": user.extension_access,
        "extension_connected": user.extension_connected,
        "location_on": user.location_on,
        "onboarded": _is_onboarded(user),
        "onboarding_step": user.onboarding_step,
    }


@router.get("/invite/{invite_token}")
async def invite_details(invite_token: str):
    """The email an invite was sent to, so sign-up can fill it in. The token is a random
    UUID only the invited person has, and nothing is returned for a used or expired one."""
    entry = await WaitlistEntry.find_one(WaitlistEntry.invite_token == invite_token)
    # Each dead end says what to do next: 404 unknown or replaced link, 409 already
    # used, 410 expired
    if not entry or entry.status != "approved":
        raise HTTPException(status_code=404, detail="This invite link no longer works. Use the newest invite we emailed you, or enter your email on the PACK home page.")
    if entry.token_used:
        raise HTTPException(status_code=409, detail="This invite was already used to create an account. Sign in instead.")
    if entry.invite_token_expires and datetime.utcnow() > entry.invite_token_expires:
        raise HTTPException(status_code=410, detail="This invite has expired. Enter your email on the PACK home page and we'll send you a new one.")
    return {"success": True, "data": {"email": entry.email}, "message": ""}


@router.post("/register")
async def register(body: RegisterBody):
    problem = password_problem(body.password)
    if problem:
        raise HTTPException(status_code=400, detail=problem)
    waitlist_entry = await WaitlistEntry.find_one(WaitlistEntry.invite_token == body.invite_token)
    if not waitlist_entry or waitlist_entry.status != "approved" or waitlist_entry.token_used:
        raise HTTPException(status_code=403, detail="Invalid or already used invite token.")
    if waitlist_entry.invite_token_expires and datetime.utcnow() > waitlist_entry.invite_token_expires:
        raise HTTPException(status_code=403, detail="This invite has expired. Enter your email on the PACK home page and we'll send you a new one.")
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


async def _default_profile_picture(user: User) -> None:
    """Members who built an avatar before profile pictures defaulted to their front
    photo get it now, once. None means not looked for yet; "" means there's no photo."""
    if user.profile_picture is not None or not user.avatar:
        return
    import cloudinary.api
    from app.services.cloudinary_service import face_crop_url
    public_id = f"pack/avatar_refs/{user.id}/front_{user.id}"
    try:
        found = await asyncio.to_thread(cloudinary.api.resource, public_id)
        user.profile_picture = face_crop_url(found["secure_url"])
    except Exception:
        user.profile_picture = ""
    await user.save()


@router.get("/me")
async def me(current_user: User = Depends(get_current_user)):
    await _settle_onboarding(current_user)
    await _default_profile_picture(current_user)
    return {"success": True, "data": _user_profile(current_user), "message": ""}


@router.post("/me/onboarded")
async def mark_onboarded(current_user: User = Depends(get_current_user)):
    """Onboarding is finished or skipped: it won't be shown again, on any device."""
    if current_user.onboarded_at is None:
        await current_user.set({"onboarded_at": datetime.utcnow(), "onboarding_step": None})
    return {"success": True, "data": _user_profile(current_user), "message": ""}


class OnboardingStepBody(BaseModel):
    step: Literal["welcome", "wardrobe", "style", "tour", "avatar"]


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


class UnitsBody(BaseModel):
    weight_unit: Optional[Literal["kg", "lb"]] = None
    height_unit: Optional[Literal["cm", "in"]] = None


@router.patch("/me/units")
async def update_units(body: UnitsBody, current_user: User = Depends(get_current_user)):
    changes = body.model_dump(exclude_none=True)
    if changes:
        await current_user.set(changes)
    return {
        "success": True,
        "data": {"weight_unit": current_user.weight_unit, "height_unit": current_user.height_unit},
        "message": "Units saved",
    }


class NameBody(BaseModel):
    name: str = Field(min_length=1, max_length=60)


@router.patch("/me/name")
async def update_name(body: NameBody, current_user: User = Depends(get_current_user)):
    name = " ".join(body.name.split())
    if not name:
        raise HTTPException(status_code=422, detail="Add your name first.")
    await current_user.set({"name": name})
    return {"success": True, "data": {"name": name}, "message": "Name saved"}


class LocationBody(BaseModel):
    on: bool


@router.patch("/me/location")
async def update_location(body: LocationBody, current_user: User = Depends(get_current_user)):
    """Turns PACK's use of the member's location on or off. Off also forgets the rough
    location kept for overnight styling."""
    changes = {"location_on": body.on}
    if not body.on:
        changes["daily_styling_prefs.lat"] = None
        changes["daily_styling_prefs.lon"] = None
    await current_user.set(changes)
    message = "Location on" if body.on else "Location off"
    return {"success": True, "data": {"location_on": body.on}, "message": message}


class DeletionRequestBody(BaseModel):
    reason: str = Field("", max_length=1000)


@router.post("/me/deletion-request")
async def request_deletion(body: DeletionRequestBody, current_user: User = Depends(get_current_user)):
    """Send the team a request to delete this account. Deleting is done by hand, so
    nothing is removed here; the member is told we'll confirm by email."""
    try:
        await asyncio.to_thread(
            send_deletion_request,
            current_user.name, current_user.email, str(current_user.id), body.reason.strip(),
        )
    except Exception as e:
        logging.getLogger(__name__).exception("Deletion request email failed for %s", current_user.id)
        raise HTTPException(
            status_code=502,
            detail="Your request didn't send. Try again in a minute, or email hey@textpack.co.",
        ) from e
    now = datetime.utcnow()
    await current_user.set({"deletion_requested_at": now})
    return {"success": True, "data": {"deletion_requested_at": now.isoformat()}, "message": "Request sent"}


@router.patch("/me/preferences")
async def update_preferences(
    body: UserPreferences,
    current_user: User = Depends(get_current_user),
):
    body.gender = " ".join(body.gender.split()).lower()
    current_user.preferences = body
    # The avatar carries its own copy, read by every image prompt
    if current_user.avatar:
        current_user.avatar.appearance.gender = body.gender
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
