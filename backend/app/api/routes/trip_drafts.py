"""Trips in progress, saved when the member steps away from New trip for ten minutes
or leaves it with Back. Shown under Drafts on Plan."""

import json
from datetime import datetime

from beanie import PydanticObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api.deps import get_current_user
from app.models.trip_draft import TripDraft
from app.models.user import User

router = APIRouter()

MAX_FORM_BYTES = 200_000   # the form without photos is a few kilobytes
MAX_DRAFTS = 20            # the oldest go first past this


class DraftBody(BaseModel):
    form: dict


def _text(form: dict, key: str, limit: int) -> str:
    value = form.get(key)
    return value.strip()[:limit] if isinstance(value, str) else ""


def _apply(draft: TripDraft, form: dict) -> None:
    if len(json.dumps(form)) > MAX_FORM_BYTES:
        raise HTTPException(status_code=413, detail="This trip is too large to save as a draft.")
    draft.form = form
    draft.name = _text(form, "name", 120)
    draft.destination = _text(form, "destination", 120)
    draft.start_date = _text(form, "startDate", 10)
    draft.end_date = _text(form, "endDate", 10)
    draft.updated_at = datetime.utcnow()


def _out(draft: TripDraft) -> dict:
    return {
        "id": str(draft.id),
        "form": draft.form,
        "name": draft.name,
        "destination": draft.destination,
        "start_date": draft.start_date,
        "end_date": draft.end_date,
        "updated_at": draft.updated_at.isoformat() + "Z",
    }


async def _own(draft_id: str, user: User) -> TripDraft:
    try:
        draft = await TripDraft.get(PydanticObjectId(draft_id))
    except Exception:
        draft = None
    if not draft or draft.user_id != user.id:
        raise HTTPException(status_code=404, detail="That draft isn't saved anymore.")
    return draft


@router.get("")
async def list_drafts(current_user: User = Depends(get_current_user)):
    drafts = await TripDraft.find(TripDraft.user_id == current_user.id).sort(-TripDraft.updated_at).to_list()
    return {"success": True, "data": [_out(d) for d in drafts], "message": ""}


@router.post("")
async def create_draft(body: DraftBody, current_user: User = Depends(get_current_user)):
    draft = TripDraft(user_id=current_user.id)
    _apply(draft, body.form)
    await draft.insert()
    # Keep the list short: the oldest drafts go past the limit
    extra = await TripDraft.find(TripDraft.user_id == current_user.id).sort(-TripDraft.updated_at).skip(MAX_DRAFTS).to_list()
    for old in extra:
        await old.delete()
    return {"success": True, "data": _out(draft), "message": "Saved to your drafts"}


@router.put("/{draft_id}")
async def update_draft(draft_id: str, body: DraftBody, current_user: User = Depends(get_current_user)):
    draft = await _own(draft_id, current_user)
    _apply(draft, body.form)
    await draft.save()
    return {"success": True, "data": _out(draft), "message": "Draft saved"}


@router.delete("/{draft_id}")
async def delete_draft(draft_id: str, current_user: User = Depends(get_current_user)):
    draft = await _own(draft_id, current_user)
    await draft.delete()
    return {"success": True, "data": {"id": draft_id}, "message": "Draft deleted"}
