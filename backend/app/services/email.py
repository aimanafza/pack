import resend
from app.core.config import settings


def _bare(address: str) -> str:
    """hey@textpack.co, whether the setting is written with a name or without one."""
    return address.split("<")[-1].rstrip(">").strip()


def _with_name(address: str) -> str:
    """Pack <hey@textpack.co>, so the inbox shows a name rather than a bare address."""
    return address if "<" in address else f"Pack <{address}>"


def _send(to: str, subject: str, html: str, text: str, from_address: str) -> None:
    """Every email goes out with a plain-text copy alongside the HTML. Mail providers
    treat HTML-only mail as more likely to be spam, and some people read plain text."""
    resend.api_key = settings.RESEND_API_KEY
    resend.Emails.send({
        "from": _with_name(from_address),
        "to": [to],
        "reply_to": _bare(settings.EMAIL_FROM_USER),
        "subject": subject,
        "html": html,
        "text": text,
    })


def send_waitlist_notification(applicant_email: str) -> None:
    """Notify admin that someone joined the waitlist. Includes Approve and Reject buttons."""
    from urllib.parse import quote
    encoded = quote(applicant_email, safe="")
    secret = settings.WAITLIST_ADMIN_SECRET
    approve_url = f"{settings.BACKEND_URL}/waitlist/approve/{encoded}?secret={secret}"
    reject_url = f"{settings.BACKEND_URL}/waitlist/reject/{encoded}?secret={secret}"

    html = f"""
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; padding: 40px 32px; color: #1A1A18;">
      <p style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #9c9890; margin-bottom: 32px;">Pack waitlist request</p>
      <h2 style="font-size: 24px; font-weight: 400; margin: 0 0 16px;">New request from</h2>
      <p style="font-size: 18px; font-weight: 400; margin: 0 0 40px; color: #1A1A18;">{applicant_email}</p>
      <div style="display: flex; gap: 12px;">
        <a href="{approve_url}" style="display: inline-block; background: #1A1A18; color: #ffffff; font-family: sans-serif; font-size: 12px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.1em; padding: 12px 28px; text-decoration: none; margin-right: 12px;">Approve</a>
        <a href="{reject_url}" style="display: inline-block; background: #ffffff; color: #1A1A18; font-family: sans-serif; font-size: 12px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.1em; padding: 12px 28px; text-decoration: none; border: 1px solid #1A1A18;">Reject</a>
      </div>
    </div>
    """

    text = (
        f"New Pack waitlist request from {applicant_email}\n\n"
        f"Approve: {approve_url}\n"
        f"Reject: {reject_url}\n"
    )
    _send(settings.WAITLIST_ADMIN_EMAIL, "New Pack waitlist request", html, text, settings.EMAIL_FROM_INTERNAL)


def send_reset_code_email(email: str, code: str) -> None:
    html = f"""
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; padding: 40px 32px; color: #1A1A18;">
      <p style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #9c9890; margin-bottom: 32px;">PACK</p>
      <h2 style="font-size: 28px; font-weight: 300; margin: 0 0 16px;">Reset your password</h2>
      <p style="font-size: 15px; font-weight: 300; color: #5a5852; line-height: 1.6; margin: 0 0 24px;">
        Use the code below to reset your password. It expires in 15 minutes.
      </p>
      <p style="font-size: 36px; letter-spacing: 0.2em; font-family: sans-serif; font-weight: 600; margin: 0 0 32px;">{code}</p>
      <p style="font-size: 11px; font-family: sans-serif; color: #9c9890; line-height: 1.6;">
        If you didn't request this, you can ignore this email.
      </p>
    </div>
    """
    text = (
        "Reset your password\n\n"
        f"Your code is {code}. It expires in 15 minutes.\n\n"
        "If you didn't request this, you can ignore this email.\n"
    )
    _send(email, "Your Pack reset code", html, text, settings.EMAIL_FROM_USER)




def send_invite_email(applicant_email: str, token: str, expires_in_days: int) -> None:
    """Send the user their unique signup link once approved."""
    signup_url = f"{settings.FRONTEND_URL}/register?token={token}"

    html = f"""
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; padding: 40px 32px; color: #1A1A18;">
      <p style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #9c9890; margin-bottom: 32px;">PACK</p>
      <h2 style="font-size: 32px; font-weight: 300; font-style: italic; margin: 0 0 16px; line-height: 1.1;">You're in.</h2>
      <p style="font-size: 15px; font-weight: 300; color: #5a5852; line-height: 1.6; margin: 0 0 40px; max-width: 400px;">
        Your invite is ready. Click below to create your account and start packing like you mean it.
      </p>
      <a href="{signup_url}" style="display: inline-block; background: #1A1A18; color: #ffffff; font-family: sans-serif; font-size: 12px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.1em; padding: 14px 32px; text-decoration: none;">Create Your Account</a>
      <p style="font-size: 11px; font-family: sans-serif; color: #9c9890; margin-top: 32px; line-height: 1.6;">
        This link is personal to you, works once, and expires in {expires_in_days} days.<br>
        If you didn't request this, ignore this email.
      </p>
    </div>
    """

    text = (
        "You're in.\n\n"
        "Your invite to Pack is ready. Create your account here:\n"
        f"{signup_url}\n\n"
        f"This link is personal to you, works once, and expires in {expires_in_days} days.\n"
        "If you didn't request this, ignore this email.\n"
    )
    _send(applicant_email, "You're invited to Pack", html, text, settings.EMAIL_FROM_USER)


def send_deletion_request(name: str, email: str, user_id: str, reason: str) -> None:
    """Tell the team someone asked, from Settings, for their account to be deleted."""
    from html import escape
    reason_html = escape(reason) if reason else "No reason given."
    html = f"""
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; padding: 40px 32px; color: #1A1A18;">
      <p style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #9c9890; margin-bottom: 32px;">Account deletion request</p>
      <h2 style="font-size: 24px; font-weight: 400; margin: 0 0 16px;">{escape(name)}</h2>
      <p style="font-size: 16px; margin: 0 0 8px;">{escape(email)}</p>
      <p style="font-family: sans-serif; font-size: 12px; color: #9c9890; margin: 0 0 32px;">User id {escape(user_id)}</p>
      <p style="font-size: 16px; line-height: 1.6; margin: 0;">{reason_html}</p>
    </div>
    """
    text = (
        f"Account deletion request\n\n{name}\n{email}\nUser id {user_id}\n\n"
        f"{reason or 'No reason given.'}\n"
    )
    _send(settings.ACCOUNT_REQUESTS_EMAIL, f"Delete account: {email}", html, text, settings.EMAIL_FROM_INTERNAL)
