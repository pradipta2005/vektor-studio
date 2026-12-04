from __future__ import annotations

import copy
import hashlib
import os
import threading
import time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple


OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"

OPENROUTER_PAID_COPILOT_MODELS = (
    "google/gemini-2.5-flash",
    "openai/gpt-4o-mini",
)

OPENROUTER_FREE_COPILOT_MODELS = (
    "google/gemma-4-31b-it:free",
)

OPENROUTER_PAID_FAST_MODELS = (
    "openai/gpt-4o-mini",
    "google/gemini-2.5-flash",
)

OPENROUTER_FREE_FAST_MODELS = (
    "google/gemma-4-26b-a4b-it:free",
)

GEMINI_COPILOT_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
)

GEMINI_FAST_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
)

# Circuit-breaker cooldown (seconds) when OpenRouter :free or deprecated Gemini models fail/429
OPENROUTER_FREE_COOLDOWN_SEC = 300.0
_CIRCUIT_LOCK = threading.RLock()
_COOLED_UNTIL: Dict[str, float] = {}

# 5-minute in-memory TTL cache for identical read-only analytical prompts
ANALYTICS_CACHE_TTL_SEC = 300.0
ANALYTICS_CACHE_MAX_ITEMS = 256
_CACHE_LOCK = threading.RLock()
_ANALYTICS_CACHE: Dict[Tuple[str, str, str], Tuple[float, Dict[str, Any]]] = {}


@dataclass
class RoutedLLM:
    model_name: str
    provider: str
    llm: Any


def compute_hash(text: str) -> str:
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()[:24]


def get_cached_analysis(
    project_id: str,
    prompt_hash: str,
    schema_hash: str,
) -> Optional[Dict[str, Any]]:
    """Fetch a cached analytical response if within the 5-minute TTL window."""
    key = (str(project_id or "default"), prompt_hash, schema_hash)
    now = time.time()
    with _CACHE_LOCK:
        entry = _ANALYTICS_CACHE.get(key)
        if not entry:
            return None
        expires_at, payload = entry
        if now >= expires_at:
            _ANALYTICS_CACHE.pop(key, None)
            return None
        return copy.deepcopy(payload)


def set_cached_analysis(
    project_id: str,
    prompt_hash: str,
    schema_hash: str,
    payload: Dict[str, Any],
) -> None:
    """Store an analytical payload for 5 minutes (bounded LRU-style eviction)."""
    key = (str(project_id or "default"), prompt_hash, schema_hash)
    now = time.time()
    with _CACHE_LOCK:
        # Evict expired or oldest entries if cache exceeds bound
        expired = [k for k, (exp, _) in _ANALYTICS_CACHE.items() if now >= exp]
        for k in expired:
            _ANALYTICS_CACHE.pop(k, None)
        if len(_ANALYTICS_CACHE) >= ANALYTICS_CACHE_MAX_ITEMS:
            oldest_key = min(_ANALYTICS_CACHE.items(), key=lambda item: item[1][0])[0]
            _ANALYTICS_CACHE.pop(oldest_key, None)
        _ANALYTICS_CACHE[key] = (now + ANALYTICS_CACHE_TTL_SEC, copy.deepcopy(payload))


def invalidate_project_analysis_cache(project_id: Optional[str] = None) -> None:
    """Invalidate cached analytical responses for a project (or all projects if None)."""
    with _CACHE_LOCK:
        if project_id is None:
            _ANALYTICS_CACHE.clear()
            return
        pid = str(project_id)
        for k in [key for key in _ANALYTICS_CACHE if key[0] == pid]:
            _ANALYTICS_CACHE.pop(k, None)


def mark_model_degraded(provider: str, model_name: str, exc: Optional[Exception] = None) -> None:
    """Apply circuit-breaker cooldown when upstream OpenRouter/Gemini returns 404, 504 DEADLINE_EXCEEDED, 429, or 503."""
    msg = str(exc or "").lower()
    is_free_or = provider == "openrouter" and (model_name.endswith(":free") or model_name == "openrouter/free")
    is_not_found = "404" in msg or "not_found" in msg or "not found" in msg
    is_timeout = (
        "504" in msg
        or "deadline_exceeded" in msg
        or "deadline exceeded" in msg
        or "timeout" in msg
        or "timed out" in msg
    )

    if not is_free_or and not is_not_found and not is_timeout:
        return

    should_cool = (
        not msg
        or is_not_found
        or is_timeout
        or "429" in msg
        or "503" in msg
        or "502" in msg
        or "402" in msg
        or "rate" in msg
        or "queue" in msg
        or "provider" in msg
        or "length" in msg
    )
    if should_cool:
        with _CIRCUIT_LOCK:
            _COOLED_UNTIL[f"{provider}:{model_name}"] = time.time() + OPENROUTER_FREE_COOLDOWN_SEC


