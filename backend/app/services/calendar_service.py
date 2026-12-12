"""The member's calendar, read so each day's look suits what they're doing.

Three ways in:
- Google Calendar and Outlook through OAuth, read-only. Only offered when their app
  keys are set in the environment.
- Any calendar's private link (.ics), which covers Apple / iCloud, Proton, Fastmail
  and also Google or Outlook without OAuth.

Refresh tokens and private links are secrets: stored encrypted, never sent back to
the browser. PACK only ever reads event times, titles and places.
"""
import asyncio
import base64
import hashlib
import ipaddress
import logging
import re
import socket
from datetime import date, datetime, time, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode, urlparse
from zoneinfo import ZoneInfo

import httpx
from cryptography.fernet import Fernet, InvalidToken
from jose import JWTError, jwt

from app.core.config import settings

logger = logging.getLogger(__name__)

GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
GOOGLE_EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
GOOGLE_REVOKE = "https://oauth2.googleapis.com/revoke"
GOOGLE_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly openid email"

MS_AUTH = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize"
MS_TOKEN = "https://login.microsoftonline.com/common/oauth2/v2.0/token"
MS_EVENTS = "https://graph.microsoft.com/v1.0/me/calendarView"
MS_ME = "https://graph.microsoft.com/v1.0/me"
MS_SCOPE = "offline_access Calendars.Read User.Read"

ICS_MAX_BYTES = 5 * 1024 * 1024
MAX_EVENTS = 12


# ── Secrets ───────────────────────────────────────────────────────────────────

