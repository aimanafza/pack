from passlib.context import CryptContext

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


# The same rules the sign-up and reset forms show (frontend/src/utils/passwordRules.js).
PASSWORD_RULES = [
    ("at least 8 characters", lambda p: len(p) >= 8),
    ("a lowercase letter", lambda p: any(c.islower() for c in p)),
    ("an uppercase letter", lambda p: any(c.isupper() for c in p)),
    ("a number", lambda p: any(c.isdigit() for c in p)),
    ("a special character", lambda p: any(not c.isalnum() and not c.isspace() for c in p)),
]


def password_problem(password: str) -> str | None:
    """A sentence saying what the password still needs, or None if it's fine."""
    # bcrypt only reads the first 72 bytes, so longer passwords would be cut silently
    if len(password.encode("utf-8")) > 72:
        return "Use a password of 64 characters or fewer."
    missing = [label for label, ok in PASSWORD_RULES if not ok(password)]
    if not missing:
        return None
    if len(missing) == 1:
        return f"Your password needs {missing[0]}."
    return f"Your password needs {', '.join(missing[:-1])} and {missing[-1]}."

