import logging
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from typing import Optional
from slowapi import Limiter
from slowapi.util import get_remote_address
from app.models.user import User
from app.models.item import WardrobeItem
from app.services.bag_space import item_litres, packed_litres, space_reference, trip_space_litres, summary_line as space_summary
from app.models.trip import Trip, PackingList, Outfit, PackingItem, DesignRationale, weight_unlimited
from app.api.deps import get_current_user
from app.services.claude_service import generate_packing_list
from app.services.trip_service import refresh_trip_weather, weather_is_stale
from app.api.errors import friendly_error
from app.services import trip_progress
from datetime import datetime

router = APIRouter()
logger = logging.getLogger(__name__)
limiter = Limiter(key_func=get_remote_address)


class SuggestBody(BaseModel):
    trip_id: str


# ── Validation helpers ─────────────────────────────────────────────────────

def validate_outfit_items(items: list) -> list:
    """Remove duplicate item IDs within a single outfit."""
    seen_ids = set()
    deduplicated = []
    for item in items:
        item_id = str(item.get("id") or item.get("_id") or "")
        if not item_id or item_id not in seen_ids:
            if item_id:
                seen_ids.add(item_id)
            deduplicated.append(item)
    return deduplicated


def validate_against_wardrobe(outfit_items: list, wardrobe_ids: set) -> list:
    """Remove any item whose ID doesn't exist in the user's wardrobe."""
    valid = []
    for item in outfit_items:
        item_id = str(item.get("id") or item.get("_id") or "")
        if item_id in wardrobe_ids:
            valid.append(item)
        else:
            print(f"WARNING: Claude suggested non-existent item '{item_id}' — removed")
    return valid


def _broken_rules(raw: dict, trip: Trip, wardrobe_by_id: dict) -> list:
    """Which of the traveller's limits a packing list breaks, in words, e.g.
    "2 outerwear pieces, the limit is 1". Each piece counts once across the trip."""
    rules = getattr(trip, "packing_rules", None) or []
    if not rules:
        return []
    used: dict = {}
    for outfit in (raw or {}).get("outfits", []) or []:
        for item in outfit.get("items", []) or []:
            if not isinstance(item, dict):
                continue
            piece = wardrobe_by_id.get(str(item.get("id") or item.get("wardrobe_item_id") or ""))
            if piece:
                used.setdefault((piece.category or "").lower(), set()).add(str(piece.id))
    broken = []
    for rule in rules:
        count = len(used.get(rule.category, set()))
        if count > rule.max_count:
            broken.append(f"{count} {rule.category} pieces, the limit is {rule.max_count}")
    return broken


def _travel_index(outfits: list) -> int:
    """Which outfit is worn on the journey: the one the stylist marked, else the first."""
    for i, outfit in enumerate(outfits or []):
        flagged = outfit.get("travel_outfit") if isinstance(outfit, dict) else getattr(outfit, "travel_outfit", False)
        if flagged:
            return i
    return 0


def _worn_ids(raw: dict) -> set:
    """Wardrobe ids in the travel look: on the traveller, not in the bag."""
    outfits = [o for o in (raw or {}).get("outfits", []) or [] if isinstance(o, dict)]
    if not outfits:
        return set()
    travel = outfits[_travel_index(outfits)]
    return {
        str(i.get("id") or i.get("wardrobe_item_id") or "")
        for i in travel.get("items", []) or [] if isinstance(i, dict)
    } - {""}


def _space_needed(raw: dict, wardrobe_by_id: dict, ref: dict) -> float:
    """Litres the list's unique pieces take in the bags, less what's worn to travel."""
    worn = _worn_ids(raw)
    seen, pieces = set(), []
    for outfit in (raw or {}).get("outfits", []) or []:
        for item in outfit.get("items", []) or []:
            if not isinstance(item, dict):
                continue
            item_id = str(item.get("id") or item.get("wardrobe_item_id") or "")
            piece = wardrobe_by_id.get(item_id)
            if not piece or item_id in seen or item_id in worn:
                continue
            seen.add(item_id)
            pieces.append((piece.category, item_litres(piece.category, (piece.weight_grams or 0) / 1000, ref)))
    return packed_litres(pieces, worn_known=bool(worn))


# ── Route ──────────────────────────────────────────────────────────────────

