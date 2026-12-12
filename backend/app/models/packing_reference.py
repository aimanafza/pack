from beanie import Document
from pydantic import Field
from datetime import datetime
from typing import List
from pymongo import IndexModel


class PackingReference(Document):
    """A fact about packing researched on the web once and shared by every user,
    e.g. how many litres a carry-on holds. Saved so the search never runs twice."""

    key: str                       # e.g. "bag_space_v1"
    data: dict = {}
    sources: List[str] = []
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "packing_references"
        indexes = [IndexModel("key", unique=True)]
