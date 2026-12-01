"""Player statistics calculations for the summary endpoint."""

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import NamedTuple

from src.chesscom.parser.models import ArchiveMonth, ChessComGame
from src.enums import GameResult, PlayerColor, SummaryPeriod, TimeClass

# Opponent strength buckets: opponent rating minus the player's, from `low` up to `high`
# (exclusive); None is open-ended. Weakest opponents first.
OPPONENT_BUCKET_EDGES: tuple[tuple[int | None, int | None], ...] = (
    (None, -200),
    (-200, -100),
    (-100, 0),
    (0, 100),
    (100, 200),
    (200, None),
)


class RatingPoint(NamedTuple):
    date: datetime  # game end time (UTC)
    rating: int  # player's rating after the game
    result: GameResult | None = None  # the player's result in that game


class ResultCounts(NamedTuple):
    wins: int = 0
    losses: int = 0
    draws: int = 0


@dataclass(frozen=True)
class OpponentBucket:
    low: int | None
    high: int | None
    games: int = 0
    score: float = 0.0  # a win 1, a draw 0.5
    expected: float = 0.0  # Elo expected score, summed over the games


@dataclass(frozen=True)
class PeriodInsights:
    """Breakdowns of a period's games (the summary's insights)."""

    by_color: dict[PlayerColor, ResultCounts]
    endings: dict[GameResult, dict[str, int]]  # result -> Chess.com code -> games
    average_opponent: int
    performance_rating: int
    opponent_buckets: list[OpponentBucket]


@dataclass(frozen=True)
class MonthSummary:
    """One archive month of a time class: results and the rating after its last game."""

    month: ArchiveMonth
    rating: int | None  # None: no games of the time class that month
    results: ResultCounts


@dataclass(frozen=True)
class PeriodSummary:
    """Results of a player's games in a period."""

    wins: int = 0
    losses: int = 0
    draws: int = 0
    rating_change: int | None = None  # None when there are no games in the period
    rating_history: list[RatingPoint] = field(default_factory=list)


def period_start(period: SummaryPeriod, now: datetime) -> datetime | None:
    """Returns the start of the period, or None for "all"."""
    if period == SummaryPeriod.OVERALL:
        return None
    return now - timedelta(days=int(period))


def months_between(start: datetime, end: datetime) -> list[ArchiveMonth]:
    """Returns every month from start's month to end's month (inclusive), oldest first."""
    months = []
    year, month = start.year, start.month
    while (year, month) <= (end.year, end.month):
        months.append(ArchiveMonth(year, month))
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
    return months


def _played_by(game: ChessComGame, username: str) -> bool:
    name = username.casefold()
    return name in (game.white.username.casefold(), game.black.username.casefold())


def select_games(
    games: Iterable[ChessComGame], username: str, time_class: TimeClass
) -> list[ChessComGame]:
    """Returns rated standard chess games of the time class played by the user.

    Unrated games and variants (chess960, ...) are skipped, because they do not affect
    the player's rating of the time class. Result is sorted by end time, oldest first.
    """
    selected = [
        game
        for game in games
        if game.time_class == time_class
        and game.rated
        and game.is_standard_chess
        and _played_by(game, username)
    ]
    return sorted(selected, key=lambda game: game.end_time)


def count_results(games: Iterable[ChessComGame], username: str) -> ResultCounts:
    """Wins, losses and draws of the user in the games."""
    results = Counter(game.result_for(username) for game in games)
    return ResultCounts(
        wins=results[GameResult.WIN],
        losses=results[GameResult.LOSS],
        draws=results[GameResult.DRAW],
    )


def elo_expected_score(rating: int, opponent: int) -> float:
    """Points a player rated `rating` is expected to score against `opponent` (0..1)."""
    return 1 / (1 + 10 ** ((opponent - rating) / 400))


