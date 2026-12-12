"""Studio shots: a member's photo of one piece remade as a clean shop-style photo.
Their own photo is kept, so they can go back to it.

Open to every plan while PACK is in testing; it's planned as a paid feature, so the
monthly allowance (usage_service "studio_shots") is the place to gate it."""

import logging
from datetime import datetime, timedelta

from app.models.item import WardrobeItem
from app.models.user import User
from app.services import usage_service
from app.services.claude_service import make_studio_shot
from app.services.cloudinary_service import delete_wardrobe_item, upload_wardrobe_item

logger = logging.getLogger(__name__)


class StudioLimitReached(Exception):
    pass


async def apply_studio_shot(item: WardrobeItem, user: User) -> WardrobeItem:
    """Makes the studio shot and puts it on the item. Raises StudioLimitReached when the
    month's allowance is used, or the generator's error (the allowance is given back)."""
    if not await usage_service.reserve(user, "studio_shots"):
        raise StudioLimitReached(usage_service.studio_shots_limit_message(user))

    # Always made from their own photo, so a second try never copies a copy
    source = item.model_copy(update={"image_url": item.original_image_url or item.image_url})
    try:
        shot_url = await make_studio_shot(source)
        if not shot_url:
            raise RuntimeError("no image returned")
        stored = await upload_wardrobe_item(shot_url, str(user.id))
    except Exception:
        await usage_service.release(user, "studio_shots")
        raise

    if item.original_image_url:
        # Replacing an earlier studio shot: their own photo stays the original
        await delete_wardrobe_item(item.cloudinary_public_id)
    else:
        item.original_image_url = item.image_url
        item.original_public_id = item.cloudinary_public_id
    item.image_url = stored["url"]
    item.cloudinary_public_id = stored["public_id"]
    await item.save()
    return item


# While a piece is being added: one studio shot plus up to three regenerations
FIRST_AND_REGENERATIONS = 4


def own_upload(public_id: str, url: str, user_id) -> bool:
    """A photo this member uploaded while adding pieces, and the URL really is that photo."""
    folders = (f"pack/inspiration/{user_id}/", f"pack/drafts/{user_id}/")
    return bool(public_id) and public_id.startswith(folders) and public_id in (url or "")


async def preview_studio_shot(user: User, session: str, source_url: str, fields: dict) -> dict:
    """Make (or remake) the studio shot of a piece that isn't saved yet, so the member
    sees it before choosing it. Returns the shot and how many regenerations are left.
    Raises StudioLimitReached when this piece or the month has run out."""
    from app.models.studio_try import StudioTry
    from app.services.cloudinary_service import upload_studio_preview

    await sweep_old_tries(user.id)
    attempt = await StudioTry.find_one(StudioTry.user_id == user.id, StudioTry.session == session)
    if attempt and attempt.tries >= FIRST_AND_REGENERATIONS:
        raise StudioLimitReached(
            "You've regenerated this studio shot 3 times. Keep the one you like, or use your own photo."
        )
    if not await usage_service.reserve(user, "studio_shots"):
        raise StudioLimitReached(usage_service.studio_shots_limit_message(user))

    piece = WardrobeItem(
        user_id=user.id,
        name=str(fields.get("name") or "piece")[:80],
        category=str(fields.get("category") or ""),
        color=[str(c)[:30] for c in (fields.get("color") or [])][:4],
        fabric=str(fields.get("fabric") or "")[:30],
        image_url=source_url,
        cloudinary_public_id="",
    )
    try:
        shot_url = await make_studio_shot(piece, review_photo=True)
        if not shot_url:
            raise RuntimeError("no image returned")
        stored = await upload_studio_preview(shot_url, str(user.id))
    except Exception:
        await usage_service.release(user, "studio_shots")
        raise

    if attempt is None:
        attempt = StudioTry(user_id=user.id, session=session)
    elif attempt.shot_public_id:
        # The member only ever chooses between the newest shot and their own photo
        try:
            await delete_wardrobe_item(attempt.shot_public_id)
        except Exception:
            logger.exception("Couldn't delete replaced studio preview %s", attempt.shot_public_id)
    attempt.tries += 1
    attempt.shot_public_id = stored["public_id"]
    await attempt.save()
    return {
        "url": stored["url"],
        "public_id": stored["public_id"],
        "regenerations_left": max(0, FIRST_AND_REGENERATIONS - attempt.tries),
    }


async def forget_tries(user_id, session: str) -> None:
    """The piece was saved or removed: its regeneration count goes. The shot itself is
    deleted by whoever saved or removed the piece."""
    from app.models.studio_try import StudioTry
    await StudioTry.find(StudioTry.user_id == user_id, StudioTry.session == session).delete()


async def sweep_old_tries(user_id) -> None:
    """Studio shots for pieces never saved (the window was closed) go after 8 days, a day
    after unreviewed uploads expire, so a piece still in review keeps its shot."""
    from app.models.studio_try import StudioTry
    cutoff = datetime.utcnow() - timedelta(days=8)
    old = await StudioTry.find(StudioTry.user_id == user_id, StudioTry.created_at < cutoff).to_list()
    for attempt in old:
        if attempt.shot_public_id:
            try:
                await delete_wardrobe_item(attempt.shot_public_id)
            except Exception:
                logger.exception("Couldn't delete old studio preview %s", attempt.shot_public_id)
        await attempt.delete()
