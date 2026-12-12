from datetime import datetime
from typing import List

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel


class WishlistItem(Document):
    """A piece the member is thinking about buying, saved from Shop: an online pick or a
    purchase check. Its details are copied in when saved, so it stays if the pick changes."""

    user_id: PydanticObjectId
    source: str                  # pick | check
    source_id: str               # the catalog product id, or the purchase check id
    name: str = ""
    brand: str = ""
    category: str = ""
    price: str = ""
    image_url: str = ""
    product_url: str = ""        # checks only; picks open through PACK's own link
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "wishlist_items"
        indexes = [IndexModel([("user_id", 1), ("source", 1), ("source_id", 1)], unique=True)]


class WishlistLook(Document):
    """The member's avatar wearing wishlist pieces together, with or without pieces they own."""

    user_id: PydanticObjectId
    wishlist_ids: List[str] = []
    wardrobe_ids: List[str] = []
    status: str = "dressing"     # dressing | ready | failed
    image_url: str = ""
    error: str = ""
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "wishlist_looks"
        indexes = [IndexModel([("user_id", 1), ("created_at", -1)])]
