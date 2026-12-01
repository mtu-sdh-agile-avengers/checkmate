"""Mock players service, used when RUN_MODE=dev.

Returns realistic, deterministic sample data without calling Chess.com, so the frontend
can be built and tested independently of the real implementation.

Special usernames for testing frontend states:
- "notfound": the player does not exist -> 404 (and no suggestions: the empty state)
- "nogames": the player exists but has no games in the selected period
- comparison: every username starting with "notfound" (e.g. "notfound2") does not
  exist, so both players can be missing at once

Comparison: player 1 gets the sample all-time statistics; player 2 the same sample
with a lower rating, fewer wins and fewer losses, so both players have better fields.

Suggestions: the account typed (every username exists, except "notfound"), then the
sample titled players below whose username starts with what was typed.
"""

import contextlib
from datetime import UTC, datetime, timedelta

from src.chesscom.client.exceptions import (
    ChessAPINotFoundError,
    ChessComPlayersNotFoundError,
)
from src.chesscom.parser.links import USERNAME_RE
from src.enums import GameResult, SummaryPeriod, TimeClass
from src.schemas.players import (
    ColorResultsResponse,
    GameEndingsResponse,
    MonthlyRatingResponse,
    OpponentBucketResponse,
    OpponentStrengthResponse,
    PeriodInsightsResponse,
    PlayerComparisonQuery,
    PlayerComparisonResponse,
    PlayerOverallResponse,
    PlayerProfileResponse,
    PlayerRatingHistoryQuery,
    PlayerRatingHistoryResponse,
    PlayerSearchProfileResponse,
    PlayerStatisticSummaryResponse,
    PlayerSuggestionsResponse,
    PlayerSummaryQuery,
    PuzzleStatsResponse,
    RatingPointResponse,
    RatingSummaryResponse,
    ResultCountsResponse,
    TimeClassCareerResponse,
)
from src.services.processing.comparison import compare_summaries
from src.services.processing.statistics import OPPONENT_BUCKET_EDGES
from src.services.processing.suggestions import SUGGESTIONS_LIMIT, merge_suggestions
from src.services.protocols import PlayersService
from src.services.titled_players import TitledPlayer, ranked

MOCK_NOT_FOUND_USERNAME = "notfound"
MOCK_NO_GAMES_USERNAME = "nogames"

# Sample titled players for the suggestions, as Chess.com's lists write them
MOCK_TITLED_PLAYERS = (
    TitledPlayer("Hikaru", "GM"),
    TitledPlayer("MagnusCarlsen", "GM"),
    TitledPlayer("FabianoCaruana", "GM"),
    TitledPlayer("DanielNaroditsky", "GM"),
    TitledPlayer("Firouzja2003", "GM"),
    TitledPlayer("LyonBeast", "GM"),
    TitledPlayer("GothamChess", "IM"),
    TitledPlayer("AnnaCramling", "WFM"),
    TitledPlayer("AlexandraBotez", "WFM"),
)

# (current, highest) rating per time class
_MOCK_RATINGS: dict[TimeClass, tuple[int, int]] = {
    TimeClass.BULLET: (2250, 2333),
    TimeClass.BLITZ: (2318, 2401),
    TimeClass.RAPID: (2210, 2275),
    TimeClass.DAILY: (1987, 2054),
}

# (wins, losses, draws, rating change) per period
_MOCK_RESULTS: dict[SummaryPeriod, tuple[int, int, int, int | None]] = {
    SummaryPeriod.DAYS_1: (5, 3, 1, 6),
    SummaryPeriod.DAYS_7: (23, 15, 4, 18),
    SummaryPeriod.DAYS_15: (51, 33, 9, -12),
    SummaryPeriod.DAYS_30: (98, 70, 17, 35),
    SummaryPeriod.DAYS_90: (290, 205, 48, 62),
    SummaryPeriod.DAYS_180: (580, 410, 96, 95),
    SummaryPeriod.DAYS_365: (1180, 835, 195, 140),
    SummaryPeriod.OVERALL: (4210, 3895, 402, None),
}

_MOCK_HISTORY_POINTS = 10

# How many archive months the mock player has (the latest is the current month).
_MOCK_ARCHIVE_MONTHS = 30