@router.post("/suggest")
@limiter.limit("10/minute")
async def suggest_packing_list(
    request: Request,
    body: SuggestBody,
    current_user: User = Depends(get_current_user),
):
    trip = await Trip.get(body.trip_id)
    if not trip or trip.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Trip not found")

    await trip_progress.mark(trip.id, "wardrobe")
    # Style for the latest weather at the destination
    if weather_is_stale(trip):
        await trip_progress.mark(trip.id, "weather")
        await refresh_trip_weather(trip)
        await trip.save()

    wardrobe = await WardrobeItem.find(WardrobeItem.user_id == current_user.id).to_list()
    preferences = current_user.preferences.model_dump()
    style_dna = current_user.style_dna.model_dump() if current_user.style_dna else None

    # Build lookup maps for validation and image injection
    wardrobe_by_id = {str(item.id): item for item in wardrobe}
    wardrobe_ids = set(wardrobe_by_id.keys())

    try:
        space_ref = await space_reference()
        space_total = trip_space_litres(trip, space_ref)
        await trip_progress.mark(trip.id, "styling")
        raw = await generate_packing_list(trip, wardrobe, preferences=preferences, style_dna=style_dna)
        await trip_progress.mark(trip.id, "checking")
        # The traveller's limits ("only one coat") and the bags' space are hard rules:
        # if any is broken, ask once more, naming exactly what went over
        broken = _broken_rules(raw, trip, wardrobe_by_id)
        needed = _space_needed(raw, wardrobe_by_id, space_ref)
        if space_total and needed > space_total:
            broken.append(
                f"the unique pieces need about {needed:g} litres of bag space, the bags hold {space_total:g} litres"
            )
        if broken:
            logger.info("Packing list broke the traveller's limits, asking again: %s", broken)
            correction = (
                "\n\nYOUR LAST LIST BROKE THE TRAVELLER'S LIMITS: " + "; ".join(broken)
                + ". Plan again and keep within every limit."
            )
            raw = await generate_packing_list(trip, wardrobe, preferences=preferences, style_dna=style_dna, correction=correction)
    except Exception as e:
        raise friendly_error("Packing list", "Your packing list didn't come together just now. Try again in a minute.") from e

    # ── Build validated outfit list ────────────────────────────────────────

    def make_packing_item(raw_item: dict, wardrobe_by_id: dict) -> Optional[PackingItem]:
        """Convert a Claude outfit item dict to a PackingItem, injecting image_url and weight."""
        if not isinstance(raw_item, dict):
            return None
        try:
            item_id = str(raw_item.get("id") or raw_item.get("wardrobe_item_id") or "")
            wardrobe_item = wardrobe_by_id.get(item_id)
            # Prefer actual wardrobe weight; fall back to Claude's estimate
            if wardrobe_item and wardrobe_item.weight_grams:
                weight_kg = round(wardrobe_item.weight_grams / 1000, 3)
            else:
                weight_kg = float(raw_item.get("estimated_weight_kg", 0.0))
            return PackingItem(
                wardrobe_item_id=item_id if wardrobe_item else None,
                name=raw_item.get("name", ""),
                category=raw_item.get("category", "other"),
                image_url=wardrobe_item.image_url if wardrobe_item else None,
                checked=False,
                in_wardrobe=bool(wardrobe_item),
                estimated_weight_kg=weight_kg,
            )
        except Exception:
            return None

    built_outfits = []
    # Track focal piece IDs used across outfits for cross-outfit dedup warning
    used_focal_ids: set[str] = set()

    for o in raw.get("outfits", []):
        if not isinstance(o, dict):
            continue

        raw_items = o.get("items", [])

        # Fix 1 — deduplicate within this outfit
        raw_items = validate_outfit_items(raw_items)

        # Fix 3 — remove hallucinated items (IDs not in wardrobe)
        raw_items = validate_against_wardrobe(raw_items, wardrobe_ids)

        # Fix 2 — warn on cross-outfit focal piece reuse (first item = anchor)
        if raw_items:
            focal_id = str(raw_items[0].get("id") or raw_items[0].get("_id") or "")
            if focal_id and focal_id in used_focal_ids:
                print(f"WARNING: focal piece '{focal_id}' reused across outfits")
            if focal_id:
                used_focal_ids.add(focal_id)

        packing_items = [x for x in (make_packing_item(i, wardrobe_by_id) for i in raw_items) if x]

        # Build design_rationale if present
        rationale_data = o.get("design_rationale")
        design_rationale = None
        if isinstance(rationale_data, dict):
            design_rationale = DesignRationale(
                silhouette=rationale_data.get("silhouette", ""),
                color_story=rationale_data.get("color_story", ""),
                occasion_fit=rationale_data.get("occasion_fit", ""),
                the_detail=rationale_data.get("the_detail", ""),
            )

        day_label = o.get("day_label", "")
        occasion_tag = o.get("occasion_tag", "")
        styling_notes = o.get("styling_notes", o.get("styling_note", ""))

        outfit = Outfit(
            # backward-compat fields
            name=day_label or o.get("name", ""),
            occasion=occasion_tag or o.get("occasion", ""),
            styling_note=styling_notes,
            items=packing_items,
            # new fields
            outfit_id=o.get("outfit_id", ""),
            day_label=day_label,
            occasion_tag=occasion_tag,
            styling_notes=styling_notes,
            design_rationale=design_rationale,
            style_gaps=o.get("style_gaps", []),
            total_weight=float(o.get("total_weight", 0.0)),
            travel_outfit=bool(o.get("travel_outfit")),
        )
        built_outfits.append(outfit)

    # Exactly one look is worn on the journey; its pieces never go in the bag
    worn_ids: set[str] = set()
    if built_outfits:
        travel = built_outfits[_travel_index(built_outfits)]
        travel.travel_outfit = True
        for other in built_outfits:
            if other is not travel:
                other.travel_outfit = False
        worn_ids = {i.wardrobe_item_id for i in travel.items if i.wardrobe_item_id}

    packing_summary = raw.get("packing_summary", raw.get("stylist_note", ""))
    available_weight_kg = round(trip.available_clothing_weight_grams / 1000, 2)

    # ── Server-side unique-item weight calculation ─────────────────────────
    # Each item counted ONCE regardless of how many outfits it appears in.
    # Wardrobe items deduped by wardrobe_item_id; non-wardrobe items always counted.
    seen_wardrobe_ids: set[str] = set()
    item_outfit_counts: dict[str, int] = {}   # wardrobe_item_id → outfit count
    unique_items: list[PackingItem] = []

    for outfit in built_outfits:
        for item in outfit.items:
            wid = item.wardrobe_item_id or ""
            if wid:
                item_outfit_counts[wid] = item_outfit_counts.get(wid, 0) + 1
                if wid not in seen_wardrobe_ids and wid not in worn_ids:
                    seen_wardrobe_ids.add(wid)
                    unique_items.append(item)
            else:
                unique_items.append(item)

    packing_weight_total = round(sum(i.estimated_weight_kg for i in unique_items), 2)
    if weight_unlimited(trip):
        # Nothing to weigh against, e.g. a backpack with no limit
        available_weight_kg = 0.0
        weight_remaining = 0.0
        weight_status = "under"
    else:
        weight_remaining = round(available_weight_kg - packing_weight_total, 2)
        weight_status = (
            "over" if packing_weight_total > available_weight_kg
            else "at_limit" if packing_weight_total >= available_weight_kg * 0.95
            else "under"
        )
    unique_item_count = len(unique_items)

    # Build versatility note from the most-reused item
    versatility_note = ""
    if item_outfit_counts:
        top_id, top_count = max(item_outfit_counts.items(), key=lambda x: x[1])
        if top_count >= 2:
            top_item = wardrobe_by_id.get(top_id)
            item_name = top_item.name if top_item else "one piece"
            versatility_note = (
                f"Your {item_name.lower()} works across {top_count} outfits, "
                f"so you're packing {unique_item_count} items that create {len(built_outfits)} complete looks."
            )

    space_used = _space_needed(raw, wardrobe_by_id, space_ref) if space_total else 0.0

    packing_list = PackingList(
        generated_at=datetime.utcnow(),
        stylist_note=packing_summary,       # backward compat
        packing_summary=packing_summary,
        outfits=built_outfits,
        essentials=raw.get("essentials", []),
        raw_items=[],
        packing_weight_total=packing_weight_total,
        weight_budget=available_weight_kg,
        weight_remaining=weight_remaining,
        weight_status=weight_status,
        unique_item_count=unique_item_count,
        versatility_note=versatility_note,
        space_litres=space_total,
        space_used_litres=space_used,
        space_note=space_summary(space_used, space_total),
    )

    trip.packing_list = packing_list
    trip.status = "planning"
    await trip.save()

    return {"success": True, "data": trip.model_dump(mode="json"), "message": "Packing list generated"}
