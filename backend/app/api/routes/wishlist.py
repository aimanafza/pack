"""Wishlist: pieces saved from Shop while deciding, and looks of several of them
together on the member's avatar, with or without pieces they already own."""

import logging
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import List, Literal

from beanie import PydanticObjectId
from beanie.operators import In
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from app.api.deps import get_current_user
from app.api.routes.shop import _go_url, _price_label
from app.models.item import WardrobeItem
from app.models.purchase_analysis import PurchaseAnalysis
from app.models.user import User
from app.models.wishlist import WishlistItem, WishlistLook
from app.services.catalog import CatalogNotReady, get_catalog
from app.services.claude_service import SHOP_LOOK_ASPECT_RATIO, generate_lookbook_image, stage_product_image

logger = logging.getLogger(__name__)
router = APIRouter()

MAX_ITEMS = 40
MAX_PIECES_IN_LOOK = 4
LOOKS_PER_DAY = 10           # each look is an image generation
LOOKS_SHOWN = 6
DRESSING_STALE_AFTER = timedelta(minutes=5)


def _item_out(item: WishlistItem, user: User) -> dict:
    url = item.product_url
    if item.source == "pick":
        # PACK's own link, so the affiliate link is only made when it's opened
        url = _go_url(str(user.id), item.source_id, "")
    return {
        "id": str(item.id), "source": item.source, "source_id": item.source_id,
        "name": item.name, "brand": item.brand, "category": item.category,
        "price": item.price, "image_url": item.image_url, "url": url,
    }


def _look_out(look: WishlistLook) -> dict:
    status = look.status
    if status == "dressing" and datetime.utcnow() - look.updated_at > DRESSING_STALE_AFTER:
        status = "failed"
    return {
        "id": str(look.id), "wishlist_ids": look.wishlist_ids, "wardrobe_ids": look.wardrobe_ids,
        "status": status, "image_url": look.image_url,
        "error": look.error or ("That look took too long. Try again." if status == "failed" else ""),
        "created_at": look.created_at.isoformat() + "Z",
    }


@router.get("")
async def get_wishlist(current_user: User = Depends(get_current_user)):
    items = await WishlistItem.find(WishlistItem.user_id == current_user.id).sort("-created_at").to_list()
    looks = await WishlistLook.find(WishlistLook.user_id == current_user.id).sort("-created_at").limit(LOOKS_SHOWN).to_list()
    return {"success": True, "data": {
        "items": [_item_out(i, current_user) for i in items],
        "looks": [_look_out(lk) for lk in looks],
    }, "message": ""}


class SaveBody(BaseModel):
    source: Literal["pick", "check"]
    source_id: str = Field(min_length=1, max_length=64)


@router.post("")
async def save_to_wishlist(body: SaveBody, current_user: User = Depends(get_current_user)):
    """Details come from PACK's own records, never from the page, since the photo can
    later go to image generation."""
    existing = await WishlistItem.find_one(
        WishlistItem.user_id == current_user.id, WishlistItem.source == body.source,
        WishlistItem.source_id == body.source_id,
    )
    if existing:
        return {"success": True, "data": _item_out(existing, current_user), "message": "Already saved"}
    if await WishlistItem.find(WishlistItem.user_id == current_user.id).count() >= MAX_ITEMS:
        raise HTTPException(status_code=400, detail=f"Your wishlist holds up to {MAX_ITEMS} pieces. Remove one to save this.")

    if body.source == "pick":
        catalog = get_catalog()
        try:
            product = await catalog.get(body.source_id) if catalog else None
        except CatalogNotReady:
            product = None
        if not product:
            raise HTTPException(status_code=404, detail="That pick isn't available anymore.")
        item = WishlistItem(
            user_id=current_user.id, source="pick", source_id=product.id, name=product.name,
            brand=product.brand, category=product.category, price=_price_label(product),
            image_url=product.image_url,
        )
    else:
        try:
            analysis = await PurchaseAnalysis.get(PydanticObjectId(body.source_id))
        except Exception:
            analysis = None
        if not analysis or analysis.user_id != current_user.id:
            raise HTTPException(status_code=404, detail="That check isn't in your account anymore.")
        price = ""
        if analysis.price:
            symbol = {"USD": "$", "EUR": "€", "GBP": "£"}.get(analysis.currency, "")
            price = f"{symbol}{analysis.price:,.0f}" if symbol else f"{analysis.price:,.0f} {analysis.currency}"
        item = WishlistItem(
            user_id=current_user.id, source="check", source_id=str(analysis.id),
            name=analysis.product_name or "Product", brand=analysis.brand, price=price,
            image_url=analysis.product_image_url, product_url=analysis.product_url,
        )
    try:
        await item.insert()
    except DuplicateKeyError:
        item = await WishlistItem.find_one(
            WishlistItem.user_id == current_user.id, WishlistItem.source == body.source,
            WishlistItem.source_id == body.source_id,
        )
    return {"success": True, "data": _item_out(item, current_user), "message": "Saved to your wishlist"}


@router.delete("/{item_id}")
async def remove_from_wishlist(item_id: str, current_user: User = Depends(get_current_user)):
    try:
        item = await WishlistItem.get(PydanticObjectId(item_id))
    except Exception:
        item = None
    if item and item.user_id == current_user.id:
        await item.delete()
    return {"success": True, "data": None, "message": "Removed"}


