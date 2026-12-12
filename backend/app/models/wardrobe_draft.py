from datetime import datetime
from typing import List, Optional

from beanie import Document, PydanticObjectId
from pydantic import BaseModel, Field
from pymongo import IndexModel


class DraftFields(BaseModel):
    """What the add-item form holds, filled in by Claude and edited by the user."""

    name: str = ""
    category: str = ""
    subcategory: str = ""
    color: List[str] = []
    fabric: str = ""
    formality: List[str] = []
    occasions: List[str] = []
    season: List[str] = []
    notes: str = ""
    weight_grams: int = 0


class WardrobeDraft(Document):
    """One photo from a bulk upload, waiting for the user to review it.

    Life of a draft: queued -> reading -> ready (or failed: the user fills it in),
    then on confirm: saving -> saved (or save_failed). The photo sits in a temporary
    Cloudinary folder until the item is saved or the draft is discarded."""

    user_id: PydanticObjectId
    batch_id: str
    status: str = "queued"
    image_url: str
    image_public_id: str
    fields: DraftFields = Field(default_factory=DraftFields)
    error: str = ""
    item_id: Optional[PydanticObjectId] = None
    # A piece cut from a photo of a whole outfit: which piece, and the photo it came from.
    # Such drafts share that photo (image_public_id), so it's deleted only with the last one.
    focus: str = ""
    split_from: str = ""
    # Where PACK found the item, [left, top, right, bottom] as fractions: the crop it suggests
    box: List[float] = []
    # Why a studio shot is suggested (worn | cluttered | cropped)
    photo_advice: str = ""
    # The studio shot made while reviewing (newest one), whether it's the photo they
    # chose, and how many regenerations are left for this piece
    studio_url: str = ""
    studio_public_id: str = ""
    use_studio: bool = False
    studio_left: int = 3
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "wardrobe_drafts"
        indexes = [
            IndexModel([("user_id", 1), ("batch_id", 1)]),
            IndexModel([("user_id", 1), ("status", 1)]),
        ]
