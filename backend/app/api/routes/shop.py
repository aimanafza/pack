"""Shop: what the wardrobe is missing, secondhand stores nearby, and (later) online
picks. Purchase checks live in purchase_analysis; Shop reads them from there."""

import hashlib
import json
import hmac
import math
import re
import time
from datetime import datetime, timedelta
from typing import Optional

import httpx
from beanie import PydanticObjectId
from jose import JWTError, jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse, Response
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.api.deps import get_current_user
from app.core.config import settings
from app.models.item import WardrobeItem
from app.models.purchase_analysis import PurchaseAnalysis
from app.models.shop import ShopClick, ShopGaps, ShopPick, ShopPicks, WardrobeGap
from app.models.user import User
from app.services.catalog import CatalogNotReady, get_catalog
from app.services.claude_service import find_wardrobe_gaps, rank_shop_picks
from app.services.weather_service import city_for

router = APIRouter()
limiter = Limiter(key_func=get_remote_address)

PLACES_SEARCH = "https://places.googleapis.com/v1/places:searchText"
PLACES_FIELDS = "places.id,places.displayName,places.shortFormattedAddress,places.location,places.photos,places.googleMapsUri"
PHOTO_NAME = re.compile(r"^places/[A-Za-z0-9_-]+/photos/[A-Za-z0-9_-]+$")
NEARBY_TTL = 24 * 60 * 60
_nearby_cache: dict = {}  # (rounded place, gap) -> (time, result); a day is fresh enough for stores


def _signature(items: list, user=None) -> str:
    """Changes whenever a piece is added, removed or edited, or their preferences change,
    so the gaps and picks are rewritten."""
    parts = sorted(f"{i.id}:{i.category}:{i.name}" for i in items)
    if user is not None and user.preferences:
        parts.append(json.dumps(user.preferences.model_dump(), sort_keys=True))
    return hashlib.sha1("|".join(parts).encode()).hexdigest()


def _capitalised(text: str) -> str:
    return text[:1].upper() + text[1:]


@router.get("/gaps")
async def get_gaps(refresh: bool = False, current_user: User = Depends(get_current_user)):
    """The three pieces this wardrobe is missing, ranked by how many looks they unlock.
    Written once per version of the wardrobe and kept."""
    wardrobe = await WardrobeItem.find(WardrobeItem.user_id == current_user.id).to_list()
    if len(wardrobe) < 3:
        return {"success": True, "data": {"gaps": [], "reason": "small_wardrobe"}, "message": ""}

    signature = _signature(wardrobe, current_user)
    cached = await ShopGaps.find_one(ShopGaps.user_id == current_user.id)
    if cached and cached.signature == signature and cached.gaps and not refresh:
        return {"success": True, "data": {"gaps": [g.model_dump() for g in cached.gaps]}, "message": ""}

    try:
        raw = await find_wardrobe_gaps(
            [{"name": i.name, "category": i.category, "color": i.color, "fabric": i.fabric,
              "season": i.season, "occasions": i.occasions} for i in wardrobe],
            style_dna=current_user.style_dna.model_dump() if current_user.style_dna else None,
            preferences=current_user.preferences.model_dump() if current_user.preferences else None,
        )
    except Exception:
        raise HTTPException(status_code=502, detail="Couldn't read your wardrobe just now. Try again in a moment.")

    gaps = []
    for n, g in enumerate(raw[:3]):
        try:
            gaps.append(WardrobeGap(
                rank=n + 1,
                name=_capitalised(str(g.get("name", "")).replace("\u2014", ",").strip()),
                reason=str(g.get("reason", "")).replace("\u2014", ",").strip(),
                category=str(g.get("category", "")),
                works_with_count=max(0, min(int(g.get("works_with_count") or 0), len(wardrobe))),
            ))
        except (TypeError, ValueError):
            continue
    if not gaps:
        raise HTTPException(status_code=502, detail="Couldn't read your wardrobe just now. Try again in a moment.")

    if cached:
        cached.signature, cached.gaps = signature, gaps
        await cached.save()
    else:
        await ShopGaps(user_id=current_user.id, signature=signature, gaps=gaps).insert()
    return {"success": True, "data": {"gaps": [g.model_dump() for g in gaps]}, "message": ""}


def _photo_token(name: str) -> str:
    return hmac.new(settings.JWT_SECRET.encode(), name.encode(), hashlib.sha256).hexdigest()[:32]


