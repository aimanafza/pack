"""Connecting a calendar so daily looks suit the member's plans. Read-only."""
import logging
from datetime import date, datetime
from typing import Optional
from urllib.parse import urlencode, urlparse

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.api.deps import get_current_user
from app.core.config import settings
from app.models.user import CalendarLink, User
from app.services import calendar_service as cal

router = APIRouter()
limiter = Limiter(key_func=get_remote_address)
logger = logging.getLogger(__name__)

# Where the member can come back to after connecting
_BACK_PAGES = ("/onboarding", "/settings")


def calendar_status(user: User) -> dict:
    link = user.calendar or CalendarLink()
    return {
        "provider": link.provider,
        "account": link.account,
        "connected_at": link.connected_at.isoformat() if link.connected_at else None,
        "error": link.last_error,
        "available": cal.providers_available(),
    }


@router.get("/status")
async def status(current_user: User = Depends(get_current_user)):
    return {"success": True, "data": calendar_status(current_user), "message": ""}


@router.get("/{provider}/start")
async def start(provider: str, back: str = "/settings", current_user: User = Depends(get_current_user)):
    """The provider's consent page, for the browser to open."""
    if provider == "google" and cal.GOOGLE_PAUSED:
        raise HTTPException(status_code=403, detail="Connecting Google Calendar is coming soon. Use your calendar's link for now.")
    if provider not in ("google", "outlook") or not cal.providers_available()[provider]:
        raise HTTPException(status_code=404, detail="That calendar can't be connected yet. Use a calendar link instead.")
    back = back if back.split("?")[0] in _BACK_PAGES else "/settings"
    state = cal.make_state(str(current_user.id), provider, back)
    return {"success": True, "data": {"url": cal.auth_url(provider, state)}, "message": ""}


def _back(back: str, result: str) -> RedirectResponse:
    joiner = "&" if "?" in back else "?"
    return RedirectResponse(f"{settings.FRONTEND_URL.rstrip('/')}{back}{joiner}{urlencode({'calendar': result})}")


@router.get("/{provider}/callback")
async def callback(provider: str, state: str = "", code: str = "", error: str = ""):
    """Where Google or Microsoft send the member back. The signed state says who they are."""
    data = cal.read_state(state, provider) if provider in ("google", "outlook") else None
    if not data:
        return _back("/settings", "error")
    back = data.get("back", "/settings")
    if error or not code:
        return _back(back, "cancelled")
    user = await User.get(data["sub"])
    if not user:
        return _back(back, "error")
    try:
        refresh_token, account = await cal.exchange_code(provider, code)
    except Exception as e:
        logger.warning("Calendar connect failed (%s): %s", provider, e)
        return _back(back, "error")
    if not refresh_token:
        return _back(back, "error")
    old = user.calendar or CalendarLink()
    if old.provider in ("google", "outlook") and old.provider != provider:
        await cal.revoke(old.provider, cal.unseal(old.secret))
    user.calendar = CalendarLink(
        provider=provider, account=account, connected_at=datetime.utcnow(), secret=cal.seal(refresh_token),
    )
    await user.save()
    return _back(back, "connected")


class LinkBody(BaseModel):
    url: str = Field(..., min_length=8, max_length=2000)


@router.post("/link")
@limiter.limit("10/minute")
async def connect_link(request: Request, body: LinkBody, current_user: User = Depends(get_current_user)):
    """Connects any calendar by its private or public .ics address (Apple, iCloud and others).
    The link is read once now so a wrong one is caught straight away."""
    url = cal.normalise_link(body.url)
    try:
        text = await cal.fetch_ics(url)
        start_utc, end_utc, zone = cal.day_window(date.today().isoformat())
        cal.ics_events(text, start_utc, end_utc, zone)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception:
        raise HTTPException(status_code=400, detail="PACK couldn't read that calendar. Check the link and try again.")
    old = current_user.calendar or CalendarLink()
    if old.provider in ("google", "outlook"):
        await cal.revoke(old.provider, cal.unseal(old.secret))
    current_user.calendar = CalendarLink(
        provider="ics", account=urlparse(url).hostname or "", connected_at=datetime.utcnow(), secret=cal.seal(url),
    )
    await current_user.save()
    return {"success": True, "data": calendar_status(current_user), "message": "Calendar connected"}


@router.delete("")
async def disconnect(current_user: User = Depends(get_current_user)):
    old = current_user.calendar or CalendarLink()
    if old.provider in ("google", "outlook"):
        await cal.revoke(old.provider, cal.unseal(old.secret))
    current_user.calendar = CalendarLink()
    await current_user.save()
    return {"success": True, "data": calendar_status(current_user), "message": "Calendar disconnected"}


@router.get("/day")
async def day_events(day: str, tz: str = "", tz_offset: Optional[int] = None, current_user: User = Depends(get_current_user)):
    """The member's events for one local day, as PACK reads them (for showing beside a look)."""
    try:
        date.fromisoformat(day)
    except ValueError:
        raise HTTPException(status_code=400, detail="Use a date like 2026-12-11.")
    return {"success": True, "data": await cal.events_for_day(current_user, day, tz, tz_offset), "message": ""}
