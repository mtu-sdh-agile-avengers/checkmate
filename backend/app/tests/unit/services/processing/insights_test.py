"""Unit tests for the period breakdowns (by colour, endings, opponent strength) and months."""

from datetime import UTC, datetime, timedelta

import pytest

from src.chesscom.parser.models import ArchiveMonth, ChessComGame
from src.enums import GameResult, PlayerColor
from src.services.processing.statistics import (
    OPPONENT_BUCKET_EDGES,
    ResultCounts,
    elo_expected_score,
    ending_code,
    period_insights,
    summarize_month,
    summarize_period,
)
from tests.fakes import make_raw_game

USERNAME = "hikaru"
START = datetime(2026, 11, 1, 12, 0, tzinfo=UTC)


def make_game(hours: int, **kwargs) -> ChessComGame:
    """A parsed game of the user that ended `hours` after START."""
    return ChessComGame.model_validate(
        make_raw_game(
            username=USERNAME, end_time=START + timedelta(hours=hours), **kwargs
        )
    )


def test_elo_expected_score():
    assert elo_expected_score(2000, 2000) == 0.5
    assert elo_expected_score(2400, 2000) == pytest.approx(0.909, abs=0.001)
    assert elo_expected_score(2000, 2400) == pytest.approx(0.091, abs=0.001)


def test_ending_code_is_seen_from_the_users_result():
    # A win is named by how the opponent lost; a loss or draw by the user's own code.
    assert ending_code(make_game(0, result="win"), USERNAME) == "resigned"
    assert ending_code(make_game(1, result="timeout"), USERNAME) == "timeout"
    assert ending_code(make_game(2, result="repetition"), USERNAME) == "repetition"


def test_period_insights_of_no_games_is_none():
    assert period_insights([], USERNAME) is None


def test_period_insights_by_color_and_endings():
    games = [
        make_game(0, result="win", color="white"),
        make_game(1, result="win", color="black"),
        make_game(2, result="checkmated", color="black"),
        make_game(3, result="timeout", color="white"),
        make_game(4, result="agreed", color="white"),
    ]

    insights = period_insights(games, USERNAME)

    assert insights is not None
    assert insights.by_color[PlayerColor.WHITE] == ResultCounts(
        wins=1, losses=1, draws=1
    )
    assert insights.by_color[PlayerColor.BLACK] == ResultCounts(
        wins=1, losses=1, draws=0
    )
    assert insights.endings[GameResult.WIN] == {"resigned": 2}
    assert insights.endings[GameResult.LOSS] == {"checkmated": 1, "timeout": 1}
    assert insights.endings[GameResult.DRAW] == {"agreed": 1}


def test_period_insights_by_opponent_strength():
    games = [
        # opponent 250 weaker: a win
        make_game(0, result="win", rating=2250, opponent_rating=2000),
        # opponent 50 stronger: a draw
        make_game(1, result="agreed", rating=2000, opponent_rating=2050),
        # opponent 50 stronger: a loss
        make_game(2, result="resigned", rating=2000, opponent_rating=2050),
    ]

    insights = period_insights(games, USERNAME)

    assert insights is not None
    assert [(b.low, b.high) for b in insights.opponent_buckets] == list(
        OPPONENT_BUCKET_EDGES
    )
    games_per_bucket = [b.games for b in insights.opponent_buckets]
    assert games_per_bucket == [1, 0, 0, 2, 0, 0]
    weaker, even = insights.opponent_buckets[0], insights.opponent_buckets[3]
    assert weaker.score == 1.0
    assert weaker.expected == pytest.approx(0.81, abs=0.01)
    assert even.score == 0.5
    assert even.expected == pytest.approx(2 * elo_expected_score(2000, 2050), abs=0.01)
    # (2000 + 2050 + 2050) / 3 = 2033; 1 win, 1 loss -> no bonus
    assert insights.average_opponent == 2033
    assert insights.performance_rating == 2033


def test_rating_history_carries_each_games_result():
    games = [make_game(0, result="win"), make_game(1, result="timeout")]

    summary = summarize_period(games, USERNAME, START)

    assert [point.result for point in summary.rating_history] == [
        GameResult.WIN,
        GameResult.LOSS,
    ]


def test_summarize_month():
    games = [
        make_game(0, result="win", rating=2310),
        make_game(1, result="agreed", rating=2308),
    ]

    month = summarize_month(ArchiveMonth(2026, 11), games, USERNAME)

    assert month.rating == 2308  # after the month's last game
    assert month.results == ResultCounts(wins=1, losses=0, draws=1)
    assert summarize_month(ArchiveMonth(2026, 10), [], USERNAME).rating is None