def _fernet() -> Fernet:
    key = hashlib.sha256(f"{settings.JWT_SECRET}|calendar".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def seal(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode() if value else ""


def unseal(value: str) -> str:
    try:
        return _fernet().decrypt(value.encode()).decode() if value else ""
    except InvalidToken:
        return ""


# ── Providers ─────────────────────────────────────────────────────────────────

# Google sign-in for calendars is paused until PACK's Google app is set up and approved.
# The app shows it as coming soon; a Google calendar's secret iCal link still works.
GOOGLE_PAUSED = True


def providers_available() -> dict:
    return {
        "google": not GOOGLE_PAUSED and bool(settings.GOOGLE_CALENDAR_CLIENT_ID and settings.GOOGLE_CALENDAR_CLIENT_SECRET),
        "google_soon": GOOGLE_PAUSED,
        "outlook": bool(settings.MICROSOFT_CALENDAR_CLIENT_ID and settings.MICROSOFT_CALENDAR_CLIENT_SECRET),
        "ics": True,
    }


def _redirect_uri(provider: str) -> str:
    return f"{settings.BACKEND_URL.rstrip('/')}/api/v1/calendar/{provider}/callback"


def make_state(user_id: str, provider: str, back: str) -> str:
    """Signed, short-lived: proves the OAuth callback belongs to this member."""
    return jwt.encode({
        "sub": user_id, "purpose": "calendar", "provider": provider, "back": back,
        "exp": datetime.utcnow() + timedelta(minutes=15),
    }, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def read_state(state: str, provider: str) -> Optional[dict]:
    try:
        data = jwt.decode(state, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None
    if data.get("purpose") != "calendar" or data.get("provider") != provider:
        return None
    return data


def auth_url(provider: str, state: str) -> str:
    if provider == "google":
        return GOOGLE_AUTH + "?" + urlencode({
            "client_id": settings.GOOGLE_CALENDAR_CLIENT_ID,
            "redirect_uri": _redirect_uri("google"),
            "response_type": "code",
            "scope": GOOGLE_SCOPE,
            "access_type": "offline",
            "prompt": "consent",
            "include_granted_scopes": "true",
            "state": state,
        })
    return MS_AUTH + "?" + urlencode({
        "client_id": settings.MICROSOFT_CALENDAR_CLIENT_ID,
        "redirect_uri": _redirect_uri("outlook"),
        "response_type": "code",
        "response_mode": "query",
        "scope": MS_SCOPE,
        "state": state,
    })


async def exchange_code(provider: str, code: str) -> tuple[str, str]:
    """Trades the OAuth code for a refresh token. Returns (refresh_token, account email)."""
    async with httpx.AsyncClient(timeout=10.0) as client:
        if provider == "google":
            r = await client.post(GOOGLE_TOKEN, data={
                "code": code,
                "client_id": settings.GOOGLE_CALENDAR_CLIENT_ID,
                "client_secret": settings.GOOGLE_CALENDAR_CLIENT_SECRET,
                "redirect_uri": _redirect_uri("google"),
                "grant_type": "authorization_code",
            })
            r.raise_for_status()
            tokens = r.json()
            account = ""
            if tokens.get("id_token"):
                try:
                    account = jwt.get_unverified_claims(tokens["id_token"]).get("email", "")
                except JWTError:
                    pass
            return tokens.get("refresh_token", ""), account
        r = await client.post(MS_TOKEN, data={
            "code": code,
            "client_id": settings.MICROSOFT_CALENDAR_CLIENT_ID,
            "client_secret": settings.MICROSOFT_CALENDAR_CLIENT_SECRET,
            "redirect_uri": _redirect_uri("outlook"),
            "grant_type": "authorization_code",
            "scope": MS_SCOPE,
        })
        r.raise_for_status()
        tokens = r.json()
        account = ""
        try:
            me = await client.get(MS_ME, headers={"Authorization": f"Bearer {tokens['access_token']}"})
            account = me.json().get("mail") or me.json().get("userPrincipalName") or ""
        except Exception:
            pass
        return tokens.get("refresh_token", ""), account


async def _access_token(client: httpx.AsyncClient, provider: str, refresh_token: str) -> str:
    if provider == "google":
        r = await client.post(GOOGLE_TOKEN, data={
            "client_id": settings.GOOGLE_CALENDAR_CLIENT_ID,
            "client_secret": settings.GOOGLE_CALENDAR_CLIENT_SECRET,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        })
    else:
        r = await client.post(MS_TOKEN, data={
            "client_id": settings.MICROSOFT_CALENDAR_CLIENT_ID,
            "client_secret": settings.MICROSOFT_CALENDAR_CLIENT_SECRET,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
            "scope": MS_SCOPE,
        })
    r.raise_for_status()
    return r.json()["access_token"]


async def revoke(provider: str, refresh_token: str) -> None:
    """Best effort: Google lets an app give its access back; Outlook access ends when the token lapses."""
    if provider != "google" or not refresh_token:
        return
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            await client.post(GOOGLE_REVOKE, params={"token": refresh_token})
    except Exception:
        pass


# ── The day in the member's own time ──────────────────────────────────────────

def day_window(day: str, tz_name: str = "", tz_offset_minutes: Optional[int] = None):
    """Start and end of the member's local day as UTC datetimes, plus their timezone."""
    zone = None
    if tz_name:
        try:
            zone = ZoneInfo(tz_name)
        except Exception:
            zone = None
    if zone is None:
        # getTimezoneOffset is minutes behind UTC (London summer is -60)
        zone = timezone(timedelta(minutes=-(tz_offset_minutes or 0)))
    d = date.fromisoformat(day)
    start = datetime.combine(d, time.min, tzinfo=zone)
    return start.astimezone(timezone.utc), (start + timedelta(days=1)).astimezone(timezone.utc), zone


def _event(title: str, start: datetime, end: Optional[datetime], all_day: bool, place: str, zone) -> dict:
    return {
        "title": re.sub(r"\s+", " ", title or "Busy").strip()[:80],
        "start": start.astimezone(zone).strftime("%H:%M") if not all_day else "",
        "end": end.astimezone(zone).strftime("%H:%M") if end and not all_day else "",
        "all_day": all_day,
        "place": re.sub(r"\s+", " ", place or "").strip()[:60],
        "_sort": start,
    }


def describe(events: list) -> list[str]:
    """One line per event, e.g. "09:00-10:00 Board meeting (Office)" or "All day: Wedding"."""
    lines = []
    for e in events:
        when = "All day:" if e["all_day"] else (f"{e['start']}-{e['end']}" if e["end"] else e["start"])
        place = f" ({e['place']})" if e["place"] else ""
        lines.append(f"{when} {e['title']}{place}")
    return lines


# ── Google and Outlook ────────────────────────────────────────────────────────

async def _google_events(client, token, start, end, zone) -> list:
    r = await client.get(GOOGLE_EVENTS, headers={"Authorization": f"Bearer {token}"}, params={
        "timeMin": start.isoformat(), "timeMax": end.isoformat(),
        "singleEvents": "true", "orderBy": "startTime", "maxResults": 50,
    })
    r.raise_for_status()
    events = []
    for item in r.json().get("items", []):
        if item.get("status") == "cancelled" or item.get("transparency") == "transparent":
            continue
        s, e = item.get("start", {}), item.get("end", {})
        if "date" in s:
            day = datetime.fromisoformat(s["date"]).replace(tzinfo=zone)
            events.append(_event(item.get("summary"), day, None, True, item.get("location"), zone))
        elif "dateTime" in s:
            events.append(_event(
                item.get("summary"), datetime.fromisoformat(s["dateTime"]),
                datetime.fromisoformat(e["dateTime"]) if e.get("dateTime") else None,
                False, item.get("location"), zone,
            ))
    return events


async def _outlook_events(client, token, start, end, zone) -> list:
    r = await client.get(MS_EVENTS, headers={
        "Authorization": f"Bearer {token}", "Prefer": 'outlook.timezone="UTC"',
    }, params={
        "startDateTime": start.isoformat(), "endDateTime": end.isoformat(),
        "$select": "subject,start,end,isAllDay,location,showAs,isCancelled", "$top": 50,
    })
    r.raise_for_status()
    events = []
    for item in r.json().get("value", []):
        if item.get("isCancelled") or item.get("showAs") == "free":
            continue
        s = datetime.fromisoformat(item["start"]["dateTime"][:19]).replace(tzinfo=timezone.utc)
        e = datetime.fromisoformat(item["end"]["dateTime"][:19]).replace(tzinfo=timezone.utc)
        place = (item.get("location") or {}).get("displayName", "")
        events.append(_event(item.get("subject"), s, e, bool(item.get("isAllDay")), place, zone))
    return events


# ── Calendar links (.ics) ─────────────────────────────────────────────────────

def normalise_link(url: str) -> str:
    url = (url or "").strip()
    if url.lower().startswith("webcal://"):
        url = "https://" + url[len("webcal://"):]
    return url


async def _public_host(host: str) -> bool:
    """True when every address the host resolves to is on the public internet, so a
    pasted link can't make PACK's server reach into a private network."""
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except socket.gaierror:
        return False
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            return False
    return bool(infos)


async def fetch_ics(url: str) -> str:
    """Downloads a calendar link. Raises ValueError with a message the member can act on."""
    url = normalise_link(url)
    parsed = urlparse(url)
    if parsed.scheme not in ("https", "http") or not parsed.hostname:
        raise ValueError("That doesn't look like a calendar link. It should start with https:// or webcal://.")
    if not await _public_host(parsed.hostname):
        raise ValueError("PACK can't reach that link. Copy the calendar's public or secret address again.")
    async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
        r = await client.get(url, headers={"User-Agent": "PACK-calendar/1.0"})
        hops = 0
        while r.is_redirect and hops < 3:
            target = urlparse(str(r.next_request.url))
            if target.scheme not in ("https", "http") or not await _public_host(target.hostname or ""):
                raise ValueError("PACK can't reach that link. Copy the calendar's address again.")
            r = await client.get(str(r.next_request.url), headers={"User-Agent": "PACK-calendar/1.0"})
            hops += 1
        if r.status_code != 200:
            raise ValueError("That calendar link didn't open. Check it's the full private or public address.")
        if len(r.content) > ICS_MAX_BYTES:
            raise ValueError("That calendar is too large to read. Try a link to just one calendar.")
        text = r.text
    if "BEGIN:VCALENDAR" not in text[:2000].upper():
        raise ValueError("That link isn't a calendar. Copy the address that ends in .ics or starts with webcal://.")
    return text


def _unfold(text: str) -> list[str]:
    lines = []
    for raw in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if raw[:1] in (" ", "\t") and lines:
            lines[-1] += raw[1:]
        else:
            lines.append(raw)
    return lines


def _unescape(value: str) -> str:
    return value.replace("\\n", " ").replace("\\N", " ").replace("\\,", ",").replace("\\;", ";").replace("\\\\", "\\")


def _parse_when(params: dict, value: str, fallback_zone):
    """(datetime, all_day) from an ICS DTSTART/DTEND/EXDATE value."""
    value = value.strip()
    if params.get("VALUE") == "DATE" or re.fullmatch(r"\d{8}", value):
        return datetime.strptime(value[:8], "%Y%m%d").replace(tzinfo=fallback_zone), True
    utc = value.endswith("Z")
    moment = datetime.strptime(value.rstrip("Z")[:15], "%Y%m%dT%H%M%S")
    if utc:
        return moment.replace(tzinfo=timezone.utc), False
    zone = fallback_zone
    if params.get("TZID"):
        try:
            zone = ZoneInfo(params["TZID"].strip('"'))
        except Exception:
            zone = fallback_zone
    return moment.replace(tzinfo=zone), False


_DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]


def _occurs_on(rule: dict, first: date, day: date) -> bool:
    """Whether a repeating event (RRULE) has an occurrence on `day`. Covers the
    rules calendars actually produce: daily, weekly by weekday, monthly by date or
    by "2nd Tuesday", yearly, with INTERVAL, UNTIL and COUNT."""
    if day < first:
        return False
    freq = rule.get("FREQ", "")
    interval = max(1, int(rule.get("INTERVAL", "1") or 1))
    if rule.get("UNTIL"):
        until = datetime.strptime(rule["UNTIL"][:8], "%Y%m%d").date()
        if day > until:
            return False
    by_day = [d for d in rule.get("BYDAY", "").split(",") if d]

    def matches(d: date) -> bool:
        if freq == "DAILY":
            return (d - first).days % interval == 0 and (not by_day or _DAYS[d.weekday()] in [x[-2:] for x in by_day])
        if freq == "WEEKLY":
            weeks = ((d - timedelta(days=d.weekday())) - (first - timedelta(days=first.weekday()))).days // 7
            days = [x[-2:] for x in by_day] or [_DAYS[first.weekday()]]
            return weeks % interval == 0 and _DAYS[d.weekday()] in days
        if freq == "MONTHLY":
            months = (d.year - first.year) * 12 + d.month - first.month
            if months % interval:
                return False
            if rule.get("BYMONTHDAY"):
                return str(d.day) in rule["BYMONTHDAY"].split(",")
            if by_day:
                for spec in by_day:
                    m = re.fullmatch(r"([+-]?\d)?(MO|TU|WE|TH|FR|SA|SU)", spec)
                    if not m or _DAYS[d.weekday()] != m.group(2):
                        continue
                    n = int(m.group(1) or 0)
                    if n == 0:
                        return True
                    nth = (d.day - 1) // 7 + 1
                    from_end = -(((date(d.year + d.month // 12, d.month % 12 + 1, 1) - timedelta(days=1)).day - d.day) // 7 + 1)
                    if n == nth or n == from_end:
                        return True
                return False
            return d.day == first.day
        if freq == "YEARLY":
            return (d.year - first.year) % interval == 0 and (d.month, d.day) == (first.month, first.day)
        return False

    if not matches(day):
        return False
    if rule.get("COUNT"):
        count = int(rule["COUNT"])
        seen, d = 0, first
        while d <= day and seen <= count:
            if matches(d):
                seen += 1
            d += timedelta(days=1)
        return seen <= count
    return True


def ics_events(text: str, start: datetime, end: datetime, zone) -> list:
    """The events in a calendar file that fall within [start, end)."""
    blocks, current = [], None
    for line in _unfold(text):
        upper = line.upper()
        if upper == "BEGIN:VEVENT":
            current = []
        elif upper == "END:VEVENT" and current is not None:
            blocks.append(current)
            current = None
        elif current is not None and ":" in line:
            current.append(line)

    local_day = start.astimezone(zone).date()
    overrides, events = set(), []
    parsed = []
    for block in blocks:
        props: dict = {}
        exdates = []
        for line in block:
            head, _, value = line.partition(":")
            name, *param_parts = head.split(";")
            params = dict(p.split("=", 1) for p in param_parts if "=" in p)
            name = name.upper()
            if name == "EXDATE":
                exdates += [(params, v) for v in value.split(",")]
            else:
                props.setdefault(name, (params, value))
        if "DTSTART" not in props:
            continue
        if props.get("STATUS", ({}, ""))[1].upper() == "CANCELLED" or props.get("TRANSP", ({}, ""))[1].upper() == "TRANSPARENT":
            continue
        parsed.append((props, exdates))
        if "RECURRENCE-ID" in props:
            when, _ = _parse_when(*props["RECURRENCE-ID"], zone)
            overrides.add((props.get("UID", ({}, ""))[1], when.astimezone(zone).date()))

    for props, exdates in parsed:
        try:
            first, all_day = _parse_when(*props["DTSTART"], zone)
            last = _parse_when(*props["DTEND"], zone)[0] if "DTEND" in props else None
            duration = (last - first) if last else timedelta(hours=0 if all_day else 1)
            title = _unescape(props.get("SUMMARY", ({}, "Busy"))[1])
            place = _unescape(props.get("LOCATION", ({}, ""))[1])
            uid = props.get("UID", ({}, ""))[1]
            if "RRULE" in props and "RECURRENCE-ID" not in props:
                rule = dict(p.split("=", 1) for p in props["RRULE"][1].split(";") if "=" in p)
                first_local = first.astimezone(zone) if not all_day else first
                if not _occurs_on(rule, first_local.date(), local_day) or (uid, local_day) in overrides:
                    continue
                if any(_parse_when(p, v, zone)[0].astimezone(zone).date() == local_day for p, v in exdates):
                    continue
                occurrence = datetime.combine(local_day, first_local.timetz()) if not all_day else datetime.combine(local_day, time.min, tzinfo=zone)
                if occurrence.tzinfo is None:
                    occurrence = occurrence.replace(tzinfo=zone)
                events.append(_event(title, occurrence, occurrence + duration, all_day, place, zone))
            else:
                finish = first + duration
                if all_day:
                    if first.date() <= local_day < max(finish.date(), first.date() + timedelta(days=1)):
                        events.append(_event(title, first, None, True, place, zone))
                elif first < end and finish > start:
                    events.append(_event(title, first, finish, False, place, zone))
        except Exception:
            continue  # one odd event never stops the rest being read
    return events


# ── Reading a day ─────────────────────────────────────────────────────────────

async def events_for_day(user, day: str, tz_name: str = "", tz_offset_minutes: Optional[int] = None) -> list[str]:
    """The member's events for their local day as short lines for the stylist, or []
    when no calendar is connected or it can't be read (styling then uses the weather)."""
    link = getattr(user, "calendar", None)
    if not link or not link.provider:
        return []
    secret = unseal(link.secret)
    if not secret:
        return []
    start, end, zone = day_window(day, tz_name, tz_offset_minutes)
    try:
        if link.provider == "ics":
            events = ics_events(await fetch_ics(secret), start, end, zone)
        else:
            async with httpx.AsyncClient(timeout=10.0) as client:
                token = await _access_token(client, link.provider, secret)
                reader = _google_events if link.provider == "google" else _outlook_events
                events = await reader(client, token, start, end, zone)
        if link.last_error:
            link.last_error = ""
            await user.save()
    except Exception as e:
        logger.warning("Calendar read failed for %s (%s): %s", user.id, link.provider, e)
        if not link.last_error:
            link.last_error = "PACK couldn't read your calendar. Reconnect it in Settings."
            await user.save()
        return []
    events.sort(key=lambda e: (not e["all_day"], e["_sort"]))
    return describe(events[:MAX_EVENTS])
