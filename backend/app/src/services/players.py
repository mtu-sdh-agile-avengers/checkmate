"""Players service backed by the Chess.com PubAPI (used when RUN_MODE=prod).

The `PlayersService` protocol it implements lives in `src/services/protocols.py`;
the DEV-mode mock lives in `src/services/mocks/players.py`.
"""

import asyncio
from collections.abc import Callable
from datetime import UTC, datetime
from typing import cast

from cachetools import LRUCache
from loguru import logger

from src.chesscom.client.exceptions import (
    ChessAPIError,
    ChessAPINotFoundError,
    ChessComPlayersNotFoundError,
)
from src.chesscom.client.protocols import ExternalChessComAPIClient
from src.chesscom.parser.links import USERNAME_RE
from src.chesscom.parser.models import (
    ArchiveMonth,
    ChessComGame,
    ChessComPlayerStats,
    ChessComRecord,
    ChessComTimeClassStats,
)
from src.chesscom.parser.parser import (
    parse_games_archives,
    parse_monthly_games,
    parse_player_profile,
    parse_player_stats,
)
from src.enums import GameResult, PlayerColor, SummaryPeriod, TimeClass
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
from src.services.processing.statistics import (
    MonthSummary,
    PeriodInsights,
    ResultCounts,
    months_between,
    period_insights,
    period_start,
    select_games,
    summarize_month,
    summarize_period,
)
from src.services.processing.suggestions import SUGGESTIONS_LIMIT, merge_suggestions
from src.services.protocols import PlayersService
from src.services.titled_players import TitledPlayers


def _utc_now() -> datetime:
    return datetime.now(UTC)


# Summaries of finished archive months: a month that is over never changes, so it is kept
# for as long as there is room (least recently used out first) and never asked for again.
# Key: (username, time class, year, month).
_MONTH_CACHE_MAX_ENTRIES = 4096
_closed_months: LRUCache[tuple[str, TimeClass, int, int], MonthSummary] = LRUCache(
    maxsize=_MONTH_CACHE_MAX_ENTRIES
)


# The game that reached a time class's peak, once found: it never changes.
# Key: (username, time class, peak end time as a Unix timestamp).
_peak_games: LRUCache[tuple[str, TimeClass, int], str] = LRUCache(
    maxsize=_MONTH_CACHE_MAX_ENTRIES
)


def clear_month_cache() -> None:
    """Forgets every cached month and peak game (for tests)."""
    _closed_months.clear()
    _peak_games.clear()


def _month_text(month: ArchiveMonth) -> str:
    return f"{month.year}-{month.month:02d}"


def _counts(results: ResultCounts) -> ResultCountsResponse:
    return ResultCountsResponse(
        wins=results.wins, losses=results.losses, draws=results.draws
    )


def _insights_response(insights: PeriodInsights) -> PeriodInsightsResponse:
    return PeriodInsightsResponse(
        by_color=ColorResultsResponse(
            white=_counts(insights.by_color[PlayerColor.WHITE]),
            black=_counts(insights.by_color[PlayerColor.BLACK]),
        ),
        endings=GameEndingsResponse(
            wins=insights.endings[GameResult.WIN],
            losses=insights.endings[GameResult.LOSS],
            draws=insights.endings[GameResult.DRAW],
        ),
        opponents=OpponentStrengthResponse(
            average_rating=insights.average_opponent,
            performance_rating=insights.performance_rating,
            buckets=[
                OpponentBucketResponse(
                    low=bucket.low,
                    high=bucket.high,
                    games=bucket.games,
                    score=bucket.score,
                    expected=bucket.expected,
                )
                for bucket in insights.opponent_buckets
            ],
        ),
    )


