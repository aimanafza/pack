import logging
import asyncio

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, date, timedelta
from slowapi import Limiter
from slowapi.util import get_remote_address
from beanie import PydanticObjectId

from app.api.deps import get_current_user
from app.models.user import User
from app.models.item import WardrobeItem
from app.models.daily import DailyLook, DailyOutfit, TweakMessage, WornHistoryEntry
from app.services.calendar_service import events_for_day
from app.services.weather_service import get_current_weather, get_forecast
from app.services.claude_service import generate_daily_outfits, maybe_start_carpet, refine_daily_outfit
from app.api.errors import friendly_error

limiter = Limiter(key_func=get_remote_address)

router = APIRouter()
logger = logging.getLogger(__name__)


class AnchorItemBody(BaseModel):
    item_id: str
    name: str = ""


class GenerateRequest(BaseModel):
    # Plan styles a ready look without asking first, so occasion and mood are optional
    occasion: str = "everyday"
    mood: Optional[str] = None
    vibe: Optional[str] = None
    context_note: Optional[str] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    # The member's timezone, so their calendar is read for their own day
    tz: Optional[str] = None
    tz_offset: Optional[int] = None  # minutes behind UTC, from the browser
    # Styled overnight: the day's forecast is used, not the weather at midnight
    prestyle: bool = False
    anchor_items: List[AnchorItemBody] = []
    inspiration_image_urls: List[str] = []
    # The member's local date (YYYY-MM-DD) and whether it is their today. The server
    # runs on UTC, so the browser's date is the one that matches the member's day.
    date: Optional[str] = None
    is_today: bool = True
    # True when Plan styles the day on its own; reuses an existing or in-progress look
    auto: bool = False


def _valid_day(value: Optional[str], past_days: int = 1, future_days: int = 31) -> str:
    """The requested day, or the server's today. Looks can be planned about a month ahead;
    reading reaches further back so the calendar can show what was worn."""
    if not value:
        return str(date.today())
    try:
        day = date.fromisoformat(value)
    except ValueError:
        raise HTTPException(status_code=400, detail="Use a date like 2026-11-21.")
    if not (date.today() - timedelta(days=past_days) <= day <= date.today() + timedelta(days=future_days)):
        raise HTTPException(status_code=400, detail="PACK plans looks up to a month ahead.")
    return day.isoformat()


def _summary(temp_c, condition: str) -> str:
    return f"{temp_c}°C · {condition}"


class ChooseRequest(BaseModel):
    outfit_index: int


def _repair_ids(ids: list, names: list, by_id: dict) -> list:
    """The stylist copies 24-character ids and sometimes slips a character near the end.
    Map each id to a real wardrobe piece: exact, else the one id a character or two away,
    else the piece with the same name. Anything still unknown is dropped."""
    by_name = {}
    for iid, item in by_id.items():
        by_name.setdefault((item.name if hasattr(item, "name") else item["name"]).strip().lower(), iid)
    fixed = []
    for n, raw in enumerate(ids or []):
        raw = str(raw)
        name = (names[n] if n < len(names) else "").strip().lower()
        if raw in by_id:
            # A real id whose piece has a different name is a mix-up; trust the name
            real = by_id[raw]
            real_name = (real.name if hasattr(real, "name") else real["name"]).strip().lower()
            if name and name != real_name and name in by_name:
                fixed.append(by_name[name])
            else:
                fixed.append(raw)
            continue
        near = [k for k in by_id if len(k) == len(raw) and sum(a != b for a, b in zip(k, raw)) <= 2]
        if len(near) == 1:
            fixed.append(near[0])
            continue
        if name in by_name:
            fixed.append(by_name[name])
    return list(dict.fromkeys(fixed))


# The least a wardrobe needs before PACK styles a day; the Plan page shows the same
# numbers (frontend/src/utils/wardrobeReady.js). A dress counts as a top and a bottom.
STYLING_MINIMUM = {"top": 4, "bottom": 2, "shoes": 1}


def wardrobe_shortfall(items) -> dict:
    counts = {"top": 0, "bottom": 0, "shoes": 0}
    for item in items:
        category = (item.category or "").lower()
        if category == "dress":
            counts["top"] += 1
            counts["bottom"] += 1
        elif category in counts:
            counts[category] += 1
    return {c: n - counts[c] for c, n in STYLING_MINIMUM.items() if counts[c] < n}


