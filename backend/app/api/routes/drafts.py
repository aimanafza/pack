"""Bulk upload: photos go up one at a time into a batch, Claude reads each in the
background, and the review screen polls the drafts until they're ready."""

import logging
import re
from typing import List, Optional

from beanie import PydanticObjectId
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.api.deps import get_current_user
from app.core.plans import limits_for
from app.models.user import User
from app.models.wardrobe_draft import DraftFields, WardrobeDraft
from datetime import datetime

from app.services import draft_service, usage_service
from app.services.cloudinary_service import upload_draft_photo
from app.services.studio_service import StudioLimitReached, own_upload, preview_studio_shot
from app.api.errors import friendly_error

logger = logging.getLogger(__name__)

router = APIRouter()

MAX_PHOTO_BYTES = 10 * 1024 * 1024  # Cloudinary's free plan limit per image
_BATCH_ID = re.compile(r"^[A-Za-z0-9-]{8,64}$")
# Drafts the member can still change: read (or failed to read), or failed to save
EDITABLE = ("ready", "failed", "save_failed")


def _draft_out(draft: WardrobeDraft) -> dict:
    data = draft.model_dump(exclude={"user_id"})
    data["id"] = str(draft.id)
    data["item_id"] = str(draft.item_id) if draft.item_id else None
    return data


async def _own_draft(draft_id: str, user: User) -> WardrobeDraft:
    try:
        draft = await WardrobeDraft.get(PydanticObjectId(draft_id))
    except Exception:
        draft = None
    if not draft or draft.user_id != user.id:
        raise HTTPException(status_code=404, detail="That photo isn't in your uploads anymore.")
    return draft