def _career(
    time_class: TimeClass, stats: ChessComTimeClassStats, game_url: str | None
) -> TimeClassCareerResponse:
    record = stats.record
    return TimeClassCareerResponse(
        time_class=time_class,
        current=stats.last.rating if stats.last else None,
        highest=stats.best.rating if stats.best else None,
        highest_date=stats.best.date if stats.best else None,
        highest_game_url=game_url,
        record=ResultCountsResponse(
            wins=record.win, losses=record.loss, draws=record.draw
        ),
        time_per_move=record.time_per_move,
        timeout_percent=record.timeout_percent,
    )


def _puzzles(stats: ChessComPlayerStats) -> PuzzleStatsResponse | None:
    highest = stats.tactics.highest if stats.tactics else None
    rush = stats.puzzle_rush.best if stats.puzzle_rush else None
    if highest is None and rush is None:
        return None
    return PuzzleStatsResponse(
        tactics_highest=highest.rating if highest else None,
        tactics_highest_date=highest.date if highest else None,
        puzzle_rush_best=rush.score if rush else None,
    )


def _may_count_for_rating(time_class: TimeClass) -> Callable[[dict], bool]:
    """Pre-filter of raw games, never stricter than `select_games` (defaults match the model)."""
    return lambda game: (
        game.get("time_class") == time_class
        and game.get("rated", True)
        and game.get("rules", "chess") == "chess"
    )


