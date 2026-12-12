from beanie import Document, PydanticObjectId
from pydantic import BaseModel, Field
from datetime import datetime, date
from typing import List, Optional

# A field below is called `date`, which would hide the type inside its class
DateType = date


class ReservedItem(BaseModel):
    name: str
    weight_grams: int = 0


class BagEntry(BaseModel):
    bag_id: str
    bag_type: str  # carry_on | checked | handbag | backpack
    label: str
    weight_limit_grams: int
    empty_bag_weight_grams: int
    available_grams: int  # computed: limit - empty
    no_limit: bool = False  # e.g. a backpack nobody weighs; then the limit fields are 0


def weight_unlimited(trip) -> bool:
    """True when nothing caps what the traveller can bring: no bags given, or a bag with no limit."""
    return not trip.bags or any(b.no_limit for b in trip.bags)


class PackingItem(BaseModel):
    wardrobe_item_id: Optional[str] = None
    name: str
    category: str
    image_url: Optional[str] = None
    checked: bool = False
    in_wardrobe: bool = False
    estimated_weight_kg: float = 0.0   # weight of this item for dedup calculation


class DesignRationale(BaseModel):
    silhouette: str = ""    # proportion logic
    color_story: str = ""   # palette and why it works
    occasion_fit: str = ""  # what this outfit handles
    the_detail: str = ""    # the one element that elevates the whole look


class Outfit(BaseModel):
    name: str                                    # display name (maps from day_label)
    occasion: str = ""                           # occasion type (maps from occasion_tag)
    items: List[PackingItem] = []
    styling_note: str = ""                       # kept for backward compat
    # new fields
    outfit_id: str = ""
    day_label: str = ""                          # e.g. "DAY 1 — ARRIVAL & SETTLING IN"
    occasion_tag: str = ""                       # e.g. "TRAVEL / CASUAL SIGHTSEEING"
    styling_notes: str = ""                      # elevated editorial version
    design_rationale: Optional[DesignRationale] = None
    style_gaps: List[str] = []                   # items not in wardrobe that would complete the look
    total_weight: float = 0.0
    weight_note: str = ""              # e.g. "1.4kg — lightest outfit, ideal for travel days"
    # What the traveller wears on the journey: worn, not packed, and it is Day 1's look
    travel_outfit: bool = False
    generated_image_url: Optional[str] = None
    lookbook_image_url: Optional[str] = None


class PackingList(BaseModel):
    generated_at: datetime = Field(default_factory=datetime.utcnow)
    stylist_note: str = ""           # kept for backward compat
    packing_summary: str = ""        # editorial overview of the full packing strategy
    outfits: List[Outfit] = []
    essentials: List[str] = []
    raw_items: List[PackingItem] = []
    # Weight totals — calculated server-side from unique items across all outfits
    packing_weight_total: float = 0.0  # sum of UNIQUE item weights (deduped by wardrobe_item_id)
    weight_budget: float = 0.0         # available_clothing_weight_grams / 1000
    weight_remaining: float = 0.0
    weight_status: str = "under"       # under | at_limit | over
    unique_item_count: int = 0         # how many physical items to actually pack
    versatility_note: str = ""         # e.g. "Your jeans work across 3 outfits"
    # Space: what the bags hold and what the unique pieces need, in litres
    space_litres: float = 0.0          # usable space across the trip's bags (0 = no bags given)
    space_used_litres: float = 0.0     # packed pieces, less the coat and shoes worn to travel
    space_note: str = ""               # e.g. "Fills about 70% of your bags' space"


class BagPlan(BaseModel):
    bag_id: str
    label: str
    bag_type: str = ""
    item_keys: List[str] = []       # wardrobe_item_id, item name, or "reserved:<name>"
    weight_grams: int = 0           # contents only, computed server-side
    available_grams: int = 0        # what the bag can hold after its own weight
    note: str = ""                  # how to pack this bag


class PackingPlan(BaseModel):
    generated_at: datetime = Field(default_factory=datetime.utcnow)
    signature: str = ""             # items + bags the plan was made for; a change means it's stale
    bags: List[BagPlan] = []
    tips: List[str] = []
    over_by_grams: int = 0          # how far the whole load is over every bag's capacity


class AnchorItem(BaseModel):
    item_id: str          # wardrobe item ObjectId as string
    note: str = ""        # optional styling note from the user


class InspirationImage(BaseModel):
    url: str
    cloudinary_public_id: str


class VibeAnalysis(BaseModel):
    summary: str
    style_keywords: List[str] = []
    color_palette: List[str] = []
    formality_level: str = ""
    avoid: List[str] = []
    raw_analysis: str = ""


class TripPlace(BaseModel):
    """Where the trip goes, as the place search understood it."""
    name: str = ""
    country: str = ""
    latitude: float = 0.0
    longitude: float = 0.0


class DayWeather(BaseModel):
    """One day's weather at the destination. `source` is "forecast" within about two
    weeks of the date, and "typical" (the same dates last year) before that."""
    date: DateType
    high_c: Optional[float] = None
    low_c: Optional[float] = None
    condition: str = ""
    rain_chance: Optional[int] = None
    source: str = "forecast"


class ItineraryDay(BaseModel):
    """One day of plans, read from an uploaded itinerary or typed in."""
    date: Optional[DateType] = None
    plans: str = ""


class PackingRule(BaseModel):
    """A limit the traveller set, e.g. at most 1 outerwear piece for the whole trip."""
    category: str
    max_count: int
    said: str = ""  # their words, e.g. "only one coat"


class Trip(Document):
    user_id: PydanticObjectId
    name: str
    destination: str
    start_date: date
    end_date: date
    duration_days: int
    occasions: List[str] = []
    climate: str = ""  # older trips only; new trips get real weather in `forecast`
    notes: str = ""
    place: Optional[TripPlace] = None
    forecast: List[DayWeather] = []
    forecast_updated_at: Optional[datetime] = None
    itinerary_summary: str = ""
    itinerary_days: List[ItineraryDay] = []
    packing_rules: List[PackingRule] = []
    inspiration_images: List[InspirationImage] = []
    vibe_analysis: Optional[VibeAnalysis] = None
    packing_list: Optional[PackingList] = None
    packing_plan: Optional[PackingPlan] = None
    approved_outfits: List[str] = []
    rejected_outfits: List[str] = []
    bags: List[BagEntry] = []
    reserved_items: List[ReservedItem] = []
    anchor_items: List[AnchorItem] = []
    available_clothing_weight_grams: int = 0
    weight_unit: str = "kg"
    created_at: datetime = Field(default_factory=datetime.utcnow)
    status: str = "planning"

    class Settings:
        name = "trips"
