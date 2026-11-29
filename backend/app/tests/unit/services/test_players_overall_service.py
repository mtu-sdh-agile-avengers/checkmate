"""Unit tests for ChessComPlayersService.get_overall: the game behind each peak."""

from datetime import UTC, datetime

import pytest

from src.chesscom.client.exceptions import ChessAPIUnavailableError
from src.services.players import ChessComPlayersService, clear_month_cache
from tests.fakes import FakeChessComClient, make_raw_game

# run async tests with the anyio pytest plugin (installed together with FastAPI)
pytestmark = pytest.mark.anyio

USERNAME = "hikaru"
NOW = datetime(2026, 11, 3, 12, 0, tzinfo=UTC)
PEAK_AT = datetime(2025, 6, 1, 12, tzinfo=UTC)  # blitz "best" date in player_stats.json
PEAK_MONTH_PATH = f"/player/{USERNAME}/games/2025/06"


@pytest.fixture(autouse=True)
def fresh_month_cache():
    clear_month_cache()


def peak_game(**changes) -> dict:
    game = make_raw_game(
        username="Hikaru", end_time=PEAK_AT, rating=2401, game_id=185616989109
    )
    game.update(changes)
    return game


def blitz_only(stats: dict) -> dict:
    """The fixture's stats with blitz alone, so only one peak is looked up."""
    return {"chess_blitz": stats["chess_blitz"]}


async def test_peak_game_is_looked_up_once_then_cached(chesscom_fixture):
    fake = FakeChessComClient(
        stats=blitz_only(chesscom_fixture("player_stats.json")),
        monthly_games={(2025, 6): [peak_game()]},
    )
    service = ChessComPlayersService(fake, now=lambda: NOW)

    first = await service.get_overall(USERNAME)
    fake.calls.clear()
    second = await service.get_overall(USERNAME)

    url = "https://www.chess.com/game/live/185616989109"
    assert first.time_classes[0].highest_game_url == url
    assert second.time_classes[0].highest_game_url == url
    # The second time the archive month is not asked for again.
    assert fake.calls == [f"/player/{USERNAME}/stats"]


async def test_peak_without_a_link_when_the_archive_fails(chesscom_fixture):
    class BrokenArchiveClient(FakeChessComClient):
        async def get_player_monthly_games(self, username, year, month):
            self._request(f"/player/{username}/games/{year}/{month}")
            raise ChessAPIUnavailableError("Chess.com is down")

    fake = BrokenArchiveClient(stats=blitz_only(chesscom_fixture("player_stats.json")))
    service = ChessComPlayersService(fake, now=lambda: NOW)

    overall = await service.get_overall(USERNAME)

    assert fake.calls == [f"/player/{USERNAME}/stats", PEAK_MONTH_PATH]
    assert overall.time_classes[0].highest == 2401
    assert overall.time_classes[0].highest_game_url is None


async def test_peak_without_a_link_when_the_game_has_no_url(chesscom_fixture):
    game = peak_game()
    del game["url"]
    fake = FakeChessComClient(
        stats=blitz_only(chesscom_fixture("player_stats.json")),
        monthly_games={(2025, 6): [game]},
    )
    service = ChessComPlayersService(fake, now=lambda: NOW)

    overall = await service.get_overall(USERNAME)

    assert overall.time_classes[0].highest_game_url is None


async def test_time_class_without_a_peak_and_no_puzzles(chesscom_fixture):
    stats = chesscom_fixture("player_stats.json")
    blitz = {key: value for key, value in stats["chess_blitz"].items() if key != "best"}
    fake = FakeChessComClient(stats={"chess_blitz": blitz})
    service = ChessComPlayersService(fake, now=lambda: NOW)

    overall = await service.get_overall(USERNAME)

    # Nothing to look up: no peak, so no archive request.
    assert fake.calls == [f"/player/{USERNAME}/stats"]
    assert overall.time_classes[0].highest is None
    assert overall.time_classes[0].highest_game_url is None
    assert overall.puzzles is None
