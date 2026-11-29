"""API tests for GET /api/v1/players/{username}/overall and /history with the real service."""

from datetime import UTC, datetime

import pytest
from fastapi import status

from src.chesscom.client.exceptions import ChessAPINotFoundError
from src.dependencies import get_players_service
from src.services.players import ChessComPlayersService, clear_month_cache
from tests.fakes import FakeChessComClient, make_raw_game

OVERALL_URL = "/api/v1/players/{username}/overall"
HISTORY_URL = "/api/v1/players/{username}/history"
NOW = datetime(2026, 11, 3, 12, 0, tzinfo=UTC)


@pytest.fixture(autouse=True)
def fresh_month_cache():
    clear_month_cache()


def _game(day: int, month: int, rating: int, result: str = "win", game_id: int = 1):
    return make_raw_game(
        username="Hikaru",
        end_time=datetime(2026, month, day, 10, tzinfo=UTC),
        rating=rating,
        result=result,
        game_id=game_id,
    )


@pytest.fixture
def fake_client(chesscom_fixture) -> FakeChessComClient:
    return FakeChessComClient(
        stats=chesscom_fixture("player_stats.json"),
        archive_months=[(2026, 8), (2026, 9), (2026, 10), (2026, 11)],
        monthly_games={
            (2026, 9): [_game(3, 9, 2280), _game(20, 9, 2290, "timeout", 2)],
            (2026, 10): [_game(5, 10, 2300, "agreed", 3)],
            (2026, 11): [_game(1, 11, 2318, game_id=4)],
            # August: only other time classes, so no blitz rating that month
            # June 2025: the game that reached the blitz peak, ending at the peak's exact time
            # (the stats fixture's own link, .../150000000002, is not used).
            (2025, 6): [
                make_raw_game(
                    username="Hikaru",
                    end_time=datetime(2025, 6, 1, 12, tzinfo=UTC),
                    rating=2401,
                    game_id=185616989109,
                )
            ],
        },
    )


@pytest.fixture
def client(api_client, fake_client):
    service = ChessComPlayersService(fake_client, now=lambda: NOW)
    api_client.app.dependency_overrides[get_players_service] = lambda: service
    return api_client


def test_overall_lists_every_time_class_played_and_puzzles(client, fake_client):
    response = client.get(OVERALL_URL.format(username="hikaru"))

    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert fake_client.calls[0] == "/player/hikaru/stats"
    assert set(fake_client.calls[1:]) == {"/player/hikaru/games/2025/06"}
    # The stats fixture has no bullet: only the classes the player has played.
    assert [c["timeClass"] for c in body["timeClasses"]] == ["blitz", "rapid", "daily"]
    blitz = body["timeClasses"][0]
    assert blitz["current"] == 2318
    assert blitz["highest"] == 2401
    assert blitz["highestDate"] == "2025-06-01T12:00:00Z"
    assert blitz["highestGameUrl"] == "https://www.chess.com/game/live/185616989109"
    assert blitz["record"] == {
        "wins": 4210,
        "losses": 3895,
        "draws": 402,
        "games": 8507,
    }
    assert blitz["winRate"] == round(4210 / 8507, 4)
    assert blitz["timePerMove"] is None
    daily = body["timeClasses"][2]
    assert daily["timePerMove"] == 5120
    assert daily["timeoutPercent"] == 0
    assert body["fideRating"] == 2205
    assert body["puzzles"] == {
        "tacticsHighest": 2890,
        "tacticsHighestDate": "2025-06-01T12:00:00Z",
        "puzzleRushBest": 37,
    }


def test_overall_unknown_player_returns_404(api_client):
    service = ChessComPlayersService(FakeChessComClient(not_found=True))
    api_client.app.dependency_overrides[get_players_service] = lambda: service

    response = api_client.get(OVERALL_URL.format(username="ghost"))

    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_history_gives_the_rating_at_the_end_of_each_month(client):
    response = client.get(
        HISTORY_URL.format(username="hikaru"), params={"timeClass": "blitz"}
    )

    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert [(m["month"], m["rating"]) for m in body["months"]] == [
        ("2026-08", None),
        ("2026-09", 2290),
        ("2026-10", 2300),
        ("2026-11", 2318),
    ]
    assert body["months"][1]["results"] == {
        "wins": 1,
        "losses": 1,
        "draws": 0,
        "games": 2,
    }
    assert body["earlier"] is None  # every month is on this page


def test_history_pages_back_with_earlier_and_before(client):
    url = HISTORY_URL.format(username="hikaru")
    first = client.get(url, params={"timeClass": "blitz", "months": 2}).json()
    assert [m["month"] for m in first["months"]] == ["2026-10", "2026-11"]
    assert first["earlier"] == "2026-10"

    second = client.get(
        url, params={"timeClass": "blitz", "months": 2, "before": first["earlier"]}
    ).json()
    assert [m["month"] for m in second["months"]] == ["2026-08", "2026-09"]
    assert second["earlier"] is None


def test_history_fetches_a_finished_month_only_once(client, fake_client):
    url = HISTORY_URL.format(username="hikaru")
    client.get(url, params={"timeClass": "blitz"})
    fake_client.calls.clear()

    # Another page size: a new response, but September and October are over.
    client.get(url, params={"timeClass": "blitz", "months": 3})

    assert fake_client.calls == [
        "/player/hikaru/games/archives",
        "/player/hikaru/games/2026/11",  # the current month can still change
    ]


@pytest.mark.parametrize(
    "params",
    [
        {"timeClass": "blitz", "months": 0},
        {"timeClass": "blitz", "months": 25},
        {"timeClass": "blitz", "before": "2026-13"},
        {"timeClass": "blitz", "before": "last year"},
        {"timeClass": "chess960"},
    ],
)
def test_history_rejects_invalid_queries(client, params):
    response = client.get(HISTORY_URL.format(username="hikaru"), params=params)

    assert response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


def test_history_counts_a_listed_but_missing_month_as_empty(
    api_client, chesscom_fixture
):
    """Chess.com lists some months whose archive answers 404 (hikaru's 2021/01)."""

    class MissingMonthClient(FakeChessComClient):
        async def get_player_monthly_games(self, username, year, month):
            if (int(year), int(month)) == (2026, 10):
                self._request(f"/player/{username}/games/{year}/{month}")
                raise ChessAPINotFoundError(f"/player/{username}/games/{year}/{month}")
            return await super().get_player_monthly_games(username, year, month)

    fake = MissingMonthClient(
        stats=chesscom_fixture("player_stats.json"),
        archive_months=[(2026, 9), (2026, 10), (2026, 11)],
        monthly_games={
            (2026, 9): [_game(3, 9, 2280)],
            (2026, 11): [_game(1, 11, 2318, game_id=4)],
        },
    )
    service = ChessComPlayersService(fake, now=lambda: NOW)
    api_client.app.dependency_overrides[get_players_service] = lambda: service

    response = api_client.get(
        HISTORY_URL.format(username="hikaru"), params={"timeClass": "blitz"}
    )

    assert response.status_code == status.HTTP_200_OK
    assert [(m["month"], m["rating"]) for m in response.json()["months"]] == [
        ("2026-09", 2280),
        ("2026-10", None),
        ("2026-11", 2318),
    ]
