import logging

from fastapi import HTTPException

logger = logging.getLogger("pack.errors")


def friendly_error(where: str, message: str, status_code: int = 500) -> HTTPException:
    """Log the real failure for us and hand the person a message they can act on.

    Call inside an `except` block so the traceback is logged. Provider errors (bad
    keys, rate limits, request ids) stay in the server logs and never reach the page.
    """
    logger.exception("%s failed", where)
    return HTTPException(status_code=status_code, detail=message)
