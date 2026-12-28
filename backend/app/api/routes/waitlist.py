import html
import re
import uuid
from datetime import datetime, timedelta
from urllib.parse import quote
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

from app.core.config import settings
from pymongo.errors import DuplicateKeyError

from app.models.user import User
from app.models.waitlist import WaitlistEntry
from app.services.email import send_waitlist_notification, send_invite_email

router = APIRouter()

INVITE_TOKEN_EXPIRE_DAYS = 14

PAGE_STYLE = "font-family: Georgia, serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #F7F5F2; color: #1A1A18;"
LABEL_STYLE = "font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #9c9890; margin-bottom: 24px;"
TITLE_STYLE = "font-size: 32px; font-weight: 300; font-style: italic; margin: 0 0 12px;"
SUB_STYLE = "font-size: 15px; font-weight: 300; color: #5a5852;"
BUTTON_STYLE = "display: inline-block; margin-top: 28px; background: #1A1A18; color: #ffffff; font-family: sans-serif; font-size: 12px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.1em; padding: 12px 28px; border: none; cursor: pointer;"


def _page(label: str, title: str, sub: str, button_html: str = "") -> str:
    return f"""
    <html>
      <body style="{PAGE_STYLE}">
        <div style="text-align: center; padding: 40px;">
          <p style="{LABEL_STYLE}">{label}</p>
          <h1 style="{TITLE_STYLE}">{title}</h1>
          <p style="{SUB_STYLE}">{sub}</p>
          {button_html}
        </div>
      </body>
    </html>
    """


class WaitlistBody(BaseModel):
    email: str


def _normal(email: str) -> str:
    return (email or "").strip().lower()


async def _find_entry(email: str):
    """The waitlist entry for an email, whatever capitals it was typed with."""
    return await WaitlistEntry.find_one(WaitlistEntry.email == email) or await WaitlistEntry.find_one(
        {"email": {"$regex": f"^{re.escape(email)}$", "$options": "i"}})


# What someone sees when they try to join again with the same email
ALREADY = {
    "account": "You already have a PACK account. Sign in with this email.",
    "approved": "You're already in. Check your inbox for your invite, or sign in.",
    "resent": "Your invite had expired, so we've sent you a new one. Check your inbox.",
    "pending": "Your request is already in. We'll email you as soon as your spot is ready.",
}


def _invite_expired(entry: WaitlistEntry) -> bool:
    """An approved invite nobody signed up with before its link ran out."""
    return (entry.status == "approved" and not entry.token_used
            and entry.invite_token_expires is not None
            and datetime.utcnow() > entry.invite_token_expires)


async def _issue_invite(entry: WaitlistEntry) -> None:
    """A fresh single-use signup link, emailed to them. Any older link stops working."""
    token = str(uuid.uuid4())
    entry.status = "approved"
    entry.invite_token = token
    entry.invite_token_expires = datetime.utcnow() + timedelta(days=INVITE_TOKEN_EXPIRE_DAYS)
    entry.token_used = False
    await entry.save()
    send_invite_email(entry.email, token, INVITE_TOKEN_EXPIRE_DAYS)


@router.post("")
async def join_waitlist(body: WaitlistBody):
    """Join once per email. Trying again (any capitals, stray spaces, a double tap)
    gets a friendly note about where they stand, and you get no second notification."""
    email = _normal(body.email)
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(status_code=400, detail="That doesn't look like an email address. Check it and try again.")

    if await User.find_one({"email": {"$regex": f"^{re.escape(email)}$", "$options": "i"}}):
        return {"success": True, "data": {"already": True, "status": "account"}, "message": ALREADY["account"]}

    existing = await _find_entry(email)
    if existing and _invite_expired(existing):
        # Approved, but the link ran out before they used it. Send a new one rather
        # than a dead end. A new link lasts 14 days, so this can't be used to flood
        # someone's inbox.
        await _issue_invite(existing)
        return {"success": True, "data": {"already": True, "status": "resent"}, "message": ALREADY["resent"]}
    if existing:
        # A turned-down request reads the same as a waiting one
        state = "approved" if existing.status == "approved" else "pending"
        return {"success": True, "data": {"already": True, "status": state}, "message": ALREADY[state]}

    try:
        await WaitlistEntry(email=email).insert()
    except DuplicateKeyError:
        # The same email arrived twice at once; the first one counts
        return {"success": True, "data": {"already": True, "status": "pending"}, "message": ALREADY["pending"]}

    send_waitlist_notification(email)
    return {
        "success": True,
        "data": {"already": False, "status": "pending"},
        "message": "You're on the list. We'll be in touch.",
    }


def _check_secret(secret: str) -> None:
    if not settings.WAITLIST_ADMIN_SECRET or secret != settings.WAITLIST_ADMIN_SECRET:
        raise HTTPException(status_code=403, detail="Unauthorized.")


async def _get_entry(email: str) -> WaitlistEntry:
    entry = await _find_entry(_normal(email))
    if not entry:
        raise HTTPException(status_code=404, detail="Email not found in waitlist.")
    return entry


# GET renders a confirmation page only, with no state change, so an email
# scanner or link-preview auto-fetching this URL can't approve/reject anyone.
# The actual mutation happens on POST, triggered by the button below.
@router.get("/approve/{email}", response_class=HTMLResponse)
async def confirm_approve_waitlist(email: str, secret: str = Query(...)):
    _check_secret(secret)
    await _get_entry(email)
    button = f"""
    <form method="POST" action="/waitlist/approve/{quote(email, safe='')}?secret={secret}">
      <button type="submit" style="{BUTTON_STYLE}">Confirm Approve</button>
    </form>
    """
    return _page("Pack waitlist request", "Approve this applicant?", html.escape(email), button)


@router.post("/approve/{email}", response_class=HTMLResponse)
async def approve_waitlist(email: str, secret: str = Query(...)):
    _check_secret(secret)
    entry = await _get_entry(email)
    await _issue_invite(entry)
    return _page("PACK", "Approved.", f"Invite sent to {html.escape(entry.email)}")


@router.get("/reject/{email}", response_class=HTMLResponse)
async def confirm_reject_waitlist(email: str, secret: str = Query(...)):
    _check_secret(secret)
    await _get_entry(email)
    button = f"""
    <form method="POST" action="/waitlist/reject/{quote(email, safe='')}?secret={secret}">
      <button type="submit" style="{BUTTON_STYLE}">Confirm Reject</button>
    </form>
    """
    return _page("Pack waitlist request", "Reject this applicant?", html.escape(email), button)


@router.post("/reject/{email}", response_class=HTMLResponse)
async def reject_waitlist(email: str, secret: str = Query(...)):
    _check_secret(secret)
    entry = await _get_entry(email)

    entry.status = "rejected"
    await entry.save()

    return _page("PACK", "Rejected.", html.escape(email))