# Shares used to split the mock results into breakdowns (they always add up exactly).
_MOCK_WHITE_SHARE = 0.55  # a little better with white: more of the wins are white
_MOCK_WIN_ENDINGS = {"resigned": 6, "timeout": 3, "checkmated": 2, "abandoned": 1}
_MOCK_LOSS_ENDINGS = {"resigned": 5, "timeout": 4, "checkmated": 2}
_MOCK_DRAW_ENDINGS = {"agreed": 3, "repetition": 2, "insufficient": 1}
_MOCK_BUCKET_WEIGHTS = (1, 3, 6, 6, 3, 1)  # games per opponent strength bucket
_MOCK_BUCKET_WIN_SHARE = (
    0.8,
    0.68,
    0.58,
    0.48,
    0.38,
    0.25,
)  # stronger opponents: fewer

# How much the second player of a comparison differs from the sample (fewer / lower)
_MOCK_SECOND_PLAYER = {
    "wins": 410,
    "losses": 120,
    "draws": 35,
    "current": 64,
    "highest": 40,
}

_MOCK_PROFILE = PlayerProfileResponse(
    username="mock_player",
    player_id=15448422,
    url="https://www.chess.com/member/mock_player",
    # No picture: a made-up Chess.com image link does not exist (the image server refuses
    # it), so every mock player would show a broken picture. Without one, the frontend
    # shows its own stand-in (silhouette or initial), as for a real player with no avatar.
    avatar=None,
    name="Mock Player",
    title="GM",
    followers=1000,
    country_url="https://api.chess.com/pub/country/US",
    location="Florida",
    last_online=datetime.now(UTC),
    joined=datetime(2020, 1, 1, tzinfo=UTC),
    status="premium",
    is_streamer=True,
    twitch_url="https://twitch.tv/mockplayer",
    fide_rating=2700,
    verified=True,
    league="Legend",
)


def _mock_rating_history(
    current: int, change: int, days: int
) -> list[RatingPointResponse]:
    """Builds a zig-zag rating trend that ends at the current rating."""
    now = datetime.now(UTC).replace(microsecond=0)
    step = timedelta(days=days) / _MOCK_HISTORY_POINTS
    start = current - change
    history = []
    previous = start
    for i in range(1, _MOCK_HISTORY_POINTS + 1):
        rating = round(start + change * i / _MOCK_HISTORY_POINTS)
        if i < _MOCK_HISTORY_POINTS:
            rating += 4 if i % 2 else -4  # small ups and downs between games
        date = now - step * (_MOCK_HISTORY_POINTS - i)
        # The result follows the rating: up after a win, down after a loss.
        result = (
            GameResult.WIN
            if rating > previous
            else GameResult.LOSS
            if rating < previous
            else GameResult.DRAW
        )
        history.append(RatingPointResponse(date=date, rating=rating, result=result))
        previous = rating
    return history


def _split(total: int, weights: dict[str, int]) -> dict[str, int]:
    """Splits `total` by the weights; the parts add up to `total` exactly."""
    parts: dict[str, int] = {}
    left, weight_left = total, sum(weights.values())
    for key, weight in weights.items():
        part = round(left * weight / weight_left) if weight_left else 0
        parts[key] = part
        left, weight_left = left - part, weight_left - weight
    return {key: part for key, part in parts.items() if part > 0}


