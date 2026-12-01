import os
import threading
from datetime import date
from typing import Dict, Optional, Tuple

import jwt
from fastapi import Header, HTTPException, status

from db import metadata_store


DEMO_DAILY_LIMIT = int(os.getenv("DEMO_DAILY_LIMIT", "20"))
_QUOTA_LOCK = threading.RLock()
_DAILY_USAGE: Dict[Tuple[str, str], int] = {}


def _verify_supabase_jwt(token: str) -> str:
    """Verify a Supabase JWT via SUPABASE_JWT_SECRET or Supabase Auth get_user."""
    jwt_secret = (os.getenv("SUPABASE_JWT_SECRET") or "").strip()

    if jwt_secret:
        try:
            payload = jwt.decode(
                token,
                jwt_secret,
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
            user_id = payload.get("sub")
            if not user_id:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Token missing subject (sub) claim.",
                )
            return str(user_id)
        except jwt.PyJWTError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Invalid or expired JWT: {exc}",
            )

    if metadata_store.client is not None:
        try:
            user_resp = metadata_store.client.auth.get_user(token)
            user_obj = getattr(user_resp, "user", None)
            if user_obj and getattr(user_obj, "id", None):
                return str(user_obj.id)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Supabase auth verification failed: {exc}",
            )

    # Local dev mode when Supabase JWT secret / client is not configured
    if token.startswith("dev-"):
        return token
    if os.getenv("ALLOW_DEV_ANON", "true").lower() == "true":
        return token or "local-dev-user"

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication is not configured on server.",
    )


async def get_current_user_id(
    authorization: Optional[str] = Header(default=None),
) -> str:
    """Extract authenticated user_id from Authorization: Bearer <jwt>, with local-dev fallback."""
    jwt_secret = (os.getenv("SUPABASE_JWT_SECRET") or "").strip()
    is_auth_enforced = bool(jwt_secret or metadata_store.client is not None)

    if not authorization:
        if not is_auth_enforced and os.getenv("ALLOW_DEV_ANON", "true").lower() == "true":
            return "local-dev-user"
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization: Bearer <token> header.",
        )

    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization header must use Bearer scheme.",
        )

    token = parts[1].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty Bearer token.",
        )

    return _verify_supabase_jwt(token)


def resolve_gemini_key(
    user_id: str,
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Tuple[str, str, Optional[int]]:
    """
    Resolve Gemini API key with BYOK priority.
    - If X-Gemini-Api-Key header is provided: unlimited BYOK mode.
    - Else fall back to server GEMINI_API_KEY with per-user daily demo rate limit.
    Returns (api_key, mode, remaining_demo_quota).
    """
    if x_gemini_api_key and x_gemini_api_key.strip():
        return x_gemini_api_key.strip(), "byok", None

    server_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    if not server_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No Gemini API key available. Provide X-Gemini-Api-Key header or configure GEMINI_API_KEY.",
        )

    today_key = date.today().isoformat()
    with _QUOTA_LOCK:
        used = _DAILY_USAGE.get((user_id, today_key), 0)
        if used >= DEMO_DAILY_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Daily demo AI limit ({DEMO_DAILY_LIMIT} requests/day) reached. Add your own X-Gemini-Api-Key for unlimited usage.",
            )
        _DAILY_USAGE[(user_id, today_key)] = used + 1
        remaining = DEMO_DAILY_LIMIT - (used + 1)

    return server_key, "demo_quota", remaining
