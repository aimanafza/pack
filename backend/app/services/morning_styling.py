"""Styles each member's day just after their own midnight, so Plan opens with today's
look already there instead of styling it while they wait.

Only members seen in the last week, whose timezone is known, with enough pieces to
style from. Each day is claimed in the database before styling, so it happens once
even if the API runs on more than one machine. A day the member already has a look
for is left alone.
"""
import asyncio
import logging
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

logger = logging.getLogger(__name__)

CHECK_EVERY_SECONDS = 10 * 60
ACTIVE_WITHIN = timedelta(days=7)
AT_ONCE = 3


def local_now(tz_name: str, tz_offset: Optional[int]) -> Optional[datetime]:
    if tz_name:
        try:
            return datetime.now(ZoneInfo(tz_name))
        except Exception:
            pass
    if tz_offset is None:
        return None
    return datetime.now(timezone(timedelta(minutes=-tz_offset)))


async def _occasion(user, day: str) -> str:
    """The same guess Plan makes: a trip day is travel, weekends are weekend, otherwise
    office for people who dress for work."""
    from app.models.trip import Trip
    d = date.fromisoformat(day)
    trip = await Trip.find_one(Trip.user_id == user.id, Trip.start_date <= d, Trip.end_date >= d)
    if trip:
        return "travel"
    if d.weekday() >= 5:
        return "weekend"
    dresses_for = (user.preferences.dresses_for if user.preferences else None) or []
    return "office" if "Work" in dresses_for else "everyday"


async def _claim(user_id, day: str) -> bool:
    from app.models.user import User
    result = await User.get_motor_collection().update_one(
        {"_id": user_id, "daily_styling_prefs.prestyled_for": {"$ne": day}},
        {"$set": {"daily_styling_prefs.prestyled_for": day}},
    )
    return result.modified_count == 1


async def style_morning(user) -> None:
    from app.api.routes.daily import GenerateRequest, prestyle_day
    prefs = user.daily_styling_prefs
    now = local_now(prefs.tz, prefs.tz_offset)
    if not now:
        return
    day = now.date().isoformat()
    if prefs.prestyled_for == day or not await _claim(user.id, day):
        return
    body = GenerateRequest(
        occasion=await _occasion(user, day), date=day, is_today=True, auto=True, prestyle=True,
        lat=prefs.lat, lon=prefs.lon, tz=prefs.tz or None, tz_offset=prefs.tz_offset,
    )
    await prestyle_day(user, body)


async def run_once() -> None:
    from app.models.user import User
    since = datetime.utcnow() - ACTIVE_WITHIN
    users = await User.find({"daily_styling_prefs.last_seen": {"$gte": since}}).to_list()
    gate = asyncio.Semaphore(AT_ONCE)

    async def one(user):
        async with gate:
            try:
                await style_morning(user)
            except Exception:
                logger.exception("Morning styling failed for %s", user.id)

    await asyncio.gather(*(one(u) for u in users))


async def morning_loop() -> None:
    """Runs for the life of the API process, on the deployed server only: a copy
    running on someone's laptop against the live database must not style members' days."""
    from app.core.config import settings
    if any(host in settings.BACKEND_URL for host in ("localhost", "127.0.0.1")):
        logger.info("Morning styling is off on a local server")
        return
    await asyncio.sleep(30)  # let startup finish first
    while True:
        try:
            await run_once()
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Morning styling round failed")
        await asyncio.sleep(CHECK_EVERY_SECONDS)