def _mock_insights(
    wins: int, losses: int, draws: int, rating: int
) -> PeriodInsightsResponse:
    """Breakdowns of the mock results, consistent with the totals."""
    white = ResultCountsResponse(
        wins=round(wins * (_MOCK_WHITE_SHARE + 0.05)),
        losses=round(losses * (_MOCK_WHITE_SHARE - 0.1)),
        draws=round(draws * _MOCK_WHITE_SHARE),
    )
    black = ResultCountsResponse(
        wins=wins - white.wins, losses=losses - white.losses, draws=draws - white.draws
    )

    games = wins + losses + draws
    sizes = list(
        _split(games, {str(i): w for i, w in enumerate(_MOCK_BUCKET_WEIGHTS)}).values()
    )
    sizes += [0] * (len(OPPONENT_BUCKET_EDGES) - len(sizes))
    buckets = []
    for (low, high), size, win_share in zip(
        OPPONENT_BUCKET_EDGES, sizes, _MOCK_BUCKET_WIN_SHARE, strict=True
    ):
        middle = (
            (low if low is not None else -300) + (high if high is not None else 300)
        ) / 2
        expected = size / (1 + 10 ** (middle / 400))
        buckets.append(
            OpponentBucketResponse(
                low=low,
                high=high,
                games=size,
                score=round(size * (win_share + 0.05), 1),
                expected=round(expected, 2),
            )
        )

    return PeriodInsightsResponse(
        by_color=ColorResultsResponse(white=white, black=black),
        endings=GameEndingsResponse(
            wins=_split(wins, _MOCK_WIN_ENDINGS),
            losses=_split(losses, _MOCK_LOSS_ENDINGS),
            draws=_split(draws, _MOCK_DRAW_ENDINGS),
        ),
        opponents=OpponentStrengthResponse(
            average_rating=rating - 12,
            performance_rating=rating - 12 + round(400 * (wins - losses) / games),
            buckets=buckets,
        ),
    )


def _mock_months(now: datetime) -> list[str]:
    """The mock player's archive months, oldest first, ending with the current month."""
    months = []
    year, month = now.year, now.month
    for _ in range(_MOCK_ARCHIVE_MONTHS):
        months.append(f"{year}-{month:02d}")
        year, month = (year - 1, 12) if month == 1 else (year, month - 1)
    return months[::-1]


def _mock_second_player(
    summary: PlayerStatisticSummaryResponse,
) -> PlayerStatisticSummaryResponse:
    """The sample summary made a bit weaker, so the comparison has a favourite."""
    rating = summary.rating
    played = summary.total_games_played > 0  # "nogames" stays without games
    return summary.model_copy(
        update={
            "wins": max(0, summary.wins - _MOCK_SECOND_PLAYER["wins"]),
            "losses": max(0, summary.losses - _MOCK_SECOND_PLAYER["losses"]),
            "draws": summary.draws + (_MOCK_SECOND_PLAYER["draws"] if played else 0),
            "rating": rating.model_copy(
                update={
                    "current": rating.current - _MOCK_SECOND_PLAYER["current"],
                    "highest": rating.highest - _MOCK_SECOND_PLAYER["highest"],
                }
            ),
        }
    )