def _km(lat1, lon1, lat2, lon2) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(a))


@router.get("/nearby")
@limiter.limit("20/minute")
async def get_nearby(
    request: Request,
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    city: Optional[str] = None,
    gap: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    """Secondhand, vintage and thrift stores near the member (or in a city they name),
    from Google Places. Reports enabled: false until a Places key is set."""
    if not settings.GOOGLE_PLACES_API_KEY:
        return {"success": True, "data": {"enabled": False, "stores": []}, "message": ""}
    if (lat is None or lon is None) and not (city or "").strip():
        raise HTTPException(status_code=400, detail="Share your location or name a city.")

    city = (city or "").strip()[:80]
    gap = (gap or "").strip()[:60]
    what = f"second-hand {gap}" if gap else "second-hand vintage thrift clothing"
    place_key = city.lower() if city else f"{round(lat, 2)},{round(lon, 2)}"
    cache_key = (place_key, gap.lower())
    hit = _nearby_cache.get(cache_key)
    if hit and time.time() - hit[0] < NEARBY_TTL:
        return {"success": True, "data": hit[1], "message": ""}

    body = {"textQuery": f"{what} stores in {city}" if city else f"{what} stores", "maxResultCount": 6}
    if not city:
        body["locationBias"] = {"circle": {"center": {"latitude": lat, "longitude": lon}, "radius": 8000.0}}
    try:
        async with httpx.AsyncClient() as client:
            r = await client.post(PLACES_SEARCH, json=body, timeout=8.0, headers={
                "X-Goog-Api-Key": settings.GOOGLE_PLACES_API_KEY, "X-Goog-FieldMask": PLACES_FIELDS,
            })
            r.raise_for_status()
            places = r.json().get("places", [])
        label = city or (await city_for(lat, lon))
    except Exception:
        raise HTTPException(status_code=502, detail="Couldn't find stores just now. Try again in a moment.")

    base = settings.BACKEND_URL.rstrip("/")
    stores = []
    for p in places:
        loc = p.get("location") or {}
        photo = (p.get("photos") or [{}])[0].get("name", "")
        stores.append({
            "id": p.get("id"),
            "name": (p.get("displayName") or {}).get("text", ""),
            "area": p.get("shortFormattedAddress", ""),
            "distance_km": round(_km(lat, lon, loc["latitude"], loc["longitude"]), 1)
            if lat is not None and lon is not None and loc else None,
            "maps_url": p.get("googleMapsUri", ""),
            "photo_url": f"{base}/api/v1/shop/place-photo?name={photo}&t={_photo_token(photo)}" if photo else "",
        })
    result = {"enabled": True, "city": label, "gap": gap, "stores": stores}
    _nearby_cache[cache_key] = (time.time(), result)
    return {"success": True, "data": result, "message": ""}


@router.get("/place-photo")
async def place_photo(name: str, t: str):
    """A store photo, fetched with PACK's key so the key never reaches the browser.
    Only names PACK signed in /nearby are served."""
    if not settings.GOOGLE_PLACES_API_KEY or not PHOTO_NAME.match(name) \
            or not hmac.compare_digest(t, _photo_token(name)):
        raise HTTPException(status_code=404, detail="Photo not found")
    async with httpx.AsyncClient(follow_redirects=True) as client:
        r = await client.get(f"https://places.googleapis.com/v1/{name}/media",
                             params={"maxWidthPx": 800, "key": settings.GOOGLE_PLACES_API_KEY}, timeout=8.0)
    if r.status_code != 200:
        raise HTTPException(status_code=404, detail="Photo not found")
    return Response(content=r.content, media_type=r.headers.get("content-type", "image/jpeg"),
                    headers={"Cache-Control": "public, max-age=86400"})


# ── Online picks ──────────────────────────────────────────────────────────────

COMPLEMENTS = {
    "top": {"bottom", "outerwear", "shoes"}, "bottom": {"top", "outerwear", "shoes"},
    "outerwear": {"top", "bottom", "dress"}, "dress": {"outerwear", "shoes", "bag"},
    "shoes": {"top", "bottom", "dress"}, "bag": {"top", "bottom", "dress", "outerwear"},
    "accessory": {"top", "bottom", "dress", "outerwear"},
}
NEUTRALS = {"black", "white", "grey", "gray", "cream", "ivory", "beige", "navy", "brown", "camel",
            "tan", "charcoal", "oatmeal", "nude"}
STOPWORDS = {"a", "an", "or", "and", "in", "the", "of", "with", "for", "to"}
LINK_TTL_DAYS = 30


def _words(text: str) -> list:
    return [w for w in re.findall(r"[a-z]+", text.lower()) if w not in STOPWORDS and len(w) > 1]


def _colours_of(item) -> set:
    raw = item.color if isinstance(item.color, list) else [item.color]
    return {str(c).lower().strip() for c in raw if c}


def _unlocks(product, wardrobe) -> int:
    """How many of the member's pieces this product goes with: pieces in a category it
    pairs with, in a shared or neutral colour. Free to compute, so it ranks first."""
    partners = COMPLEMENTS.get(product.category, set())
    colours = {c.lower() for c in product.colours}
    # A partner piece counts when it shares the product's colour or is itself a neutral
    return sum(
        1 for item in wardrobe
        if item.category in partners and _colours_of(item) & (colours | NEUTRALS)
    )


def _link_key() -> str:
    # Separate from the sign-in key, so a pick link can never act as a login
    return hashlib.sha256(f"{settings.JWT_SECRET}:shop-pick".encode()).hexdigest()


def _go_url(user_id: str, product_id: str, gap: str) -> str:
    token = jwt.encode({
        "pick": {"u": user_id, "p": product_id, "g": gap[:60]},
        "exp": datetime.utcnow() + timedelta(days=LINK_TTL_DAYS),
    }, _link_key(), algorithm="HS256")
    return f"{settings.BACKEND_URL.rstrip('/')}/api/v1/shop/go/{token}"


def _price_label(product) -> str:
    symbol = {"USD": "$", "EUR": "€", "GBP": "£"}.get(product.currency, "")
    amount = f"{product.price:,.0f}"
    return f"{symbol}{amount}" if symbol else f"{amount} {product.currency}"


async def _typical_spend(user: User) -> Optional[float]:
    """The middle price of what this member has checked before, to keep picks in range."""
    prices = sorted(a.price for a in await PurchaseAnalysis.find(
        PurchaseAnalysis.user_id == user.id, PurchaseAnalysis.price != None,  # noqa: E711
    ).to_list() if a.price)
    return prices[len(prices) // 2] if prices else None


@router.get("/picks")
async def get_picks(refresh: bool = False, current_user: User = Depends(get_current_user)):
    """Online picks for this member's gaps, ranked by fit. Products are found and
    scored by rules (free), and one stylist call orders the best few and says why.
    Saved until the gaps or the catalog change."""
    catalog = get_catalog()
    if catalog is None:
        return {"success": True, "data": {"enabled": False, "sample": False, "picks": []}, "message": ""}

    wardrobe = await WardrobeItem.find(WardrobeItem.user_id == current_user.id).to_list()
    gaps_doc = await ShopGaps.find_one(ShopGaps.user_id == current_user.id)
    if not gaps_doc or gaps_doc.signature != _signature(wardrobe, current_user) or not gaps_doc.gaps:
        return {"success": True, "data": {"enabled": True, "sample": catalog.is_sample, "picks": [],
                                          "reason": "needs_gaps"}, "message": ""}

    key = f"{gaps_doc.signature}:{catalog.name}"
    cached = await ShopPicks.find_one(ShopPicks.user_id == current_user.id)
    if not (cached and cached.key == key and cached.picks and not refresh):
        try:
            cached = await _build_picks(current_user, catalog, gaps_doc, wardrobe, key, cached)
        except CatalogNotReady:
            return {"success": True, "data": {"enabled": False, "sample": False, "picks": []}, "message": ""}

    picks = []
    for n, pick in enumerate(cached.picks):
        product = await catalog.get(pick.product_id)
        if not product:
            continue
        picks.append({
            "id": product.id, "rank": n + 1, "brand": product.brand, "name": product.name,
            "price": _price_label(product), "image_url": product.image_url, "gap": pick.gap,
            "reason": pick.reason, "unlocks": pick.unlocks, "independent": product.independent,
            "country": product.country,
            # Always PACK's own redirect: the affiliate link is only made when this is opened
            "url": _go_url(str(current_user.id), product.id, pick.gap),
        })
    return {"success": True, "data": {"enabled": True, "sample": catalog.is_sample, "picks": picks}, "message": ""}


async def _build_picks(user, catalog, gaps_doc, wardrobe, key, cached):
    spend = await _typical_spend(user)
    shortlist = []
    for gap in gaps_doc.gaps:
        words = _words(gap.name)
        found = await catalog.search(gap.category, words, limit=50)

        def score(p):
            text = " ".join([p.name, p.fabric, *p.colours, *p.tags]).lower()
            points = 3 * sum(w in text for w in words) + 0.3 * _unlocks(p, wardrobe)
            if spend:
                points -= 2 * abs(p.price - spend) / spend
            if p.independent:
                points += 1
            return points

        for p in sorted(found, key=score, reverse=True)[:8]:
            shortlist.append((gap.name, p))

    candidates = [{
        "ref": f"C{n + 1}", "gap": gap_name, "brand": p.brand, "independent": p.independent,
        "name": p.name, "price": p.price, "currency": p.currency, "unlocks": _unlocks(p, wardrobe),
    } for n, (gap_name, p) in enumerate(shortlist)]
    by_ref = {c["ref"]: (shortlist[n][1], c) for n, c in enumerate(candidates)}

    dna = user.style_dna
    prefs = user.preferences.model_dump() if user.preferences else {}
    # What they've told PACK about themselves outranks what PACK inferred from the wardrobe
    style_note = "\n".join(x for x in [
        f"Their style: {dna.headline}. {', '.join(dna.style_keywords or [])}." if dna and dna.headline else "",
        f"Their aesthetic: {', '.join(prefs.get('style_aesthetics') or [])}." if prefs.get("style_aesthetics") else "",
        f"Fit they like: {prefs.get('fit_preference')}." if prefs.get("fit_preference") else "",
        f"Colours they never wear: {', '.join(prefs.get('colors_to_avoid') or [])}. Never pick a product in these colours."
        if prefs.get("colors_to_avoid") else "",
        f"Always remember: {prefs.get('stylist_notes')}" if prefs.get("stylist_notes") else "",
    ] if x)
    try:
        ranked = await rank_shop_picks([g.model_dump() for g in gaps_doc.gaps], candidates, style_note)
    except Exception:
        ranked = []
    if not ranked:  # the stylist was unavailable: fall back to the rule scores
        ranked = [{"ref": c["ref"], "reason": ""} for c in sorted(candidates, key=lambda c: -c["unlocks"])[:6]]

    picks = []
    for r in ranked[:6]:
        if r.get("ref") not in by_ref:
            continue
        product, c = by_ref[r["ref"]]
        if any(p.product_id == product.id for p in picks):
            continue
        reason = re.sub(r"\s*\(?\bC\d+\b\)?", "", str(r.get("reason", ""))).replace("\u2014", ",").strip()
        picks.append(ShopPick(product_id=product.id, gap=c["gap"], reason=reason, unlocks=c["unlocks"]))

    if cached:
        cached.key, cached.picks = key, picks
        await cached.save()
        return cached
    doc = ShopPicks(user_id=user.id, key=key, picks=picks)
    await doc.insert()
    return doc


@router.get("/go/{token}")
async def go_to_pick(token: str):
    """A shopper tapped "View" on a pick. This is the only place an affiliate link is
    made: the tap is logged, its id becomes the sub-ID, and the shopper is sent on."""
    try:
        pick = jwt.decode(token, _link_key(), algorithms=["HS256"]).get("pick") or {}
    except JWTError:
        raise HTTPException(status_code=404, detail="This link has expired. Open Shop for fresh picks.")
    catalog = get_catalog()
    if catalog is None or not pick.get("p"):
        raise HTTPException(status_code=404, detail="This pick isn't available anymore.")
    try:
        product = await catalog.get(pick["p"])
        if not product:
            raise HTTPException(status_code=404, detail="This pick isn't available anymore.")
        click = ShopClick(user_id=PydanticObjectId(pick["u"]), product_id=product.id,
                          catalog=catalog.name, gap=pick.get("g", ""))
        await click.insert()
        destination = catalog.click_url(product, click_id=str(click.id))
    except CatalogNotReady:
        raise HTTPException(status_code=404, detail="This pick isn't available anymore.")
    return RedirectResponse(destination, status_code=302, headers={"Cache-Control": "no-store", "X-Robots-Tag": "noindex"})