def _is_model_cooled_down(provider: str, model_name: str) -> bool:
    key = f"{provider}:{model_name}"
    now = time.time()
    with _CIRCUIT_LOCK:
        exp = _COOLED_UNTIL.get(key, 0.0)
        if exp <= now:
            _COOLED_UNTIL.pop(key, None)
            return False
        return True


def _has_openrouter_paid_credits() -> bool:
    return os.getenv("OPENROUTER_PAID", "").strip().lower() in ("1", "true", "yes")


def _build_openrouter_llm(
    model_name: str,
    api_key: str,
    max_tokens: int,
    timeout: float = 12.0,
) -> Any:
    from langchain_openai import ChatOpenAI

    return ChatOpenAI(
        model=model_name,
        api_key=api_key,
        base_url=OPENROUTER_BASE_URL,
        temperature=0.0,
        max_tokens=max_tokens,
        timeout=timeout,
        max_retries=1,
        extra_body={"provider": {"sort": "latency", "allow_fallbacks": True}},
        default_headers={
            "HTTP-Referer": os.getenv("OPENROUTER_SITE_URL", "https://quarry.data"),
            "X-Title": os.getenv("OPENROUTER_APP_TITLE", "Quarry"),
        },
    )


def _build_gemini_llm(
    model_name: str,
    api_key: str,
    max_tokens: int,
    timeout: float = 12.0,
) -> Any:
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(
        model=model_name,
        google_api_key=api_key,
        temperature=0.0,
        max_output_tokens=max_tokens,
        timeout=timeout,
        max_retries=1,
    )


def get_routed_llm_candidates(
    task_type: str = "copilot_reasoning",
    override_gemini_key: Optional[str] = None,
    max_tokens: int = 1024,
) -> List[RoutedLLM]:
    """
    Build the fail-fast ordered fallback chain (timeout=18s for fast_codegen, 12s for copilot_reasoning, max_retries=1):
    - When paid OpenRouter credits exist (`OPENROUTER_PAID=true`): prioritize OpenRouter low-latency
      `openai/gpt-4o-mini` / `google/gemini-2.5-flash` with latency sorting, then Gemini direct.
    - When on OpenRouter free tier alongside `GEMINI_API_KEY`: fail over immediately to direct
      `gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` whenever `:free` models queue or return 429/503/504/404.
    """
    openrouter_key = (os.getenv("OPENROUTER_API_KEY") or "").strip()
    gemini_key = (
        override_gemini_key
        or os.getenv("GEMINI_API_KEY")
        or os.getenv("GOOGLE_API_KEY")
        or ""
    ).strip()

    is_fast = task_type == "fast_codegen"
    is_paid = _has_openrouter_paid_credits()
    timeout = 18.0 if is_fast else 12.0

    or_models = (
        (OPENROUTER_PAID_FAST_MODELS if is_fast else OPENROUTER_PAID_COPILOT_MODELS)
        if is_paid
        else (OPENROUTER_FREE_FAST_MODELS if is_fast else OPENROUTER_FREE_COPILOT_MODELS)
    )
    gem_models = GEMINI_FAST_MODELS if is_fast else GEMINI_COPILOT_MODELS

    candidates: List[RoutedLLM] = []
    if openrouter_key:
        for model_name in or_models:
            # Skip recently rate-limited/queued free models if direct Gemini is available
            if not is_paid and gemini_key and _is_model_cooled_down("openrouter", model_name):
                continue
            candidates.append(
                RoutedLLM(
                    model_name=model_name,
                    provider="openrouter",
                    llm=_build_openrouter_llm(
                        model_name,
                        openrouter_key,
                        max_tokens=max_tokens,
                        timeout=timeout,
                    ),
                )
            )

    if gemini_key:
        for model_name in gem_models:
            if _is_model_cooled_down("gemini", model_name):
                continue
            candidates.append(
                RoutedLLM(
                    model_name=model_name,
                    provider="gemini",
                    llm=_build_gemini_llm(
                        model_name,
                        gemini_key,
                        max_tokens=max_tokens,
                        timeout=timeout,
                    ),
                )
            )

    # Ensure at least one OpenRouter candidate remains if Gemini wasn't configured
    if not candidates and openrouter_key:
        for model_name in or_models:
            candidates.append(
                RoutedLLM(
                    model_name=model_name,
                    provider="openrouter",
                    llm=_build_openrouter_llm(
                        model_name,
                        openrouter_key,
                        max_tokens=max_tokens,
                        timeout=timeout,
                    ),
                )
            )

    if not candidates:
        raise RuntimeError(
            "No server AI credentials configured. Set OPENROUTER_API_KEY or GEMINI_API_KEY in backend/.env."
        )

    return candidates


def get_routed_llm(
    task_type: str = "copilot_reasoning",
    override_gemini_key: Optional[str] = None,
    max_tokens: int = 1024,
) -> Any:
    """Return the primary routed LangChain chat model instance for `task_type`."""
    candidates = get_routed_llm_candidates(
        task_type=task_type,
        override_gemini_key=override_gemini_key,
        max_tokens=max_tokens,
    )
    return candidates[0].llm
