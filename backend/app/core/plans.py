# What each PACK plan allows. Paid plans get their own entry here when they exist;
# everything that enforces a limit reads it from this table.
PLAN_LIMITS = {
    "free": {
        # Each new item costs a Cloudinary background removal (~76 transformations)
        "items_per_month": 100,
        # Photos Claude reads to autofill, including ones never saved; twice the item limit
        "photo_reads_per_month": 200,
        "photos_per_batch": 30,
        # Each studio shot is one paid image generation
        "studio_shots_per_month": 40,
        # Pieces in the wardrobe at once; more comes with a paid plan
        "wardrobe_max": 20,
    },
}

# While PACK is in testing, every member can keep up to this many pieces (over the free
# plan's 20). Set to None at launch, when the free plan's own limit applies.
TESTING_WARDROBE_MAX = 25


def limits_for(user) -> dict:
    return PLAN_LIMITS.get(getattr(user, "plan", "free"), PLAN_LIMITS["free"])
