from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    MONGODB_URL: str
    DATABASE_NAME: str = "pack_db"
    JWT_SECRET: str
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 10080
    # Optional until wardrobe/pack routes are built
    ANTHROPIC_API_KEY: str = ""
    CLOUDINARY_CLOUD_NAME: str = ""
    CLOUDINARY_API_KEY: str = ""
    CLOUDINARY_API_SECRET: str = ""
    FRONTEND_URL: str = "http://localhost:5173"

    FAL_API_KEY: str = ""
    OPENWEATHER_API_KEY: str = ""
    # Secondhand stores near the member on Shop. The section stays hidden until this is set.
    GOOGLE_PLACES_API_KEY: str = ""
    # Where Shop's online picks come from: "sample" (local development only), "sovrn"
    # (once approved), or empty for off
    CATALOG_PROVIDER: str = ""
    SOVRN_API_KEY: str = ""

    RESEND_API_KEY: str = ""

    # Voice note transcription — provider/model are config, not code, so
    # switching (e.g. to OpenAI) later is an env var change.
    TRANSCRIPTION_PROVIDER: str = "groq"
    TRANSCRIPTION_MODEL: str = "whisper-large-v3"
    GROQ_API_KEY: str = ""
    FRONTEND_URL: str = "http://localhost:5173"
    BACKEND_URL: str = "http://localhost:8000"
    WAITLIST_ADMIN_SECRET: str = ""
    WAITLIST_ADMIN_EMAIL: str = "aimanafzal47@gmail.com"
    EMAIL_FROM_USER: str = "hey@textpack.co"
    EMAIL_FROM_INTERNAL: str = "no-reply@textpack.co"
    # Where account requests from Settings (like deleting an account) are sent
    ACCOUNT_REQUESTS_EMAIL: str = "hey@textpack.co"
    # Calendar connections (OAuth apps). A provider whose keys are empty isn't offered;
    # a calendar link (Apple, iCloud, any .ics) needs no keys.
    GOOGLE_CALENDAR_CLIENT_ID: str = ""
    GOOGLE_CALENDAR_CLIENT_SECRET: str = ""
    MICROSOFT_CALENDAR_CLIENT_ID: str = ""
    MICROSOFT_CALENDAR_CLIENT_SECRET: str = ""

    class Config:
        env_file = ".env"
        env_ignore_empty = True
        extra = "ignore"


settings = Settings()
