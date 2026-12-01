from datetime import datetime
from typing import List

from beanie import Document, Indexed, PydanticObjectId
from pydantic import BaseModel, Field


class WardrobeGap(BaseModel):
    rank: int
    name: str
    reason: str
    category: str = ""
    works_with_count: int = 0


class ShopGaps(Document):
    """What a member's wardrobe is missing, kept until the wardrobe changes so Shop
    doesn't pay for the same read every visit."""
    user_id: Indexed(PydanticObjectId, unique=True)
    signature: str            # which wardrobe this was written for
    gaps: List[WardrobeGap] = []
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "shop_gaps"


class ShopPick(BaseModel):
    product_id: str
    gap: str
    reason: str = ""
    unlocks: int = 0


class ShopPicks(Document):
    """A member's ranked online picks, kept until their gaps or the catalog change."""
    user_id: Indexed(PydanticObjectId, unique=True)
    key: str                  # gaps signature + catalog it was built from
    picks: List[ShopPick] = []
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "shop_picks"


class ShopClick(Document):
    """One tap on "View": the only moment an affiliate link is made. Reconciled
    later against the network's conversion report by this record's id (the sub-ID)."""
    user_id: Indexed(PydanticObjectId)
    product_id: str
    catalog: str
    gap: str = ""
    at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "shop_clicks"
