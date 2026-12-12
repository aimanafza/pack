from beanie import Document, Indexed
from pydantic import BaseModel, Field
from datetime import datetime
from typing import List, Dict, Annotated, Optional
from app.models.daily import DailyStylingPrefs, StyleInsights, WornHistoryEntry


class ShoppingProfile(BaseModel):
    archetype: str = ""             # Curator | Explorer | Nostalgic | Trend Chaser
    archetype_confidence: float = 0.0
    style_expansion_intentions: List[str] = []
    impulse_ratio: float = 0.0
    total_analyses: int = 0
    total_bought: int = 0
    last_updated: Optional[datetime] = None


class UserPreferences(BaseModel):
    # How they identify: woman, man, non-binary, or their own words. Every image of
    # them (avatar, looks, the dashboard picture) is drawn to match.
    gender: str = Field("", max_length=40)
    style_aesthetics: List[str] = []
    fit_preference: str = ""
    colors_to_avoid: List[str] = []
    dresses_for: List[str] = []
    climate_preference: str = ""
    stylist_notes: str = ""


class StyleDNA(BaseModel):
    headline: str = ""
    color_palette: List[str] = []           # hex codes
    style_keywords: List[str] = []          # 3-5 descriptors
    category_breakdown: Dict[str, int] = {} # e.g. {"Tops": 8, "Bottoms": 4}
    signature_piece_ids: List[str] = []     # wardrobe item IDs
    style_gaps: List[str] = []              # 1-3 observations
    stylist_paragraph: str = ""             # 2-3 sentence editorial description
    generated_at: datetime = Field(default_factory=datetime.utcnow)


class AvatarAppearance(BaseModel):
    hair_color: str = ""
    hair_texture: str = ""
    hair_length: str = ""
    skin_tone: str = ""
    face_shape: str = ""
    body_silhouette: str = ""
    notable_features: str = ""
    hijab: bool = False
    # Copied from their preferences so every image prompt that has the avatar has it too
    gender: str = ""


class AvatarFitProfile(BaseModel):
    shirt_size: str = ""
    waist_size: str = ""
    dress_size: str = ""
    height: str = ""
    inseam: str = ""


class AvatarPreferences(BaseModel):
    makeup: str = ""
    vibe: str = ""
    # What the base avatar wears: a key from BASE_OUTFITS in claude_service
    base_outfit: str = ""
    features_to_preserve: List[str] = []


class Avatar(BaseModel):
    base_url: str = ""
    variation_urls: List[str] = []
    generated_at: datetime = Field(default_factory=datetime.utcnow)
    generation_prompt: str = ""
    fit_profile: AvatarFitProfile = Field(default_factory=AvatarFitProfile)
    appearance: AvatarAppearance = Field(default_factory=AvatarAppearance)
    preferences: AvatarPreferences = Field(default_factory=AvatarPreferences)


class CalendarLink(BaseModel):
    """The member's connected calendar, read so each day's look suits their plans.
    Secrets (refresh tokens, private calendar links) are stored encrypted."""
    provider: str = ""            # google | outlook | ics, "" when none is connected
    account: str = ""             # the calendar's account email, or the link's host, for display
    connected_at: Optional[datetime] = None
    secret: str = ""              # encrypted refresh token or calendar link
    last_error: str = ""          # why the last read failed, so Settings can say reconnect


class User(Document):
    email: Annotated[str, Indexed(unique=True)]
    password_hash: str
    name: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
    # When the person finished (or skipped) onboarding; None while it's still to do
    onboarded_at: Optional[datetime] = None
    # The onboarding step they last reached, so another device picks up at the same place
    onboarding_step: Optional[str] = None
    profile_picture: Optional[str] = None
    preferences: UserPreferences = Field(default_factory=UserPreferences)
    style_dna: Optional[StyleDNA] = None
    avatar: Optional[Avatar] = None
    reset_code: Optional[str] = None
    reset_code_expires: Optional[datetime] = None
    dashboard_carpet_url: Optional[str] = None
    carpet_generation_started_at: Optional[datetime] = None
    # Every distinct look (as a sorted piece-id signature) the user had when the current
    # dashboard picture was made. Three new looks beyond these make a new picture.
    carpet_seen_looks: Optional[List[str]] = None
    plan: str = "free"  # key into app.core.plans.PLAN_LIMITS
    # A wardrobe size set for one account (e.g. the team's own), over the plan's limit
    wardrobe_max_override: Optional[int] = None
    weight_unit: str = "kg"  # kg | lb, display only: weights are always stored in grams
    height_unit: str = "in"  # cm | in, display only: heights are stored as the feet-and-inch range
    # When they asked (from Settings) for their account to be deleted; handled by hand
    deletion_requested_at: Optional[datetime] = None
    daily_styling_prefs: DailyStylingPrefs = Field(default_factory=DailyStylingPrefs)
    calendar: CalendarLink = Field(default_factory=CalendarLink)
    style_insights: StyleInsights = Field(default_factory=StyleInsights)
    worn_history: List[WornHistoryEntry] = Field(default_factory=list)
    shopping_profile: ShoppingProfile = Field(default_factory=ShoppingProfile)
    extension_connected: bool = False
    # The Chrome extension is in testing: only accounts given access can use it
    extension_access: bool = False
    # False when the member turned location off in Settings: PACK styles for typical
    # weather and keeps no location for them
    location_on: bool = True

    class Settings:
        name = "users"