def shortfall_text(short: dict) -> str:
    words = {
        "top": lambda n: f"{n} more {'top' if n == 1 else 'tops'}",
        "bottom": lambda n: f"{n} more {'bottom' if n == 1 else 'bottoms'}",
        "shoes": lambda n: f"{n} more {'pair' if n == 1 else 'pairs'} of shoes",
    }
    parts = [words[c](n) for c, n in short.items()]
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


async def remember_whereabouts(user: User, tz: Optional[str], tz_offset: Optional[int],
                               lat: Optional[float] = None, lon: Optional[float] = None) -> None:
    """Keeps the member's timezone, rough location and last visit, so tomorrow's look can be
    styled at their own midnight. Written at most every 10 minutes unless something changed."""
    prefs = user.daily_styling_prefs
    changed = (tz and tz != prefs.tz) or (tz_offset is not None and tz_offset != prefs.tz_offset) or (
        lat is not None and lon is not None and (round(lat, 2), round(lon, 2)) != (
            round(prefs.lat or 0, 2), round(prefs.lon or 0, 2)))
    stale = not prefs.last_seen or datetime.utcnow() - prefs.last_seen > timedelta(minutes=10)
    if not (changed or stale):
        return
    if tz:
        prefs.tz = tz[:64]
    if tz_offset is not None:
        prefs.tz_offset = tz_offset
    if lat is not None and lon is not None and user.location_on:
        prefs.lat, prefs.lon = round(lat, 2), round(lon, 2)
    prefs.last_seen = datetime.utcnow()
    await user.set({"daily_styling_prefs": prefs.model_dump()})


async def _style_look(body: "GenerateRequest", current_user: User) -> DailyLook:
    """Style a day: one stylist call, saved as a new look for that date."""
    if not body.prestyle:
        await remember_whereabouts(current_user, body.tz, body.tz_offset, body.lat, body.lon)
    # Fetch wardrobe
    wardrobe = await WardrobeItem.find(WardrobeItem.user_id == current_user.id).to_list()
    wardrobe_list = [
        {
            "id": str(item.id),
            "name": item.name,
            "category": item.category,
            "color": item.color if isinstance(item.color, list) else [item.color],
            "fabric": item.fabric,
            "formality": item.formality,
            "occasions": item.occasions,
            "season": item.season,
            "image_url": item.image_url,
            "notes": item.notes,
        }
        for item in wardrobe
    ]

    # Weather: current conditions for today, the forecast for a later day, nothing when
    # the member hasn't shared a location (PACK doesn't guess the weather)
    look_date = _valid_day(body.date)
    weather = {}
    weather_summary = ""
    location = ""
    if not current_user.location_on:  # turned off in Settings
        body.lat = body.lon = None
    if body.lat is not None and body.lon is not None:
        if body.is_today and not body.prestyle:
            current = await get_current_weather(body.lat, body.lon)
            if current.get("ok"):
                weather = current
                weather_summary = _summary(current["temp_c"], current["condition"])
                location = current.get("city", "")
        else:
            forecast = await get_forecast(body.lat, body.lon)
            day = next((d for d in forecast["days"] if d["date"] == look_date), None)
            location = forecast["city"]
            if day:
                weather = {"temp_c": day["high_c"], "feels_like_c": day["low_c"],
                           "condition": day["condition"], "rain_chance": day["rain_chance"]}
                weather_summary = _summary(day["high_c"], day["condition"])

    # Their calendar, when connected: the day's events shape the look alongside the weather
    calendar_events = await events_for_day(current_user, look_date, body.tz or "", body.tz_offset)

    # Worn history (last 30 entries)
    worn_history = [
        {
            "date": e.date,
            "look_id": e.look_id,
            "occasion": e.occasion,
            "vibe": e.vibe,
            "item_ids": e.item_ids,
            "weather_summary": e.weather_summary,
        }
        for e in (current_user.worn_history or [])[-30:]
    ]

    style_insights = {}
    if current_user.style_insights:
        si = current_user.style_insights
        style_insights = {
            "underused_item_ids": si.underused_item_ids,
            "skip_pattern_item_ids": si.skip_pattern_item_ids,
            "occasion_preferences": si.occasion_preferences,
            "vibe_correlations": si.vibe_correlations,
            "wear_frequency": si.wear_frequency,
        }

    context = {
        "occasion": body.occasion,
        "mood": body.mood,
        "vibe": body.vibe,
        "context_note": body.context_note,
        "weather": weather,
        "calendar": calendar_events,
        "day_label": "today" if body.is_today else date.fromisoformat(look_date).strftime("%A, %d %B"),
    }

    anchor_items = [{"item_id": a.item_id, "name": a.name} for a in body.anchor_items]

    preferences = current_user.preferences.model_dump() if current_user.preferences else {}
    style_dna = current_user.style_dna.model_dump() if current_user.style_dna else None

    try:
        result = await generate_daily_outfits(
            wardrobe=wardrobe_list,
            worn_history=worn_history,
            style_insights=style_insights,
            context=context,
            anchor_items=anchor_items,
            inspiration_image_urls=body.inspiration_image_urls,
            preferences=preferences,
            style_dna=style_dna,
        )
    except Exception as e:
        raise friendly_error("Daily look", "Your stylist couldn't put today's look together just now. Try again in a minute.") from e

    raw_outfits = result.get("outfits", [])
    by_id = {str(item.id): item for item in wardrobe}
    daily_outfits = []
    for o in raw_outfits:
        ids = _repair_ids(o.get("item_ids", []), o.get("item_names", []), by_id)
        if not ids:
            continue
        daily_outfits.append(
            DailyOutfit(
                outfit_index=len(daily_outfits),
                item_ids=ids,
                item_names=[by_id[i].name for i in ids],
                item_image_urls=[by_id[i].image_url or "" for i in ids],
                claude_note=o.get("claude_note", ""),
                occasion_tags=o.get("occasion_tags", []),
            )
        )

    look = DailyLook(
        user_id=current_user.id,
        date=look_date,
        occasion=body.occasion,
        mood=body.mood,
        vibe=body.vibe,
        weather_summary=weather_summary,
        location=location,
        calendar_events=calendar_events,
        generated_outfits=daily_outfits,
        status="generated",
        created_at=datetime.utcnow(),
    )
    await look.insert()
    return look


