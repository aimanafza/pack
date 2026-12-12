"""How much a trip's bags can physically hold, so a packing list fits by space as
well as by weight. A bag with no weight limit (a backpack nobody weighs) still has
a fixed volume.

Bag volumes and the space each kind of garment takes when packed are researched on
the web once, saved, and shared by every user. Until that research exists (or if it
fails), sensible published figures are used instead.
"""
import json
import logging
import re

from app.core.config import settings

logger = logging.getLogger(__name__)

_REFERENCE_KEY = "bag_space_v1"

# Interior volume in litres of a typical bag of each type
DEFAULT_BAG_LITRES = {"carry_on": 40.0, "checked": 80.0, "handbag": 8.0, "backpack": 25.0}
# Share of a bag's volume that clothes can actually use (wheels, handle, frame, gaps)
DEFAULT_USABLE_SHARE = 0.85
# Litres a typical piece takes folded or rolled in a suitcase
DEFAULT_ITEM_LITRES = {
    "top": 1.0, "bottom": 1.8, "dress": 1.5, "outerwear": 4.5,
    "shoes": 3.5, "bag": 2.0, "accessory": 0.4,
}
# Typical weight of each kind of piece, so a heavy knit counts bulkier than a tee
_TYPICAL_KG = {
    "top": 0.25, "bottom": 0.55, "dress": 0.4, "outerwear": 1.2,
    "shoes": 0.8, "bag": 0.5, "accessory": 0.1,
}

_BAG_RANGE = {"carry_on": (25, 60), "checked": (50, 160), "handbag": (2, 25), "backpack": (10, 60)}
_ITEM_RANGE = (0.1, 15)

_RESEARCH_SYSTEM = """You research luggage space for a packing app that has to be sure a traveller's clothes physically fit in their bags.

Search the web and find:
1. The typical interior volume in litres of: a standard airline carry-on suitcase (about 55 x 40 x 20 cm, 22 x 14 x 9 in), a medium checked suitcase (about 65 to 70 cm tall), a handbag or tote used as a personal item, and a daypack or small travel backpack.
2. The share of that volume clothes can actually use, once wheels, handle, frame and gaps are allowed for.
3. How many litres each kind of piece takes when folded or rolled for a suitcase: a top (t-shirt or blouse), a bottom (jeans or trousers), a dress, outerwear (a jacket or coat), a pair of shoes, a small bag, a small accessory (belt, scarf, jewellery pouch).

Use several sources (luggage makers' specs, packing guides, packing-cube sizes) and take sensible averages for adult clothes.

After searching, reply with the JSON object alone, no summary before or after it:
{"bags": {"carry_on": 40, "checked": 80, "handbag": 8, "backpack": 25}, "usable_share": 0.85, "items": {"top": 1.0, "bottom": 1.8, "dress": 1.5, "outerwear": 4.5, "shoes": 3.5, "bag": 2.0, "accessory": 0.4}}"""


def _defaults() -> dict:
    return {"bags": dict(DEFAULT_BAG_LITRES), "usable_share": DEFAULT_USABLE_SHARE, "items": dict(DEFAULT_ITEM_LITRES)}


def _clean(found: dict) -> dict:
    """Keeps each researched figure only when it is believable, else the default."""
    data = _defaults()
    for bag, (low, high) in _BAG_RANGE.items():
        value = (found.get("bags") or {}).get(bag)
        if isinstance(value, (int, float)) and low <= value <= high:
            data["bags"][bag] = float(value)
    share = found.get("usable_share")
    if isinstance(share, (int, float)) and 0.5 <= share <= 0.95:
        data["usable_share"] = float(share)
    for item in DEFAULT_ITEM_LITRES:
        value = (found.get("items") or {}).get(item)
        if isinstance(value, (int, float)) and _ITEM_RANGE[0] <= value <= _ITEM_RANGE[1]:
            data["items"][item] = float(value)
    return data


def _last_json_with(text: str, key: str) -> dict:
    """The last JSON object in the text that has `key`. Research replies often explain
    their sources first, and may wrap the answer in a code fence or space it oddly."""
    decoder = json.JSONDecoder()
    for match in reversed([m.start() for m in re.finditer(r"\{", text)]):
        try:
            found, _ = decoder.raw_decode(text[match:])
        except ValueError:
            continue
        if isinstance(found, dict) and key in found:
            return found
    return {}


