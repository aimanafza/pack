"""Monthly upload allowance: reserve a slot before doing the costly work, give it back
if the work fails. Reserving is one atomic database update, so two uploads at once
can never both take the last slot."""

from datetime import datetime
from typing import Literal

from pymongo.errors import DuplicateKeyError

from app.core.plans import TESTING_WARDROBE_MAX, limits_for
from app.models.upload_usage import UploadUsage

Kind = Literal["items_added", "photos_read", "studio_shots"]
_LIMIT_KEY = {
    "items_added": "items_per_month",
    "photos_read": "photo_reads_per_month",
    "studio_shots": "studio_shots_per_month",
}


def current_month(now: datetime = None) -> str:
    return (now or datetime.utcnow()).strftime("%Y-%m")


def next_reset(now: datetime = None) -> datetime:
    now = now or datetime.utcnow()
    return datetime(now.year + 1, 1, 1) if now.month == 12 else datetime(now.year, now.month + 1, 1)


def reset_label(now: datetime = None) -> str:
    """'November 1': how the reset date reads in messages."""
    reset = next_reset(now)
    return f"{reset.strftime('%B')} {reset.day}"


async def _ensure_row(user_id, month: str) -> None:
    try:
        await UploadUsage.get_motor_collection().update_one(
            {"user_id": user_id, "month": month},
            {"$setOnInsert": {"items_added": 0, "photos_read": 0}},
            upsert=True,
        )
    except DuplicateKeyError:
        pass  # another request created it a moment ago


async def reserve(user, kind: Kind, count: int = 1) -> bool:
    """Take `count` slots if they're all available. False means the user is at the limit."""
    limit = limits_for(user)[_LIMIT_KEY[kind]]
    if count > limit:
        return False
    month = current_month()
    await _ensure_row(user.id, month)
    result = await UploadUsage.get_motor_collection().update_one(
        {"user_id": user.id, "month": month, kind: {"$lte": limit - count}},
        {"$inc": {kind: count}},
    )
    return result.modified_count == 1


async def release(user, kind: Kind, count: int = 1) -> None:
    """Give back slots for work that didn't happen (a failed upload or read)."""
    await UploadUsage.get_motor_collection().update_one(
        {"user_id": user.id, "month": current_month(), kind: {"$gte": count}},
        {"$inc": {kind: -count}},
    )


async def summary(user) -> dict:
    limits = limits_for(user)
    row = await UploadUsage.find_one(UploadUsage.user_id == user.id, UploadUsage.month == current_month())
    items_used = row.items_added if row else 0
    reads_used = row.photos_read if row else 0
    shots_used = row.studio_shots if row else 0
    items_left = max(0, limits["items_per_month"] - items_used)
    reads_left = max(0, limits["photo_reads_per_month"] - reads_used)
    return {
        "items": {"used": items_used, "limit": limits["items_per_month"], "left": items_left},
        "photo_reads": {"used": reads_used, "limit": limits["photo_reads_per_month"], "left": reads_left},
        "studio_shots": {
            "used": shots_used,
            "limit": limits["studio_shots_per_month"],
            "left": max(0, limits["studio_shots_per_month"] - shots_used),
        },
        # Photos one bulk upload can take: the batch size, or the autofill reads left if fewer.
        # The item limit applies later, when reviewed pieces are added to the wardrobe.
        "batch_max": min(limits["photos_per_batch"], reads_left),
        "photos_per_batch": limits["photos_per_batch"],
        "wardrobe": {"max": wardrobe_max(user), "count": await wardrobe_count(user)},
        "resets_on": next_reset().date().isoformat(),
        "resets_label": reset_label(),
    }


def items_limit_message(user) -> str:
    limit = limits_for(user)["items_per_month"]
    return f"You've added {limit} new items this month. You can add more on {reset_label()}."


def wardrobe_max(user) -> int:
    """How many pieces this member's wardrobe can hold."""
    override = getattr(user, "wardrobe_max_override", None)
    if override:
        return override
    plan_max = limits_for(user)["wardrobe_max"]
    return max(plan_max, TESTING_WARDROBE_MAX) if TESTING_WARDROBE_MAX else plan_max


async def wardrobe_count(user) -> int:
    """Pieces in the wardrobe, plus reviewed ones being added right now."""
    from app.models.item import WardrobeItem
    from app.models.wardrobe_draft import WardrobeDraft
    items = await WardrobeItem.find(WardrobeItem.user_id == user.id).count()
    saving = await WardrobeDraft.find(WardrobeDraft.user_id == user.id, WardrobeDraft.status == "saving").count()
    return items + saving


async def wardrobe_room(user) -> int:
    return max(0, wardrobe_max(user) - await wardrobe_count(user))


def wardrobe_full_message(user, room: int = 0, wanted: int = 1) -> str:
    limit = wardrobe_max(user)
    if room > 0 and wanted > room:
        return (f"Your wardrobe has room for {room} more {'piece' if room == 1 else 'pieces'} "
                f"(it holds {limit}). Choose fewer, or remove a piece you don't wear.")
    return (f"Your wardrobe is full at {limit} pieces. Remove one you don't wear to add another. "
            "Bigger wardrobes are coming with PACK's paid plan.")


def studio_shots_limit_message(user) -> str:
    limit = limits_for(user)["studio_shots_per_month"]
    return f"You've made {limit} studio shots this month. You can make more on {reset_label()}."


def reads_limit_message(user) -> str:
    limit = limits_for(user)["photo_reads_per_month"]
    return (
        f"PACK has filled in {limit} photos for you this month. You can still fill in the details "
        f"yourself, and PACK can fill them in again from {reset_label()}."
    )
