"""API contract tests for GET /api/v1/players/{username}/overall and /history with the DEV mock."""

import pytest
from fastapi import status

from src.dependencies import get_players_service
from src.services.mocks.players import (
    MOCK_NO_GAMES_USERNAME,
    MOCK_NOT_FOUND_USERNAME,
    MockPlayersService,
)

OVERALL_URL = "/api/v1/players/{username}/overall"
HISTORY_URL = "/api/v1/players/{username}/history"


@pytest.fixture
def client(api_client):
    # A lambda, not the class itself: FastAPI would treat the Protocol-generated
    # __init__(*args, **kwargs) as query parameters.
    api_client.app.dependency_overrides[get_players_service] = lambda: (
        MockPlayersService()
    )
    return api_client


def test_overall_lists_every_time_class_with_fide_and_puzzles(client):
    response = client.get(OVERALL_URL.format(username="hikaru"))

    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert body["username"] == "hikaru"
    assert [c["timeClass"] for c in body["timeClasses"]] == [
        "bullet",
        "blitz",
        "rapid",
        "daily",
    ]
    for career in body["timeClasses"]:
        assert career["highest"] >= career["current"]
        assert career["highestGameUrl"].startswith("https://www.chess.com/game/")
    # Only daily games have a time per move and a timeout share.
    daily = body["timeClasses"][-1]
    assert daily["timePerMove"] == 4 * 3600
    assert body["timeClasses"][0]["timePerMove"] is None
    assert body["fideRating"] is not None
    assert body["puzzles"]["puzzleRushBest"] == 48


def test_overall_of_a_player_without_games_is_empty(client):
    response = client.get(OVERALL_URL.format(username=MOCK_NO_GAMES_USERNAME))

    assert response.status_code == status.HTTP_200_OK
    assert response.json()["timeClasses"] == []


def test_overall_unknown_player_returns_404(client):
    response = client.get(OVERALL_URL.format(username=MOCK_NOT_FOUND_USERNAME))

    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_history_gives_a_year_of_months_then_the_year_before(client):
    first = client.get(
        HISTORY_URL.format(username="hikaru"), params={"timeClass": "blitz"}
    )

    assert first.status_code == status.HTTP_200_OK
    body = first.json()
    assert body["timeClass"] == "blitz"
    months = [m["month"] for m in body["months"]]
    assert len(months) == 12
    assert months == sorted(months)
    # The latest month ends at the current rating.
    assert body["months"][-1]["rating"] == 2318
    assert body["earlier"] == months[0]

    second = client.get(
        HISTORY_URL.format(username="hikaru"),
        params={"timeClass": "blitz", "before": body["earlier"]},
    )

    assert second.status_code == status.HTTP_200_OK
    earlier = [m["month"] for m in second.json()["months"]]
    assert len(earlier) == 12
    assert earlier[-1] < months[0]


def test_history_says_when_there_are_no_earlier_months(client):
    # The mock archive holds 30 months: 24 (the most a page may ask for) leave 6 before them.
    response = client.get(
        HISTORY_URL.format(username="hikaru"),
        params={"timeClass": "rapid", "months": 24},
    )
    earliest = response.json()["earlier"]
    last_page = client.get(
        HISTORY_URL.format(username="hikaru"),
        params={"timeClass": "rapid", "months": 24, "before": earliest},
    )

    assert last_page.status_code == status.HTTP_200_OK
    assert len(last_page.json()["months"]) == 6
    assert last_page.json()["earlier"] is None


def test_history_of_a_player_without_games_is_empty(client):
    response = client.get(
        HISTORY_URL.format(username=MOCK_NO_GAMES_USERNAME),
        params={"timeClass": "blitz"},
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.json()["months"] == []
    assert response.json()["earlier"] is None


def test_history_unknown_player_returns_404(client):
    response = client.get(
        HISTORY_URL.format(username=MOCK_NOT_FOUND_USERNAME),
        params={"timeClass": "blitz"},
    )

    assert response.status_code == status.HTTP_404_NOT_FOUND