# Days being styled right now, so a second request for the same day waits for the first
# instead of paying for another stylist call: (user id, date) -> task
_styling_now: dict = {}


async def prestyle_day(user: User, body: "GenerateRequest") -> Optional[DailyLook]:
    """Styles a member's day overnight, unless it already has a look or there aren't
    enough pieces to style from. Shares the in-progress guard with Plan, so opening Plan
    while this runs waits for it instead of paying twice."""
    look_date = _valid_day(body.date)
    existing = await DailyLook.find_one(DailyLook.user_id == user.id, DailyLook.date == look_date)
    if existing:
        return None
    wardrobe = await WardrobeItem.find(WardrobeItem.user_id == user.id).to_list()
    if wardrobe_shortfall(wardrobe):
        return None
    key = (str(user.id), look_date)
    task = _styling_now.get(key)
    if task is None:
        task = asyncio.create_task(_style_look(body, user))
        _styling_now[key] = task
        task.add_done_callback(lambda done, k=key: _styling_now.pop(k, None) if _styling_now.get(k) is done else None)
    look = await asyncio.shield(task)
    logger.info("Styled %s's %s overnight", user.id, look_date)
    return look


@router.post("/generate")
@limiter.limit("10/minute")
async def generate_look(
    request: Request,
    body: GenerateRequest,
    current_user: User = Depends(get_current_user),
):
    """Style a day. With `auto` (Plan opening), a day that already has a look gets that
    look back at no cost, and a day being styled right now waits for that result.
    Without it (Show another, Restyle, Plan +) a fresh set is styled."""
    look_date = _valid_day(body.date)
    key = (str(current_user.id), look_date)

    if body.auto:
        existing = await DailyLook.find(
            DailyLook.user_id == current_user.id, DailyLook.date == look_date,
        ).sort(-DailyLook.created_at).first_or_none()
        if existing:
            return {"success": True, "data": _look_out(existing), "message": ""}

    # Too few pieces to style from: refuse before the stylist is asked, so nothing is spent
    wardrobe = await WardrobeItem.find(WardrobeItem.user_id == current_user.id).to_list()
    short = wardrobe_shortfall(wardrobe)
    if short:
        raise HTTPException(
            status_code=422,
            detail=f"Add {shortfall_text(short)} first, so PACK has enough to style a day.",
        )

    task = _styling_now.get(key)
    if task is None or not body.auto:
        task = asyncio.create_task(_style_look(body, current_user))
        _styling_now[key] = task
        task.add_done_callback(lambda done, k=key: _styling_now.pop(k, None) if _styling_now.get(k) is done else None)
    # Shielded so a closed tab doesn't throw away a look that is already being paid for
    look = await asyncio.shield(task)
    return {"success": True, "data": _look_out(look), "message": ""}


