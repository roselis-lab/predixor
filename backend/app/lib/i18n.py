"""
Request locale handling utilities for threat model API.
"""
from fastapi import Request

SUPPORTED_LOCALES = {"en", "ru"}
DEFAULT_LOCALE = "ru"  # Changed to Russian as primary


def parse_accept_language(header: str) -> list[str]:
    """
    Parse Accept-Language header into list of locale codes.

    Examples:
        "en" -> ["en"]
        "en-US" -> ["en"]
        "ru-RU, en-US;q=0.9" -> ["ru", "en"]
    """
    if not header:
        return []

    locales = []
    for part in header.split(","):
        tag = part.split(";")[0].strip()  # "ru-RU;q=0.9" -> "ru-RU"
        base = tag.split("-")[0].lower()  # "ru-RU" -> "ru"
        if base:
            locales.append(base)
    return locales


def get_request_locale(request: Request) -> str:
    """
    Determine locale from request with priority fallback.

    Priority:
    1. Query param ?lang=
    2. Accept-Language header
    3. Fallback to 'ru' (Russian is primary)
    """
    # 1. Query param override
    lang = request.query_params.get("lang")
    if lang and lang.lower() in SUPPORTED_LOCALES:
        return lang.lower()

    # 2. Accept-Language header
    accept_header = request.headers.get("Accept-Language", "")
    for locale in parse_accept_language(accept_header):
        if locale in SUPPORTED_LOCALES:
            return locale

    # 3. Fallback to Russian (primary language)
    return DEFAULT_LOCALE
