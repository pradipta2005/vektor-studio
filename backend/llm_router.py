import os
from dataclasses import dataclass
from typing import Any, List, Optional

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_openai import ChatOpenAI


OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"

OPENROUTER_COPILOT_MODELS = (
    "google/gemma-4-31b-it:free",
    "openrouter/free",
)

OPENROUTER_FAST_MODELS = (
    "google/gemma-4-26b-a4b-it:free",
    "openrouter/free",
)

GEMINI_COPILOT_MODELS = (
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
)

GEMINI_FAST_MODELS = (
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
)


@dataclass
class RoutedLLM:
    model_name: str
    provider: str
    llm: Any


def _build_openrouter_llm(model_name: str, api_key: str, max_tokens: int, timeout: int) -> ChatOpenAI:
    return ChatOpenAI(
        model=model_name,
        api_key=api_key,
        base_url=OPENROUTER_BASE_URL,
        temperature=0.0,
        max_tokens=max_tokens,
        timeout=timeout,
        max_retries=0,
        extra_body={"provider": {"sort": "latency"}},
        default_headers={
            "HTTP-Referer": os.getenv("OPENROUTER_SITE_URL", "https://vektor.studio"),
            "X-Title": os.getenv("OPENROUTER_APP_TITLE", "Vektor Studio"),
        },
    )


def _build_gemini_llm(model_name: str, api_key: str, max_tokens: int) -> ChatGoogleGenerativeAI:
    return ChatGoogleGenerativeAI(
        model=model_name,
        google_api_key=api_key,
        temperature=0.0,
        max_output_tokens=max_tokens,
    )


def get_routed_llm_candidates(
    task_type: str = "copilot_reasoning",
    override_gemini_key: Optional[str] = None,
    max_tokens: int = 1500,
) -> List[RoutedLLM]:
    """
    Build the ordered fallback chain for the requested AI task type:
    - copilot_reasoning: OpenRouter (google/gemma-4-31b-it:free -> openrouter/free with latency sorting)
      falling back to Gemini (gemini-2.5-flash -> gemini-3.1-flash-lite).
    - fast_codegen: OpenRouter (google/gemma-4-26b-a4b-it:free -> openrouter/free)
      falling back to Gemini (gemini-3.1-flash-lite -> gemini-2.5-flash).
    """
    openrouter_key = (os.getenv("OPENROUTER_API_KEY") or "").strip()
    gemini_key = (
        override_gemini_key
        or os.getenv("GEMINI_API_KEY")
        or os.getenv("GOOGLE_API_KEY")
        or ""
    ).strip()

    is_fast = task_type == "fast_codegen"
    or_models = OPENROUTER_FAST_MODELS if is_fast else OPENROUTER_COPILOT_MODELS
    gem_models = GEMINI_FAST_MODELS if is_fast else GEMINI_COPILOT_MODELS
    timeout = 10 if is_fast else 12

    candidates: List[RoutedLLM] = []
    if openrouter_key:
        for model_name in or_models:
            candidates.append(
                RoutedLLM(
                    model_name=model_name,
                    provider="openrouter",
                    llm=_build_openrouter_llm(model_name, openrouter_key, max_tokens=max_tokens, timeout=timeout),
                )
            )

    if gemini_key:
        for model_name in gem_models:
            candidates.append(
                RoutedLLM(
                    model_name=model_name,
                    provider="gemini",
                    llm=_build_gemini_llm(model_name, gemini_key, max_tokens=max_tokens),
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
    max_tokens: int = 1500,
) -> Any:
    """Return the primary routed LangChain chat model instance for `task_type`."""
    candidates = get_routed_llm_candidates(
        task_type=task_type,
        override_gemini_key=override_gemini_key,
        max_tokens=max_tokens,
    )
    return candidates[0].llm