@router.post("/{look_id}/choose")
async def choose_outfit(
    look_id: str,
    body: ChooseRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
):
    look = await DailyLook.get(look_id)
    if not look:
        raise HTTPException(status_code=404, detail="Look not found")
    if str(look.user_id) != str(current_user.id):
        raise HTTPException(status_code=403, detail="Not your look")

    if body.outfit_index < 0 or body.outfit_index >= len(look.generated_outfits):
        raise HTTPException(status_code=400, detail="Invalid outfit index")

    chosen = look.generated_outfits[body.outfit_index]
    look.chosen_outfit_index = body.outfit_index
    look.chosen_item_ids = chosen.item_ids
    look.status = "chosen"
    await look.save()

    # Picking a look for a later day plans it. Only a day that has come counts as worn,
    # and choosing again replaces that day's entry instead of adding another.
    if look.date <= str(date.today() + timedelta(days=1)):
        entry = WornHistoryEntry(
            date=look.date,
            look_id=str(look.id),
            occasion=look.occasion,
            vibe=look.vibe,
            item_ids=chosen.item_ids,
            weather_summary=look.weather_summary,
        )
        history = [e for e in (current_user.worn_history or []) if e.date != look.date]
        history.append(entry)
        current_user.worn_history = history[-90:]  # keep the last 90 entries
        await current_user.save()

    # A chosen look can be the one that makes a new dashboard picture. Never let that
    # check get in the way of choosing.
    try:
        await maybe_start_carpet(current_user, background_tasks)
    except Exception:
        pass

    return {"success": True, "data": _look_out(look), "message": ""}


@router.get("/history")
async def get_history(
    limit: int = 20,
    offset: int = 0,
    current_user: User = Depends(get_current_user),
):
    looks = (
        await DailyLook.find(DailyLook.user_id == current_user.id)
        .sort(-DailyLook.created_at)
        .skip(offset)
        .limit(limit)
        .to_list()
    )
    return {"success": True, "data": [l.model_dump() for l in looks], "message": ""}


def _look_out(look: DailyLook) -> dict:
    return {**look.model_dump(), "id": str(look.id), "look_id": str(look.id), "user_id": str(look.user_id)}


@router.get("/today")
async def get_today(date_: Optional[str] = Query(None, alias="date"), current_user: User = Depends(get_current_user)):
    """The latest look for the member's today (pass their local date). Showing another
    after the third option styles a fresh set, so the newest one wins."""
    look = await DailyLook.find(
        DailyLook.user_id == current_user.id,
        DailyLook.date == _valid_day(date_),
    ).sort(-DailyLook.created_at).first_or_none()
    return {"success": True, "data": _look_out(look) if look else None, "message": ""}


@router.get("/days")
async def get_days(start: Optional[str] = None, days: int = 7, tz: Optional[str] = None,
                   tz_offset: Optional[int] = None, current_user: User = Depends(get_current_user)):
    """The latest look for each day from `start` (up to six weeks), for the Plan calendar."""
    await remember_whereabouts(current_user, tz, tz_offset)
    first = date.fromisoformat(_valid_day(start, past_days=62, future_days=31))
    dates = [(first + timedelta(days=i)).isoformat() for i in range(max(1, min(days, 42)))]
    looks = await DailyLook.find(
        DailyLook.user_id == current_user.id, {"date": {"$in": dates}},
    ).sort(-DailyLook.created_at).to_list()
    latest: dict = {}
    for look in looks:
        latest.setdefault(look.date, look)
    return {"success": True, "data": {d: _look_out(latest[d]) for d in dates if d in latest}, "message": ""}


@router.get("/insights")
async def get_insights(current_user: User = Depends(get_current_user)):
    insights = current_user.style_insights
    return {
        "success": True,
        "data": insights.model_dump() if insights else {},
        "message": "",
    }


# ── Tweaking a look: swap pieces by hand, or tell PACK what to change ────────────

SLOT_CATEGORIES = {"outerwear": "outerwear", "top": "top", "dress": "dress", "bottom": "bottom", "shoes": "shoes"}
NEUTRALS = {"black", "white", "grey", "gray", "cream", "ivory", "beige", "navy", "brown", "camel", "tan", "charcoal"}


class OutfitEdit(BaseModel):
    item_ids: List[str]