def ending_code(game: ChessComGame, username: str) -> str:
    """How the game ended, seen from the user's result.

    A win is named by how the opponent lost ("checkmated", "resigned", "timeout",
    "abandoned"); a loss or a draw by the user's own code ("timeout", "agreed", ...).
    """
    side = game.side_of(username)
    if side.game_result == GameResult.WIN:
        return game.opponent_of(username).result
    return side.result


def _bucket_of(difference: int) -> int:
    for index, (low, high) in enumerate(OPPONENT_BUCKET_EDGES):
        if (low is None or difference >= low) and (high is None or difference < high):
            return index
    raise AssertionError("the buckets cover every difference")  # pragma: no cover


def period_insights(games: list[ChessComGame], username: str) -> PeriodInsights | None:
    """Breakdowns of the user's games: by colour, by ending and by opponent strength.

    Ratings in Chess.com games are the ratings after the game; they stand in for the
    ratings before it (a game moves them by a few points, the buckets are 100 wide).
    Returns None when there are no games.
    """
    if not games:
        return None

    by_color = {
        color: count_results(
            (game for game in games if game.color_of(username) == color), username
        )
        for color in PlayerColor
    }

    endings: dict[GameResult, Counter[str]] = {
        result: Counter() for result in GameResult
    }
    for game in games:
        endings[game.result_for(username)][ending_code(game, username)] += 1

    buckets = [
        {"games": 0, "score": 0.0, "expected": 0.0} for _ in OPPONENT_BUCKET_EDGES
    ]
    opponent_total = 0
    for game in games:
        own = game.side_of(username).rating
        opponent = game.opponent_of(username).rating
        opponent_total += opponent
        bucket = buckets[_bucket_of(opponent - own)]
        bucket["games"] += 1
        bucket["score"] += {GameResult.WIN: 1.0, GameResult.DRAW: 0.5}.get(
            game.result_for(username), 0.0
        )
        bucket["expected"] += elo_expected_score(own, opponent)

    totals = count_results(games, username)
    average_opponent = round(opponent_total / len(games))
    performance = average_opponent + round(
        400 * (totals.wins - totals.losses) / len(games)
    )

    return PeriodInsights(
        by_color=by_color,
        endings={result: dict(counts) for result, counts in endings.items()},
        average_opponent=average_opponent,
        performance_rating=performance,
        opponent_buckets=[
            OpponentBucket(
                low=low,
                high=high,
                games=int(bucket["games"]),
                score=round(bucket["score"], 1),
                expected=round(bucket["expected"], 2),
            )
            for (low, high), bucket in zip(OPPONENT_BUCKET_EDGES, buckets, strict=True)
        ],
    )


def summarize_month(
    month: ArchiveMonth, games: list[ChessComGame], username: str
) -> MonthSummary:
    """One month of `select_games` output: results and the rating after its last game."""
    rating = games[-1].side_of(username).rating if games else None
    return MonthSummary(
        month=month, rating=rating, results=count_results(games, username)
    )


def summarize_period(
    games: list[ChessComGame], username: str, since: datetime
) -> PeriodSummary:
    """Summarizes the user's games that ended at or after `since`.

    Args:
        games: games from `select_games` (sorted, oldest first). Games that ended
            before `since` are only used to find the rating at the start of the period.
        username: player whose results are counted.
        since: start of the period (UTC).
    """
    earlier = [game for game in games if game.end_time < since]
    in_period = [game for game in games if game.end_time >= since]
    if not in_period:
        return PeriodSummary()

    results = Counter(game.result_for(username) for game in in_period)
    history = [
        RatingPoint(
            game.end_time, game.side_of(username).rating, game.result_for(username)
        )
        for game in in_period
    ]

    # Rating at the start of the period = rating after the last earlier game.
    # If there is no earlier game in the loaded data, use the rating after the first
    # game of the period (the change then misses that first game's +/- points).
    baseline = earlier[-1].side_of(username).rating if earlier else history[0].rating

    return PeriodSummary(
        wins=results[GameResult.WIN],
        losses=results[GameResult.LOSS],
        draws=results[GameResult.DRAW],
        rating_change=history[-1].rating - baseline,
        rating_history=history,
    )