class ChessComPlayersService(PlayersService):
    def __init__(
        self,
        chess_client: ExternalChessComAPIClient,
        now: Callable[[], datetime] = _utc_now,  # replaceable clock for tests
        titled: TitledPlayers | None = None,
    ) -> None:
        self._client = chess_client
        self._now = now
        # The app shares one, loaded once a day (app.state); otherwise a new one.
        self._titled = titled if titled is not None else TitledPlayers(chess_client)

    async def search(self, username: str) -> PlayerSearchProfileResponse:
        # One request: the profile proves the player exists (404 otherwise).
        profile = parse_player_profile(await self._client.get_player_profile(username))

        return PlayerSearchProfileResponse(
            username=profile.username,
            url=profile.url,
            avatar=profile.avatar,
            title=profile.title,
        )

    async def suggest(self, prefix: str) -> PlayerSuggestionsResponse:
        # Both at once: the account with exactly this username, and the titled players.
        exact, titled = await asyncio.gather(
            self._exact_account(prefix),
            self._titled.starting_with(prefix, SUGGESTIONS_LIMIT),
        )
        return merge_suggestions(prefix, exact, titled)

    async def _exact_account(self, username: str) -> PlayerSearchProfileResponse | None:
        """The account with exactly this username, if there is one."""
        if not USERNAME_RE.match(username):
            return None  # 2 characters: shorter than any username
        try:
            return await self.search(username)
        except ChessAPINotFoundError:
            return None
        except ChessAPIError as e:
            # Suggestions only help: without Chess.com they show the titled players.
            logger.warning(f"Suggestions for {username!r} without the account: {e}")
            return None

    async def compare(self, query: PlayerComparisonQuery) -> PlayerComparisonResponse:
        # Both all-time summaries at once: one /stats request per player.
        all_time = PlayerSummaryQuery.model_validate(
            {"period": SummaryPeriod.OVERALL, "timeClass": query.time_class}
        )
        usernames = (query.p1, query.p2)
        results = await asyncio.gather(
            *(self.get_summary(username, all_time) for username in usernames),
            return_exceptions=True,
        )

        # Name every missing player in one message, e.g. "Players a, b data is unavailable"
        missing = [
            username
            for username, result in zip(usernames, results, strict=True)
            if isinstance(result, ChessAPINotFoundError)
        ]
        if missing:
            raise ChessComPlayersNotFoundError(missing)
        for result in results:
            if isinstance(result, BaseException):
                raise result  # e.g. Chess.com unavailable -> 503

        player1, player2 = cast(list[PlayerStatisticSummaryResponse], results)
        return compare_summaries(query.time_class, player1, player2)

    async def get_profile(self, username: str) -> PlayerProfileResponse:
        # FIDE rating is not part of the Chess.com profile, only of /stats (CMG4-65 AC)
        raw_profile, raw_stats = await asyncio.gather(
            self._client.get_player_profile(username),
            self._client.get_player_stats(username),
        )
        player_profile = parse_player_profile(raw_profile)
        stats = parse_player_stats(raw_stats)

        return PlayerProfileResponse(
            username=player_profile.username,
            player_id=player_profile.player_id,
            url=player_profile.url,
            avatar=player_profile.avatar,
            name=player_profile.name,
            title=player_profile.title,
            followers=player_profile.followers,
            country_url=player_profile.country_url,
            location=player_profile.location,
            joined=player_profile.joined,
            last_online=player_profile.last_online,
            status=player_profile.status,
            is_streamer=player_profile.is_streamer,
            twitch_url=player_profile.twitch_url,
            verified=player_profile.verified,
            league=player_profile.league,
            fide_rating=stats.fide,
        )

    async def get_summary(
        self, username: str, query: PlayerSummaryQuery
    ) -> PlayerStatisticSummaryResponse:
        now = self._now()
        since = period_start(query.period, now)

        if since is None:
            # "all": all-time record straight from the stats endpoint (1 request)
            stats = parse_player_stats(await self._client.get_player_stats(username))
            time_class_stats = stats.for_time_class(query.time_class)
            record = time_class_stats.record if time_class_stats else ChessComRecord()
            wins, losses, draws = record.win, record.loss, record.draw
            rating_change, history, insights = None, [], None
        else:
            # recent period: count games from the monthly archives
            raw_stats, games = await asyncio.gather(
                self._client.get_player_stats(username),
                self._load_games(username, since, now, query.time_class),
            )
            time_class_stats = parse_player_stats(raw_stats).for_time_class(
                query.time_class
            )
            selected = select_games(games, username, query.time_class)
            summary = summarize_period(selected, username, since)
            wins, losses, draws = summary.wins, summary.losses, summary.draws
            rating_change = summary.rating_change
            history = [
                RatingPointResponse(
                    date=point.date, rating=point.rating, result=point.result
                )
                for point in summary.rating_history
            ]
            in_period = [game for game in selected if game.end_time >= since]
            found = period_insights(in_period, username)
            insights = _insights_response(found) if found else None

        return PlayerStatisticSummaryResponse(
            username=username,
            day_period=query.period,
            time_class=query.time_class,
            wins=wins,
            losses=losses,
            draws=draws,
            rating=_rating_summary(time_class_stats, rating_change),
            rating_history=history,
            insights=insights,
        )

    async def get_overall(self, username: str) -> PlayerOverallResponse:
        # Chess.com stats hold every time class, FIDE and puzzles; the game behind each
        # peak comes from that month's archive (see _peak_game_url).
        stats = parse_player_stats(await self._client.get_player_stats(username))
        played = [
            (time_class, time_class_stats)
            for time_class in TimeClass
            if (time_class_stats := stats.for_time_class(time_class)) is not None
        ]
        urls = await asyncio.gather(
            *(
                self._peak_game_url(username, time_class, time_class_stats)
                for time_class, time_class_stats in played
            )
        )
        careers = [
            _career(time_class, time_class_stats, url)
            for (time_class, time_class_stats), url in zip(played, urls, strict=True)
        ]
        return PlayerOverallResponse(
            username=username,
            time_classes=careers,
            fide_rating=stats.fide,
            puzzles=_puzzles(stats),
        )

    async def get_rating_history(
        self, username: str, query: PlayerRatingHistoryQuery
    ) -> PlayerRatingHistoryResponse:
        archives = parse_games_archives(
            await self._client.get_player_games_archives(username)
        )
        months = archives.months  # oldest first
        if query.before is not None:
            months = [month for month in months if _month_text(month) < query.before]
        page = months[-query.months :]

        now = self._now()
        current = ArchiveMonth(now.year, now.month)
        summaries = await asyncio.gather(
            *(
                self._month_summary(username, query.time_class, month, month < current)
                for month in page
            )
        )
        return PlayerRatingHistoryResponse(
            username=username,
            time_class=query.time_class,
            months=[
                MonthlyRatingResponse(
                    month=_month_text(summary.month),
                    rating=summary.rating,
                    results=_counts(summary.results),
                )
                for summary in summaries
            ],
            earlier=_month_text(page[0]) if len(months) > len(page) else None,
        )

    async def _month_summary(
        self, username: str, time_class: TimeClass, month: ArchiveMonth, closed: bool
    ) -> MonthSummary:
        """One archive month of the time class; a finished month is fetched only once."""
        key = (username.casefold(), time_class, month.year, month.month)
        if closed and (cached := _closed_months.get(key)) is not None:
            return cached

        raw = await self._monthly_games(username, month)
        games = select_games(
            parse_monthly_games(raw, _may_count_for_rating(time_class)),
            username,
            time_class,
        )
        summary = summarize_month(month, games, username)
        if closed:
            _closed_months[key] = summary
        return summary

    async def _peak_game_url(
        self, username: str, time_class: TimeClass, stats: ChessComTimeClassStats
    ) -> str | None:
        """The game that reached the time class's peak, or None when it cannot be found.

        Chess.com's own link in /stats ("best"."game") points to a game that does not exist
        (hikaru's blitz peak names 184580310677; the real game is 185616989109). The peak's
        date is the exact end time of the real game, so it is looked up in that month's
        archive. Any trouble with the archive leaves the peak without a link, never fails
        the page.
        """
        if stats.best is None:
            return None
        end_time = int(stats.best.date.timestamp())
        key = (username.casefold(), time_class, end_time)
        if (cached := _peak_games.get(key)) is not None:
            return cached
        month = ArchiveMonth(stats.best.date.year, stats.best.date.month)
        try:
            raw = await self._monthly_games(username, month)
        except ChessAPIError as error:
            logger.warning(
                f"Peak game of {username} ({time_class}) not looked up: {error!r}"
            )
            return None
        for game in raw.get("games", []):
            if (
                game.get("end_time") == end_time
                and game.get("time_class") == time_class
            ):
                url = game.get("url")
                if isinstance(url, str):
                    _peak_games[key] = url
                    return url
        return None

    async def _monthly_games(self, username: str, month: ArchiveMonth) -> dict:
        """One archive month's games; a month Chess.com lists but cannot serve counts as empty.

        Chess.com's archive list sometimes names a month whose archive answers 404 (hikaru's
        2021/01, for one). The player exists (the list came back), so one missing month must
        not fail the whole history or summary as "player not found": it has no games.
        """
        try:
            return await self._client.get_player_monthly_games(
                username, str(month.year), f"{month.month:02d}"
            )
        except ChessAPINotFoundError:
            logger.warning(
                f"Archive {month.year}/{month.month:02d} of {username} is listed but missing: "
                "counted as a month without games"
            )
        return {"games": []}

    async def _load_games(
        self, username: str, since: datetime, until: datetime, time_class: TimeClass
    ) -> list[ChessComGame]:
        """Loads the player's games of the time class from every archive month between since and until."""
        archives = parse_games_archives(
            await self._client.get_player_games_archives(username)
        )
        available = set(archives.months)
        months = [m for m in months_between(since, until) if m in available]

        monthly_responses = await asyncio.gather(
            *(self._monthly_games(username, month) for month in months)
        )
        keep = _may_count_for_rating(time_class)
        return [
            game for raw in monthly_responses for game in parse_monthly_games(raw, keep)
        ]


def _rating_summary(
    time_class_stats: ChessComTimeClassStats | None, change: int | None
) -> RatingSummaryResponse:
    last = time_class_stats.last if time_class_stats else None
    best = time_class_stats.best if time_class_stats else None
    return RatingSummaryResponse(
        current=last.rating if last else None,
        highest=best.rating if best else None,
        expected=None,  # ML-estimated rating comes with CMG4-11
        change=change,
    )