@router.post("/")
async def add_draft_photo(
    background_tasks: BackgroundTasks,
    batch_id: str = Form(...),
    image: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    if not _BATCH_ID.match(batch_id):
        raise HTTPException(status_code=400, detail="Start a new upload and try again.")
    if not (image.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="That file isn't a photo. Choose a JPG, PNG or HEIC image.")
    data = await image.read()
    if len(data) > MAX_PHOTO_BYTES:
        raise HTTPException(status_code=413, detail="That photo is over 10 MB. Choose a smaller one.")

    # A batch holds at most what the plan allows. The monthly item limit isn't checked here:
    # review costs no background removal, so it only applies when items are added (confirm).
    in_batch = await WardrobeDraft.find(
        WardrobeDraft.user_id == current_user.id, WardrobeDraft.batch_id == batch_id
    ).count()
    per_batch = limits_for(current_user)["photos_per_batch"]
    if in_batch >= per_batch:
        raise HTTPException(status_code=400, detail=f"One upload can hold up to {per_batch} photos.")
    if not await usage_service.reserve(current_user, "photos_read"):
        raise HTTPException(status_code=429, detail=usage_service.reads_limit_message(current_user))

    try:
        stored = await upload_draft_photo(data, str(current_user.id))
    except Exception:
        await usage_service.release(current_user, "photos_read")
        logger.exception("Draft photo upload failed for user %s", current_user.id)
        raise HTTPException(status_code=502, detail="We couldn't upload that photo. Try again in a moment.")

    draft = WardrobeDraft(
        user_id=current_user.id,
        batch_id=batch_id,
        image_url=stored["url"],
        image_public_id=stored["public_id"],
    )
    await draft.insert()
    background_tasks.add_task(draft_service.read_draft, draft.id)
    return {"success": True, "data": _draft_out(draft), "message": ""}


@router.get("/")
async def list_drafts(
    background_tasks: BackgroundTasks,
    batch_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    """The review screen polls this. Without a batch_id it returns every unsaved draft,
    which is how the wardrobe knows to say "Your items are ready to review"."""
    await draft_service.sweep_expired(current_user.id)
    for draft_id in await draft_service.requeue_stale(current_user.id):
        background_tasks.add_task(draft_service.read_draft, draft_id)
    for draft_id in await draft_service.stale_saves(current_user.id):
        background_tasks.add_task(draft_service.save_draft, draft_id)

    query = [WardrobeDraft.user_id == current_user.id]
    if batch_id:
        query.append(WardrobeDraft.batch_id == batch_id)
    else:
        query.append({"status": {"$ne": "saved"}})
    drafts = await WardrobeDraft.find(*query).sort("created_at").to_list()
    return {"success": True, "data": [_draft_out(d) for d in drafts], "message": ""}


class ConfirmBody(BaseModel):
    draft_ids: List[str]


@router.post("/confirm")
async def confirm_drafts(
    body: ConfirmBody,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
):
    """Add reviewed drafts to the wardrobe. Answers right away; the items are saved
    (background removed) a few at a time and the review screen polls for progress."""
    try:
        ids = [PydanticObjectId(i) for i in body.draft_ids]
    except Exception:
        raise HTTPException(status_code=400, detail="Some of those photos couldn't be found. Refresh and try again.")
    drafts = await WardrobeDraft.find(
        {"_id": {"$in": ids}},
        WardrobeDraft.user_id == current_user.id,
        {"status": {"$in": ["ready", "failed", "save_failed"]}},
    ).to_list()
    if not drafts:
        raise HTTPException(status_code=400, detail="Nothing here is ready to add yet.")
    incomplete = [d for d in drafts if draft_service.missing_field(d.fields)]
    if incomplete:
        count = len(incomplete)
        raise HTTPException(
            status_code=400,
            detail=(
                "1 piece needs details first. Fill it in or remove it, then try again."
                if count == 1
                else f"{count} pieces need details first. Fill them in or remove them, then try again."
            ),
        )

    room = await usage_service.wardrobe_room(current_user)
    if room < len(drafts):
        raise HTTPException(status_code=403, detail=usage_service.wardrobe_full_message(current_user, room, len(drafts)))
    if not await usage_service.reserve(current_user, "items_added", len(drafts)):
        usage = await usage_service.summary(current_user)
        left = usage["items"]["left"]
        detail = (
            usage_service.items_limit_message(current_user)
            if left == 0
            else f"You can add {left} more {'item' if left == 1 else 'items'} this month. Remove a few photos, then try again."
        )
        raise HTTPException(status_code=429, detail=detail)

    now = datetime.utcnow()
    for draft in drafts:
        await draft.set({"status": "saving", "error": "", "updated_at": now})
        background_tasks.add_task(draft_service.save_draft, draft.id)
    return {"success": True, "data": {"count": len(drafts)}, "message": ""}


@router.patch("/{draft_id}")
async def update_draft(draft_id: str, fields: DraftFields, current_user: User = Depends(get_current_user)):
    """Save the user's edits so they survive leaving the page."""
    draft = await _own_draft(draft_id, current_user)
    if draft.status not in EDITABLE:
        raise HTTPException(status_code=409, detail="Wait until this photo has been read, then edit it.")
    await draft.set({"fields": fields.model_dump(), "updated_at": datetime.utcnow()})
    return {"success": True, "data": _draft_out(draft), "message": "Saved"}


@router.post("/{draft_id}/studio")
async def make_draft_studio_shot(draft_id: str, current_user: User = Depends(get_current_user)):
    """Make (or remake) the studio shot of a piece in review, shown before it's added.
    Up to three regenerations per piece."""
    draft = await _own_draft(draft_id, current_user)
    if draft.status not in EDITABLE:
        raise HTTPException(status_code=409, detail="Wait until this photo has been read, then try the studio shot.")
    if not own_upload(draft.image_public_id, draft.image_url, current_user.id):
        raise HTTPException(status_code=400, detail="Upload this photo again, then try the studio shot.")
    try:
        shot = await preview_studio_shot(current_user, str(draft.id), draft.image_url, draft.fields.model_dump())
    except StudioLimitReached as e:
        raise HTTPException(status_code=429, detail=str(e))
    except Exception as e:
        raise friendly_error("Studio shot", "The studio shot didn't come through. Try again in a minute.") from e
    await draft.set({"studio_url": shot["url"], "studio_public_id": shot["public_id"], "use_studio": True,
                     "studio_left": shot["regenerations_left"], "updated_at": datetime.utcnow()})
    return {"success": True, "data": _draft_out(draft), "message": "Studio shot ready"}


class UseStudioBody(BaseModel):
    use: bool


@router.patch("/{draft_id}/studio")
async def choose_draft_photo(draft_id: str, body: UseStudioBody, current_user: User = Depends(get_current_user)):
    """Which photo the piece keeps: the studio shot or their own."""
    draft = await _own_draft(draft_id, current_user)
    if draft.status not in EDITABLE or not draft.studio_url:
        raise HTTPException(status_code=409, detail="Make the studio shot first.")
    await draft.set({"use_studio": body.use, "updated_at": datetime.utcnow()})
    return {"success": True, "data": _draft_out(draft), "message": "Saved"}


@router.post("/{draft_id}/photo")
async def crop_draft_photo(draft_id: str, image: UploadFile = File(...), current_user: User = Depends(get_current_user)):
    """The member cropped the photo: the crop replaces it. The details stay as they are."""
    draft = await _own_draft(draft_id, current_user)
    if draft.status not in EDITABLE:
        raise HTTPException(status_code=409, detail="Wait until this photo has been read, then crop it.")
    if not (image.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="That file isn't a photo. Crop it again.")
    data = await image.read()
    if len(data) > MAX_PHOTO_BYTES:
        raise HTTPException(status_code=413, detail="That photo is over 10 MB. Crop it smaller.")
    try:
        stored = await upload_draft_photo(data, str(current_user.id))
    except Exception:
        logger.exception("Cropped draft photo upload failed for user %s", current_user.id)
        raise HTTPException(status_code=502, detail="The crop didn't upload. Try again in a moment.")
    await draft_service.replace_photo(draft, stored)
    return {"success": True, "data": _draft_out(draft), "message": "Cropped"}


@router.delete("/{draft_id}")
async def discard_draft(draft_id: str, background_tasks: BackgroundTasks, current_user: User = Depends(get_current_user)):
    """Remove one photo from the batch. Its read still counts; Claude already did the work.
    The photo files are deleted after answering, so the card goes straight away."""
    draft = await _own_draft(draft_id, current_user)
    if draft.status in ("saving", "saved"):
        raise HTTPException(status_code=409, detail="That item is already being added to your wardrobe.")
    await draft.delete()
    background_tasks.add_task(draft_service.drop_files, draft)
    return {"success": True, "data": None, "message": "Removed"}


class DiscardBody(BaseModel):
    draft_ids: List[str]


@router.post("/discard")
async def discard_drafts(body: DiscardBody, background_tasks: BackgroundTasks, current_user: User = Depends(get_current_user)):
    """Remove several photos at once (chosen with Select on the review screen)."""
    try:
        ids = [PydanticObjectId(i) for i in body.draft_ids[:100]]
    except Exception:
        raise HTTPException(status_code=400, detail="Choose the photos again.")
    drafts = await WardrobeDraft.find(
        {"_id": {"$in": ids}}, WardrobeDraft.user_id == current_user.id,
        {"status": {"$nin": ["saving", "saved"]}},
    ).to_list()
    for draft in drafts:
        await draft.delete()
    # One after another: pieces cut from one outfit photo share it, and each checks the rest
    async def drop_all():
        for draft in drafts:
            await draft_service.drop_files(draft)
    background_tasks.add_task(drop_all)
    return {"success": True, "data": {"removed": [str(d.id) for d in drafts]}, "message": "Removed"}