async def space_reference() -> dict:
    """Bag volumes and packed garment sizes: saved research when it exists, otherwise
    researched now (once for everyone) and saved. Falls back to published defaults."""
    from app.models.packing_reference import PackingReference
    from pymongo.errors import DuplicateKeyError

    saved = await PackingReference.find_one(PackingReference.key == _REFERENCE_KEY)
    if saved:
        return _clean(saved.data)
    if not settings.ANTHROPIC_API_KEY:
        return _defaults()

    from app.services.claude_service import client
    try:
        response = await client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=1500,
            system=_RESEARCH_SYSTEM,
            tools=[{"type": "web_search_20250305", "name": "web_search", "max_uses": 5}],
            messages=[{"role": "user", "content": "Research the bag volumes and packed garment sizes."}],
        )
        text = "".join(b.text for b in response.content if getattr(b, "type", "") == "text" and getattr(b, "text", None))
        found = _last_json_with(text, "bags")
        if not found.get("bags"):
            return _defaults()
        data = _clean(found)
        sources = []
        for block in response.content:
            if getattr(block, "type", "") == "web_search_tool_result":
                for hit in (getattr(block, "content", None) or [])[:3]:
                    url = hit.get("url") if isinstance(hit, dict) else getattr(hit, "url", None)
                    if url and url not in sources:
                        sources.append(url)
        try:
            await PackingReference(key=_REFERENCE_KEY, data=data, sources=sources[:10]).insert()
        except DuplicateKeyError:
            pass  # researched by another request at the same moment
        logger.info("Bag space reference saved: %s", data)
        return data
    except Exception:
        logger.exception("Bag space research failed; using defaults")
        return _defaults()


def item_litres(category: str, weight_kg: float, ref: dict) -> float:
    """Packed volume of one piece: its kind's typical size, scaled a little by how
    heavy it is next to a typical piece of that kind (a chunky knit vs a tee)."""
    kind = (category or "").lower()
    base = ref["items"].get(kind, ref["items"]["accessory"])
    typical = _TYPICAL_KG.get(kind)
    if typical and weight_kg and weight_kg > 0:
        base *= min(1.8, max(0.6, weight_kg / typical))
    return round(base, 1)


def bag_litres(bag_type: str, ref: dict) -> float:
    """Litres of clothes a bag of this type can take."""
    volume = ref["bags"].get(bag_type) or ref["bags"]["carry_on"]
    return round(volume * ref["usable_share"], 1)


def trip_space_litres(trip, ref: dict) -> float:
    """Usable litres across all the trip's bags; 0 when the trip has no bags."""
    return round(sum(bag_litres(b.bag_type, ref) for b in (trip.bags or [])), 1)


def worn_allowance(pieces: list) -> float:
    """The bulkiest coat and the bulkiest pair of shoes are worn on the travel day,
    so they don't take bag space. `pieces` are (category, litres) pairs."""
    allowance = 0.0
    for kind in ("outerwear", "shoes"):
        sizes = [litres for category, litres in pieces if (category or "").lower() == kind]
        if sizes:
            allowance += max(sizes)
    return allowance


def packed_litres(pieces: list, worn_known: bool = False) -> float:
    """Bag space the unique pieces need, after what's worn on the travel day. When the
    travel look's pieces were already left out (`worn_known`), nothing more comes off."""
    worn = 0.0 if worn_known else worn_allowance(pieces)
    return round(max(0.0, sum(litres for _, litres in pieces) - worn), 1)


def space_rules(trip, ref: dict) -> str:
    """The space budget for the stylist, or "" when the trip has no bags."""
    total = trip_space_litres(trip, ref)
    if not total:
        return ""
    bags = "; ".join(f"{b.label or b.bag_type}: about {bag_litres(b.bag_type, ref):g} litres" for b in trip.bags)
    return f"""SPACE RULES (hard limit, even when there is no weight limit):
The bags hold about {total:g} litres of clothes in total ({bags}).
Every wardrobe item has a packed_litres figure: the space it takes folded or rolled.
The travel look (the first outfit) is worn on the journey, so its pieces don't count.
Add up packed_litres for every OTHER unique piece across all outfits (each piece counts once, however many outfits it appears in). That sum must stay at or under {total:g} litres.
If the looks won't fit, repeat versatile pieces across more outfits and choose fewer, less bulky pieces. Never ask the traveller to pack more than the bags can hold."""


def summary_line(used: float, total: float) -> str:
    """e.g. "Fills about 70% of your bags' space"."""
    if not total:
        return ""
    share = round(100 * used / total)
    if share > 100:
        return f"About {used - total:g} litres more than your bags hold. Wear your bulkiest pieces to travel or leave one out"
    return f"Fills about {share}% of your bags' space"