class BoardLayout(BaseModel):
    board: dict = {}


class RefineRequest(BaseModel):
    message: str
    outfit_index: int = 0
    inspiration_image_urls: List[str] = []


async def _own_look(look_id: str, user: User) -> DailyLook:
    look = await DailyLook.get(look_id) if PydanticObjectId.is_valid(look_id) else None
    if not look or str(look.user_id) != str(user.id):
        raise HTTPException(status_code=404, detail="That look isn't in your plan anymore. Head back to Plan for today's.")
    return look


def _outfit_at(look: DailyLook, index: int) -> DailyOutfit:
    if not 0 <= index < len(look.generated_outfits):
        raise HTTPException(status_code=400, detail="That option doesn't exist for this day.")
    return look.generated_outfits[index]


def _colours(item: WardrobeItem) -> set:
    return _as_set(item.color)


def _as_set(value) -> set:
    """Wardrobe fields arrive as a string or a list depending on when the piece was added."""
    values = value if isinstance(value, list) else [value]
    return {str(v).lower().strip() for v in values if v}


def _season_now(day: str) -> str:
    month = int(day[5:7])
    return {12: "winter", 1: "winter", 2: "winter", 3: "spring", 4: "spring", 5: "spring",
            6: "summer", 7: "summer", 8: "summer"}.get(month, "fall")


def _recently_worn(user: User, days: int = 5) -> set:
    cutoff = str(date.today() - timedelta(days=days))
    return {i for e in (user.worn_history or []) if e.date >= cutoff for i in e.item_ids}


def _set_items(outfit: DailyOutfit, items: list) -> None:
    outfit.item_ids = [str(i.id) for i in items]
    outfit.item_names = [i.name for i in items]
    outfit.item_image_urls = [i.image_url or "" for i in items]


@router.get("/{look_id}/alternatives")
async def get_alternatives(
    look_id: str, slot: str, outfit_index: int = 0, current_user: User = Depends(get_current_user),
):
    """Up to two wardrobe pieces for one slot that work with the rest of the outfit.
    Rule-based (colour, formality, season, occasion, not worn lately), so it is instant
    and free; Tell PACK is there for anything subtler."""
    category = SLOT_CATEGORIES.get(slot)
    if not category:
        raise HTTPException(status_code=400, detail="Pick outerwear, top, dress, bottom or shoes.")
    look = await _own_look(look_id, current_user)
    outfit = _outfit_at(look, outfit_index)

    wardrobe = await WardrobeItem.find(WardrobeItem.user_id == current_user.id).to_list()
    by_id = {str(i.id): i for i in wardrobe}
    current = [by_id[i] for i in outfit.item_ids if i in by_id]
    rest = [i for i in current if i.category != category]
    in_slot = {str(i.id) for i in current if i.category == category}

    rest_colours = set().union(*(_colours(i) for i in rest)) if rest else set()
    rest_formality = set().union(*(_as_set(i.formality) for i in rest)) if rest else set()
    season = _season_now(look.date)
    worn = _recently_worn(current_user)

    def score(item: WardrobeItem) -> float:
        colours = _colours(item)
        points = 2 * len(colours & rest_colours) + (1 if colours & NEUTRALS else 0)
        if _as_set(item.formality) & rest_formality:
            points += 2
        if {season, "all"} & _as_set(item.season):
            points += 2
        if look.occasion and any(look.occasion in o for o in _as_set(item.occasions)):
            points += 1
        if str(item.id) in worn:
            points -= 3
        return points

    candidates = [i for i in wardrobe if i.category == category and str(i.id) not in in_slot]
    best = sorted(candidates, key=score, reverse=True)[:2]
    return {"success": True, "data": [
        {"id": str(i.id), "name": i.name, "category": i.category, "image_url": i.image_url or ""} for i in best
    ], "message": ""}


@router.patch("/{look_id}/outfits/{outfit_index}")
async def edit_outfit(
    look_id: str, outfit_index: int, body: OutfitEdit, current_user: User = Depends(get_current_user),
):
    """Save an outfit the member changed by hand."""
    look = await _own_look(look_id, current_user)
    outfit = _outfit_at(look, outfit_index)
    ids = [i for i in dict.fromkeys(body.item_ids) if PydanticObjectId.is_valid(i)]
    items = await WardrobeItem.find(
        {"_id": {"$in": [PydanticObjectId(i) for i in ids]}, "user_id": current_user.id},
    ).to_list()
    by_id = {str(i.id): i for i in items}
    if not items:
        raise HTTPException(status_code=400, detail="Keep at least one piece in the look.")
    _set_items(outfit, [by_id[i] for i in ids if i in by_id])
    outfit.edited = True
    outfit.claude_note = ""  # the stylist's note described the old pieces
    if look.status == "chosen" and look.chosen_outfit_index == outfit_index:
        look.chosen_item_ids = outfit.item_ids
    await look.save()
    return {"success": True, "data": _look_out(look), "message": "Saved"}