class LookBody(BaseModel):
    wishlist_ids: List[str] = Field(min_length=1, max_length=MAX_PIECES_IN_LOOK)
    wardrobe_ids: List[str] = Field(default=[], max_length=MAX_PIECES_IN_LOOK - 1)


def _object_ids(ids: List[str]) -> list:
    try:
        return [PydanticObjectId(i) for i in dict.fromkeys(ids)]
    except Exception:
        raise HTTPException(status_code=400, detail="Choose the pieces again.")


@router.post("/looks")
async def see_on_me(body: LookBody, background_tasks: BackgroundTasks, current_user: User = Depends(get_current_user)):
    """Start a look of the chosen wishlist pieces (plus any pieces they own) on the avatar.
    Runs on the server, so leaving Shop doesn't stop it; Shop checks back."""
    if len(body.wishlist_ids) + len(body.wardrobe_ids) > MAX_PIECES_IN_LOOK:
        raise HTTPException(status_code=400, detail=f"Choose up to {MAX_PIECES_IN_LOOK} pieces for one look.")
    if not current_user.avatar or not current_user.avatar.base_url:
        raise HTTPException(status_code=409, detail="Create your avatar in PACK first, then your wishlist can show on you.")

    wish = await WishlistItem.find(In(WishlistItem.id, _object_ids(body.wishlist_ids)),
                                   WishlistItem.user_id == current_user.id).to_list()
    owned = await WardrobeItem.find(In(WardrobeItem.id, _object_ids(body.wardrobe_ids)),
                                    WardrobeItem.user_id == current_user.id).to_list() if body.wardrobe_ids else []
    if len(wish) != len(set(body.wishlist_ids)) or len(owned) != len(set(body.wardrobe_ids)):
        raise HTTPException(status_code=404, detail="Some of those pieces aren't saved anymore. Choose again.")
    if not all(w.image_url for w in wish):
        raise HTTPException(status_code=400, detail="One of those pieces has no photo, so PACK can't picture it.")

    since = datetime.utcnow() - timedelta(days=1)
    made_today = await WishlistLook.find(WishlistLook.user_id == current_user.id, WishlistLook.created_at > since).count()
    if made_today >= LOOKS_PER_DAY:
        raise HTTPException(status_code=429, detail=f"That's {LOOKS_PER_DAY} looks today. More tomorrow.")

    look = WishlistLook(user_id=current_user.id, wishlist_ids=[str(w.id) for w in wish],
                        wardrobe_ids=[str(o.id) for o in owned])
    await look.insert()
    background_tasks.add_task(_dress, look.id, current_user.id)
    return {"success": True, "data": _look_out(look), "message": "Dressing your avatar"}


@router.get("/looks/{look_id}")
async def get_look(look_id: str, current_user: User = Depends(get_current_user)):
    try:
        look = await WishlistLook.get(PydanticObjectId(look_id))
    except Exception:
        look = None
    if not look or look.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="That look isn't here anymore.")
    return {"success": True, "data": _look_out(look), "message": ""}


@router.delete("/looks/{look_id}")
async def remove_look(look_id: str, current_user: User = Depends(get_current_user)):
    try:
        look = await WishlistLook.get(PydanticObjectId(look_id))
    except Exception:
        look = None
    if look and look.user_id == current_user.id:
        await look.delete()
    return {"success": True, "data": None, "message": "Removed"}


async def _dress(look_id, user_id) -> None:
    look = await WishlistLook.get(look_id)
    user = await User.get(user_id)
    if not look or not user:
        return
    image_url = None
    error = "Couldn't dress your avatar this time. Try again."
    try:
        wish = await WishlistItem.find(In(WishlistItem.id, [PydanticObjectId(i) for i in look.wishlist_ids])).to_list()
        owned = await WardrobeItem.find(In(WardrobeItem.id, [PydanticObjectId(i) for i in look.wardrobe_ids])).to_list()
        pieces = []
        for w in wish:
            staged = await stage_product_image(w.image_url)
            if not staged:
                error = f"Couldn't load the photo of {w.name or 'one piece'} from the shop. Try again in a moment."
                raise RuntimeError("product photo not loaded")
            pieces.append(SimpleNamespace(name=w.name or "the new piece", category=w.category or "new piece", image_url=staged))
        pieces += [SimpleNamespace(name=o.name, category=o.category, image_url=o.image_url) for o in owned if o.image_url]
        outfit = SimpleNamespace(name="Wishlist look", items=pieces)
        aesthetics = user.preferences.style_aesthetics if user.preferences else []
        image_url = await generate_lookbook_image(
            outfit, user.avatar, None, aesthetics, max_items=MAX_PIECES_IN_LOOK, aspect_ratio=SHOP_LOOK_ASPECT_RATIO,
        )
    except Exception:
        logger.exception("Wishlist look %s failed", look_id)
    if image_url:
        await look.set({"status": "ready", "image_url": image_url, "error": "", "updated_at": datetime.utcnow()})
    else:
        await look.set({"status": "failed", "error": error, "updated_at": datetime.utcnow()})
