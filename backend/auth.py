import os
import threading
from datetime import date
from typing import Any, Dict, Optional, Tuple

import jwt
from fastapi import Header, HTTPException, status
from jwt import PyJWKClient

from db import metadata_store

try:
    from supabase import Client, create_client
except ImportError:
    Client = Any  # type: ignore
    create_client = None  # type: ignore


DEMO_DAILY_LIMIT = int(os.getenv("DEMO_DAILY_LIMIT", "20"))
_QUOTA_LOCK = threading.RLock()
_DAILY_USAGE: Dict[Tuple[str, str], int] = {}

_CLIENT_LOCK = threading.RLock()
_JWKS_CLIENTS: Dict[str, PyJWKClient] = {}
_SUPABASE_AUTH_CLIENTS: Dict[Tuple[str, str], Client] = {}


def _get_jwks_client(supabase_url: str) -> PyJWKClient:
    jwks_url = f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    with _CLIENT_LOCK:
        client = _JWKS_CLIENTS.get(jwks_url)
        if client is None:
            client = PyJWKClient(
                jwks_url,
                cache_keys=True,
                cache_jwk_set=True,
                lifespan=300,
                timeout=10,
            )
            _JWKS_CLIENTS[jwks_url] = client
        return client


def _get_supabase_auth_client(supabase_url: str, service_role_key: str) -> Optional[Client]:
    if supabase_url and service_role_key and create_client is not None:
        cache_key = (supabase_url.rstrip("/"), service_role_key)
        with _CLIENT_LOCK:
            client = _SUPABASE_AUTH_CLIENTS.get(cache_key)
            if client is None:
                try:
                    client = create_client(cache_key[0], cache_key[1])
                    _SUPABASE_AUTH_CLIENTS[cache_key] = client
                except Exception:
                    return metadata_store.client
            return client
    return metadata_store.client


def _verify_supabase_jwt(token: str) -> str:
    """
    Verify a Supabase Bearer JWT in priority order:
    1. Asymmetric JWKS ({SUPABASE_URL}/auth/v1/.well-known/jwks.json) with ES256 / RS256.
    2. Supabase Auth API fallback (supabase.auth.get_user(token)).
    3. Legacy HS256 secret fallback (SUPABASE_JWT_SECRET).
    """
    supabase_url = (os.getenv("SUPABASE_URL") or "").strip().rstrip("/")
    service_role_key = (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        or os.getenv("SUPABASE_KEY")
        or os.getenv("SUPABASE_ANON_KEY")
        or ""
    ).strip()
    jwt_secret = (os.getenv("SUPABASE_JWT_SECRET") or "").strip()
    sb_client = _get_supabase_auth_client(supabase_url, service_role_key)

    is_auth_configured = bool(supabase_url or jwt_secret or sb_client is not None)
    last_error: Optional[str] = None

    # 1. Primary: PyJWKClient (ES256 / RS256)
    if supabase_url:
        try:
            jwks_client = _get_jwks_client(supabase_url)
            signing_key = jwks_client.get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=["ES256", "RS256"],
                options={"verify_aud": False},
            )
            user_id = payload.get("sub")
            if not user_id:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Token missing subject (sub) claim.",
                )
            return str(user_id)
        except jwt.ExpiredSignatureError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Invalid or expired JWT: {exc}",
            )
        except HTTPException:
            raise
        except Exception as exc:
            last_error = f"JWKS verification failed: {exc}"

    # 2. Fallback: supabase.auth.get_user(token)
    if sb_client is not None:
        try:
            user_resp = sb_client.auth.get_user(token)
            user_obj = getattr(user_resp, "user", None)
            if user_obj and getattr(user_obj, "id", None):
                return str(user_obj.id)
            last_error = "Supabase auth.get_user returned no user."
        except Exception as exc:
            last_error = f"Supabase auth verification failed: {exc}"

    # 3. Final fallback: Legacy HS256 with SUPABASE_JWT_SECRET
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
        except HTTPException:
            raise
        except jwt.PyJWTError as exc:
            last_error = f"Invalid or expired JWT: {exc}"

    if is_auth_configured:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=last_error or "Invalid or expired JWT.",
        )

    # Local dev mode when Supabase URL / JWT secret / client is not configured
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
    supabase_url = (os.getenv("SUPABASE_URL") or "").strip()
    jwt_secret = (os.getenv("SUPABASE_JWT_SECRET") or "").strip()
    is_auth_enforced = bool(supabase_url or jwt_secret or metadata_store.client is not None)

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
) -> Tuple[Optional[str], str, Optional[int]]:
    """
    Resolve server-side AI routing credentials (no user BYOK required).
    Prefers server OPENROUTER_API_KEY with automatic fallback to GEMINI_API_KEY.
    Returns (optional_override_gemini_key, mode, remaining_demo_quota).
    """
    openrouter_key = (os.getenv("OPENROUTER_API_KEY") or "").strip()
    server_gemini_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    override_key = x_gemini_api_key.strip() if x_gemini_api_key and x_gemini_api_key.strip() else None

    if openrouter_key:
        return override_key, "openrouter", None

    if override_key:
        return override_key, "byok", None

    if not server_gemini_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Server AI keys are not configured. Set OPENROUTER_API_KEY or GEMINI_API_KEY in backend/.env.",
        )

    today_key = date.today().isoformat()
    with _QUOTA_LOCK:
        used = _DAILY_USAGE.get((user_id, today_key), 0)
        remaining = max(0, DEMO_DAILY_LIMIT - used)

    return None, "gemini_server", remaining
