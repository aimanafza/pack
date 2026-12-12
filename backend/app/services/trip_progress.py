"""How far along a trip's packing list and looks are, so the waiting screen shows real
progress. One small record per trip, written at each step and read while the app waits."""

from datetime import datetime

from app.models.trip import Trip

# Where each step starts, out of 100. Building looks and picturing them take longest.
STEPS = {
    "wardrobe": (3, "Reading your wardrobe"),
    "weather": (10, "Checking the weather"),
    "styling": (18, "Putting your looks together"),
    "checking": (55, "Checking the weight and the space"),
    "picturing": (65, "Picturing your looks"),
    "done": (100, "Ready"),
}


def _collection():
    # Lives next to the trips; keyed by trip id
    return Trip.get_motor_collection().database["trip_progress"]


async def mark(trip_id, step: str, done: int = 0, total: int = 0) -> None:
    percent, label = STEPS[step]
    if step == "picturing" and total:
        percent = 65 + round(35 * done / total)
        label = f"Picturing your looks, {done} of {total} ready"
    await _collection().update_one(
        {"_id": str(trip_id)},
        {"$set": {"step": step, "percent": percent, "label": label, "done": done, "total": total,
                  "updated_at": datetime.utcnow()}},
        upsert=True,
    )


async def read(trip_id) -> dict:
    row = await _collection().find_one({"_id": str(trip_id)}) or {}
    return {
        "step": row.get("step", ""), "percent": row.get("percent", 0), "label": row.get("label", ""),
        "done": row.get("done", 0), "total": row.get("total", 0),
        "updated_at": row["updated_at"].isoformat() + "Z" if row.get("updated_at") else None,
    }
