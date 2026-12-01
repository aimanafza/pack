"""Where Shop's online picks come from.

A catalog answers one question, "what products match this gap?", and turns a product
into the link a shopper is sent to when they choose it. Providers:

- "sample": made-up products for building and testing Shop locally. Never use in
  production: the brands, prices and links are not real.
- "sovrn": Sovrn Commerce's product search, once PACK is approved and has a key.
- "": off. Shop shows its "picks are on the way" state.

Rules that hold for every provider (see the affiliate notes in the PACK plan):
- Searches are generic ("camel wool trousers"); no member's wardrobe or profile is sent.
- An affiliate link is made only in `click_url`, which only the /shop/go redirect calls,
  and only after a shopper taps "View". Nothing is fetched or set on page load.
"""

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import List, Optional

from app.core.config import settings

SAMPLE_FILE = Path(__file__).resolve().parent.parent / "assets" / "sample_catalog.json"


@dataclass
class Product:
    id: str
    brand: str
    name: str
    category: str            # top | bottom | dress | outerwear | shoes | bag | accessory
    colours: List[str]
    fabric: str
    price: float
    currency: str
    url: str                 # the product page, without any affiliate tracking
    image_url: str = ""
    country: str = ""
    independent: bool = False
    tags: List[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


class CatalogNotReady(Exception):
    """The provider is chosen but can't be used yet (no key, not approved)."""


class SampleCatalog:
    name = "sample"
    is_sample = True

    def __init__(self):
        rows = json.loads(SAMPLE_FILE.read_text())
        self.products = [Product(**r) for r in rows]
        self.by_id = {p.id: p for p in self.products}

    async def search(self, category: str, words: List[str], limit: int = 50) -> List[Product]:
        words = [w.lower() for w in words if w]
        hits = [p for p in self.products if not category or p.category == category]
        if words:
            def matches(p: Product) -> int:
                text = " ".join([p.name, p.fabric, *p.colours, *p.tags]).lower()
                return sum(w in text for w in words)
            hits = sorted(hits, key=matches, reverse=True)
        return hits[:limit]

    async def get(self, product_id: str) -> Optional[Product]:
        return self.by_id.get(product_id)

    def click_url(self, product: Product, click_id: str) -> str:
        # Sample products have no affiliate program; the shopper goes straight to the page
        return product.url


class SovrnCatalog:
    """Sovrn Commerce product search. Waiting on approval and an API key; the search
    and link calls go here once PACK has access."""
    name = "sovrn"
    is_sample = False

    async def search(self, category: str, words: List[str], limit: int = 50) -> List[Product]:
        raise CatalogNotReady("Sovrn Commerce access isn't set up yet.")

    async def get(self, product_id: str) -> Optional[Product]:
        raise CatalogNotReady("Sovrn Commerce access isn't set up yet.")

    def click_url(self, product: Product, click_id: str) -> str:
        raise CatalogNotReady("Sovrn Commerce access isn't set up yet.")


def get_catalog():
    """The catalog this server uses, or None when online picks are off."""
    provider = (settings.CATALOG_PROVIDER or "").lower()
    if provider == "sample":
        return SampleCatalog()
    if provider == "sovrn":
        return SovrnCatalog()
    return None