@router.put("/{look_id}/outfits/{outfit_index}/board")
async def save_board(
    look_id: str, outfit_index: int, body: BoardLayout, current_user: User = Depends(get_current_user),
):
    """Save where the member moved each piece on the moodboard. Positions are kept as
    numbers between 0 and 100 (% of the board) so the board looks the same at any size."""
    look = await _own_look(look_id, current_user)
    outfit = _outfit_at(look, outfit_index)
    clean = {}
    for item_id, spot in (body.board or {}).items():
        if item_id not in outfit.item_ids or not isinstance(spot, dict):
            continue
        try:
            clean[item_id] = {k: max(0.0, min(100.0, float(spot[k]))) for k in ("x", "y", "w", "h")}
            clean[item_id]["z"] = int(spot.get("z", 1))
        except (KeyError, TypeError, ValueError):
            continue
    outfit.board = clean
    await look.save()
    return {"success": True, "data": _look_out(look), "message": "Saved"}


@router.post("/{look_id}/refine")
@limiter.limit("20/minute")
async def refine_outfit(
    request: Request, look_id: str, body: RefineRequest, current_user: User = Depends(get_current_user),
):
    """One Tell PACK turn: apply the member's instruction to an outfit, save it, and
    return the updated look with PACK's short reply."""
    message = body.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Tell PACK what to change.")
    look = await _own_look(look_id, current_user)
    outfit = _outfit_at(look, body.outfit_index)

    wardrobe = await WardrobeItem.find(WardrobeItem.user_id == current_user.id).to_list()
    by_id = {str(i.id): i for i in wardrobe}
    wardrobe_list = [{
        "id": str(i.id), "name": i.name, "category": i.category, "color": i.color,
        "fabric": i.fabric, "formality": i.formality,
    } for i in wardrobe]
    current_items = [
        {"id": iid, "name": by_id[iid].name if iid in by_id else name,
         "category": by_id[iid].category if iid in by_id else ""}
        for iid, name in zip(outfit.item_ids, outfit.item_names + [""] * len(outfit.item_ids))
    ]
    history = [m.model_dump() for m in look.tweak_chat if m.outfit_index == body.outfit_index]
    day_label = "today" if look.date == str(date.today()) else date.fromisoformat(look.date).strftime("%A, %d %B")

    try:
        result = await refine_daily_outfit(
            current_items=current_items,
            wardrobe=wardrobe_list,
            message=message,
            history=history,
            weather_summary=look.weather_summary,
            occasion=look.occasion,
            day_label=day_label,
            preferences=current_user.preferences.model_dump() if current_user.preferences else {},
            recently_worn_ids=_recently_worn(current_user),
            inspiration_image_urls=body.inspiration_image_urls[:3],
        )
    except Exception:
        raise HTTPException(status_code=502, detail="PACK couldn't change the look just now. Try again in a moment.")

    # Only pieces really in the wardrobe make it into the look
    new_ids = [i for i in dict.fromkeys(result.get("item_ids") or []) if i in by_id]
    reply = (result.get("reply") or "").replace("\u2014", ",").strip()
    if new_ids:
        _set_items(outfit, [by_id[i] for i in new_ids])
        outfit.edited = True
        outfit.claude_note = (result.get("claude_note") or "").replace("\u2014", ",").strip()
        if look.status == "chosen" and look.chosen_outfit_index == body.outfit_index:
            look.chosen_item_ids = outfit.item_ids
    else:
        reply = reply or "I couldn't make that work with your wardrobe. Try saying it another way."

    look.tweak_chat.append(TweakMessage(role="member", text=message, outfit_index=body.outfit_index,
                                        image_urls=body.inspiration_image_urls[:3]))
    look.tweak_chat.append(TweakMessage(role="pack", text=reply, outfit_index=body.outfit_index))
    await look.save()
    return {"success": True, "data": {"look": _look_out(look), "reply": reply, "changed": bool(new_ids)}, "message": ""}
