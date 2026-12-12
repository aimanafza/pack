"""Reading where things are in a wardrobe photo: cutting an outfit photo into its
pieces, the crop PACK suggests, and when to suggest a studio shot instead."""

from typing import Optional

PAD = 0.06          # breathing room around a piece cut from an outfit photo
MIN_SIDE = 0.08     # a "piece" smaller than this share of the photo is noise
MAX_PIECES = 6

CATEGORIES = {"top", "bottom", "dress", "outerwear", "shoes", "bag", "accessory"}

# What the review card says about a photo, and whether a studio shot starts ticked
ADVICE = {
    "worn": "Cut from your outfit photo. A studio shot gives this piece a clean photo of its own.",
    "cluttered": "The background is busy. A studio shot gives this piece a clean photo.",
    "cropped": "Part of the piece looks cut off or small in the frame. Crop it, or let PACK make a studio shot.",
}


def clean_box(box) -> Optional[list]:
    """[left, top, right, bottom] as fractions, put in order and kept inside the photo."""
    if not isinstance(box, (list, tuple)) or len(box) != 4:
        return None
    try:
        left, top, right, bottom = (min(1.0, max(0.0, float(v))) for v in box)
    except (TypeError, ValueError):
        return None
    left, right = sorted((left, right))
    top, bottom = sorted((top, bottom))
    if right - left < MIN_SIDE or bottom - top < MIN_SIDE:
        return None
    return [round(left, 4), round(top, 4), round(right, 4), round(bottom, 4)]


def pieces_of(result: dict) -> list:
    """The separate pieces in an outfit photo, or [] when it's a photo of one item."""
    found = []
    for piece in (result.get("pieces") or [])[:MAX_PIECES]:
        if not isinstance(piece, dict):
            continue
        box = clean_box(piece.get("box"))
        name = str(piece.get("name") or "").strip()[:60]
        if not box or not name:
            continue
        category = str(piece.get("category") or "").lower().strip()
        found.append({"name": name, "category": category if category in CATEGORIES else "", "box": box})
    return found if len(found) >= 2 else []


def padded(box: list, pad: float = PAD) -> list:
    left, top, right, bottom = box
    return [max(0.0, left - pad), max(0.0, top - pad), min(1.0, right + pad), min(1.0, bottom + pad)]


def crop_url(image_url: str, box: list, size: Optional[list]) -> str:
    """A Cloudinary URL of just this part of the photo. Needs the photo's pixel size;
    without it the whole photo is used."""
    marker = "/image/upload/"
    if marker not in image_url or not size:
        return image_url
    width, height = size
    left, top, right, bottom = box
    x, y = int(left * width), int(top * height)
    w, h = max(1, int((right - left) * width)), max(1, int((bottom - top) * height))
    head, tail = image_url.split(marker, 1)
    return f"{head}{marker}c_crop,x_{x},y_{y},w_{w},h_{h}/{tail}"


def advice_for(result: dict, from_outfit: bool) -> str:
    if from_outfit:
        return "worn"
    if result.get("cluttered"):
        return "cluttered"
    if result.get("badly_cropped"):
        return "cropped"
    return ""