class MockPlayersService(PlayersService):
    async def search(self, username: str) -> PlayerSearchProfileResponse:
        if username.casefold() == MOCK_NOT_FOUND_USERNAME:
            raise ChessAPINotFoundError(f"/player/{username}")

        return PlayerSearchProfileResponse(
            username=username,
            url=f"https://www.chess.com/member/{username}",
            avatar=_MOCK_PROFILE.avatar,
            title=_MOCK_PROFILE.title,
        )

    async def suggest(self, prefix: str) -> PlayerSuggestionsResponse:
        exact = None
        if USERNAME_RE.match(prefix):  # 2 characters are not a username yet
            with contextlib.suppress(ChessAPINotFoundError):
                exact = await self.search(prefix)
        titled = ranked(
            (p for p in MOCK_TITLED_PLAYERS if p.username.lower().startswith(prefix)),
            SUGGESTIONS_LIMIT,
        )
        return merge_suggestions(prefix, exact, titled)

    async def compare(self, query: PlayerComparisonQuery) -> PlayerComparisonResponse:
        missing = [
            username
            for username in (query.p1, query.p2)
            if username.casefold().startswith(MOCK_NOT_FOUND_USERNAME)
        ]
        if missing:
            raise ChessComPlayersNotFoundError(missing)

        all_time = PlayerSummaryQuery.model_validate(
            {"period": SummaryPeriod.OVERALL, "timeClass": query.time_class}
        )
        player1 = await self.get_summary(query.p1, all_time)
        player2 = _mock_second_player(await self.get_summary(query.p2, all_time))
        return compare_summaries(query.time_class, player1, player2)

    async def get_profile(self, username: str) -> PlayerProfileResponse:
        if username.casefold() == MOCK_NOT_FOUND_USERNAME:
            raise ChessAPINotFoundError(f"/player/{username}")

        return _MOCK_PROFILE.model_copy(
            update={
                "username": username,
                "url": f"https://www.chess.com/member/{username}",
                "twitch_url": f"https://twitch.tv/{username}",
            }
        )

    async def get_summary(
        self, username: str, query: PlayerSummaryQuery
    ) -> PlayerStatisticSummaryResponse:
        if username.casefold() == MOCK_NOT_FOUND_USERNAME:
            raise ChessAPINotFoundError(f"/player/{username}/stats")

        current, highest = _MOCK_RATINGS[query.time_class]
        wins, losses, draws, change = _MOCK_RESULTS[query.period]
        history: list[RatingPointResponse] = []

        history: list[RatingPointResponse] = []
        insights: PeriodInsightsResponse | None = None

        if username.casefold() == MOCK_NO_GAMES_USERNAME:
            wins = losses = draws = 0
            change = None
        elif change is not None:
            history = _mock_rating_history(current, change, int(query.period))
            insights = _mock_insights(wins, losses, draws, current)

        return PlayerStatisticSummaryResponse(
            username=username,
            day_period=query.period,
            time_class=query.time_class,
            wins=wins,
            losses=losses,
            draws=draws,
            rating=RatingSummaryResponse(
                current=current, highest=highest, expected=None, change=change
            ),
            rating_history=history,
            insights=insights,
        )

    async def get_overall(self, username: str) -> PlayerOverallResponse:
        if username.casefold() == MOCK_NOT_FOUND_USERNAME:
            raise ChessAPINotFoundError(f"/player/{username}/stats")
        if username.casefold() == MOCK_NO_GAMES_USERNAME:
            return PlayerOverallResponse(username=username, time_classes=[])

        wins, losses, draws, _ = _MOCK_RESULTS[SummaryPeriod.OVERALL]
        careers = []
        for index, (time_class, (current, highest)) in enumerate(_MOCK_RATINGS.items()):
            scale = 1 / (index + 1)  # fewer games in the slower time classes
            daily = time_class == TimeClass.DAILY
            careers.append(
                TimeClassCareerResponse(
                    time_class=time_class,
                    current=current,
                    highest=highest,
                    highest_date=datetime(2025, 3 + index, 12, tzinfo=UTC),
                    highest_game_url=f"https://www.chess.com/game/live/{900000 + index}",
                    record=ResultCountsResponse(
                        wins=round(wins * scale),
                        losses=round(losses * scale),
                        draws=round(draws * scale),
                    ),
                    time_per_move=4 * 3600 if daily else None,
                    timeout_percent=2.5 if daily else None,
                )
            )
        return PlayerOverallResponse(
            username=username,
            time_classes=careers,
            fide_rating=_MOCK_PROFILE.fide_rating,
            puzzles=PuzzleStatsResponse(
                tactics_highest=2730,
                tactics_highest_date=datetime(2024, 1, 6, tzinfo=UTC),
                puzzle_rush_best=48,
            ),
        )

    async def get_rating_history(
        self, username: str, query: PlayerRatingHistoryQuery
    ) -> PlayerRatingHistoryResponse:
        if username.casefold() == MOCK_NOT_FOUND_USERNAME:
            raise ChessAPINotFoundError(f"/player/{username}/games/archives")

        months = (
            []
            if username.casefold() == MOCK_NO_GAMES_USERNAME
            else _mock_months(datetime.now(UTC))
        )
        if query.before is not None:
            months = [month for month in months if month < query.before]
        page = months[-query.months :]

        current, _ = _MOCK_RATINGS[query.time_class]
        all_months = _mock_months(datetime.now(UTC))
        points = []
        for month in page:
            back = len(all_months) - 1 - all_months.index(month)  # 0 = this month
            rating = (
                current
                - back * 9
                + (14 if back % 3 == 1 else -6 if back % 3 == 2 else 0)
            )
            played = 20 + (back * 7) % 23
            points.append(
                MonthlyRatingResponse(
                    month=month,
                    rating=rating,
                    results=ResultCountsResponse(
                        wins=played // 2,
                        losses=played // 3,
                        draws=played - played // 2 - played // 3,
                    ),
                )
            )
        return PlayerRatingHistoryResponse(
            username=username,
            time_class=query.time_class,
            months=points,
            earlier=page[0] if len(months) > len(page) else None,
        )
