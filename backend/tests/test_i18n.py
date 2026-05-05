# threat-model-api/tests/test_i18n.py
"""
Tests for i18n utility functions.
"""
from unittest.mock import Mock

from app.lib.i18n import (
    parse_accept_language,
    get_request_locale,
    DEFAULT_LOCALE,
)


class TestParseAcceptLanguage:
    """Tests for parse_accept_language function."""

    def test_simple_locale(self):
        assert parse_accept_language("en") == ["en"]

    def test_locale_with_region(self):
        assert parse_accept_language("en-US") == ["en"]

    def test_multiple_locales(self):
        result = parse_accept_language("ru-RU, en-US;q=0.9, en;q=0.8")
        assert result == ["ru", "en", "en"]

    def test_empty_string(self):
        assert parse_accept_language("") == []

    def test_with_quality_values(self):
        result = parse_accept_language("en-US;q=0.9, ru;q=0.8")
        assert result == ["en", "ru"]

    def test_complex_header(self):
        result = parse_accept_language("ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7")
        assert result == ["ru", "ru", "en", "en"]

    def test_whitespace_handling(self):
        result = parse_accept_language("  en-US , ru  ")
        assert result == ["en", "ru"]


class TestGetRequestLocale:
    """Tests for get_request_locale function."""

    def test_query_param_override(self):
        mock_request = Mock()
        mock_request.query_params = {"lang": "ru"}
        mock_request.headers = {"Accept-Language": "en"}

        assert get_request_locale(mock_request) == "ru"

    def test_query_param_en(self):
        mock_request = Mock()
        mock_request.query_params = {"lang": "en"}
        mock_request.headers = {"Accept-Language": "ru"}

        assert get_request_locale(mock_request) == "en"

    def test_accept_language_header_ru(self):
        mock_request = Mock()
        mock_request.query_params = {}
        mock_request.headers = {"Accept-Language": "ru-RU"}

        assert get_request_locale(mock_request) == "ru"

    def test_accept_language_header_en_us(self):
        mock_request = Mock()
        mock_request.query_params = {}
        mock_request.headers = {"Accept-Language": "en-US"}

        assert get_request_locale(mock_request) == "en"

    def test_fallback_to_default(self):
        mock_request = Mock()
        mock_request.query_params = {}
        mock_request.headers = {}

        assert get_request_locale(mock_request) == DEFAULT_LOCALE

    def test_unsupported_locale_fallback(self):
        mock_request = Mock()
        mock_request.query_params = {}
        mock_request.headers = {"Accept-Language": "de"}

        assert get_request_locale(mock_request) == DEFAULT_LOCALE

    def test_query_param_priority_over_header(self):
        mock_request = Mock()
        mock_request.query_params = {"lang": "ru"}
        mock_request.headers = {"Accept-Language": "en"}

        assert get_request_locale(mock_request) == "ru"

    def test_unsupported_query_param_fallback_to_header(self):
        mock_request = Mock()
        mock_request.query_params = {"lang": "de"}
        mock_request.headers = {"Accept-Language": "ru"}

        assert get_request_locale(mock_request) == "ru"

    def test_unsupported_everything_fallback(self):
        mock_request = Mock()
        mock_request.query_params = {"lang": "de"}
        mock_request.headers = {"Accept-Language": "fr"}

        assert get_request_locale(mock_request) == DEFAULT_LOCALE

    def test_case_insensitive_query_param(self):
        mock_request = Mock()
        mock_request.query_params = {"lang": "RU"}
        mock_request.headers = {}

        assert get_request_locale(mock_request) == "ru"
