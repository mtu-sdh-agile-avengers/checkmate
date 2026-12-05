"""Games service backed by the Chess.com PubAPI (used when RUN_MODE=prod).

The `GamesService` protocol it implements lives in `src/services/protocols.py`;
the DEV-mode mock lives in `src/services/mocks/games.py`.
"""

from collections.abc import Awaitable, Callable

from src.analysis.stockfish import (
    EngineSettings,
    StockfishConfig,
    StockfishEngine,
    evaluate_moves,
    load_stockfish_config,
    run_with_engine,
)
from src.chesscom.client.client import ExternalChessComAPIClient
from src.chesscom.client.exceptions import (
    ChessAPIParseError,
    ChessComGameNotFoundError,
)
from src.chesscom.parser.models import (
    STANDARD_START_FEN,
    ArchiveMonth,
    ChessComGame,
    last_url_segment,
)
from src.chesscom.parser.parser import (
    parse_games_archives,
    parse_monthly_games,
    parse_pgn_moves,
)
from src.config import get_config
from src.schemas.games import (
    GameAnalysisResponse,
    GameBoardDetailsResponse,
    GameMemberResponse,
    GameResponse,
    MoveEvaluationResponse,
    PaginatedGameListResponse,
    PlayerGameHistoryListQuery,
    PlayerGameSearchQuery,
)
from src.services.exceptions import (
    ChessEngineUnavailableError,
    GameAnalysisUnavailableError,
)
from src.services.processing.pagination import build_game_list
from src.services.protocols import GamesService

# What the engine returns for one game: the engine's name and every move's evaluation
type EngineResult = tuple[str, list[MoveEvaluationResponse]]
type AnalysisTask = Callable[[StockfishEngine], Awaitable[EngineResult]]
# Starts the engine, runs the task with it and stops it again (a fake in tests)
type EngineRunner = Callable[[EngineSettings, AnalysisTask], Awaitable[EngineResult]]


async def run_stockfish(settings: EngineSettings, task: AnalysisTask) -> EngineResult:
    """The default EngineRunner: Stockfish at STOCKFISH_PATH (from .env)."""
    return await run_with_engine(get_config().stockfish_path, settings, task)


class ChessComGamesService(GamesService):
    def __init__(
        self,
        chess_client: ExternalChessComAPIClient,
        run_engine: EngineRunner = run_stockfish,
        stockfish_config: StockfishConfig | None = None,
    ) -> None:
        self._client = chess_client
        self._run_engine = run_engine
        self._stockfish_config = stockfish_config

    async def get_game_history_list(
        self, username: str, query: PlayerGameHistoryListQuery
    ) -> PaginatedGameListResponse:
        month = await self._archive_month(username, query)
        if month is None:
            return build_game_list([], None, query)

        games = await self._month_games(username, month)
        items = [to_game_response(game, username) for game in games]
        return build_game_list(items, month, query)

    async def get_game_board_details(
        self, username: str, query: PlayerGameSearchQuery
    ) -> GameBoardDetailsResponse:
        game = await self._find_game(username, query)
        return to_game_board_details(game, username)

    async def analyze_game_board(
        self, username: str, query: PlayerGameSearchQuery
    ) -> GameAnalysisResponse:
        """Every move of the game evaluated by Stockfish (CMG4-88, contract: CMG4-73).

        Raises ChessComGameNotFoundError (404) before the engine is started, and
        GameAnalysisUnavailableError (503) when the engine cannot be used.
        """
        game = await self._find_game(username, query)
        if not game.pgn:
            raise ChessAPIParseError("monthly games", f"game {game.url} has no PGN")
        game_moves = parse_pgn_moves(game.pgn)
        config = self._stockfish_config or load_stockfish_config()

        async def analyse(engine: StockfishEngine) -> EngineResult:
            return engine.name, await evaluate_moves(game_moves, engine, config)

        try:
            engine_name, evaluations = await self._run_engine(config.engine, analyse)
        except ChessEngineUnavailableError as e:
            # the engine's own error has the In-Game Chess message; use the replay page's
            raise GameAnalysisUnavailableError(str(e)) from e

        return GameAnalysisResponse(
            game_id=game.game_id,
            game_url=game.url,
            engine=engine_name,
            depth=config.engine.depth,
            initial_fen=game_moves.initial_fen,
            moves=evaluations,
        )

    # Helper functions (call client & parser directly) ----------------------------------------------

    async def _find_game(
        self, username: str, query: PlayerGameSearchQuery
    ) -> ChessComGame:
        """Finds the game in the requested (or latest) monthly archive of the player."""
        month = await self._archive_month(username, query)
        if month is not None:  # if None, then player has never finished a game
            # validate only the game we look for, not the whole month
            same_id = lambda game: (
                last_url_segment(str(game.get("url", ""))) == query.game_id
            )
            for game in await self._month_games(username, month, keep=same_id):
                return game

        raise ChessComGameNotFoundError(
            username,
            query.game_id,
            month.year if month else None,
            month.month if month else None,
        )

    async def _archive_month(
        self, username: str, query: PlayerGameSearchQuery | PlayerGameHistoryListQuery
    ) -> ArchiveMonth | None:
        """Returns (parsed) requested archive month, or the latest one; None if there are none."""
        if query.year is not None and query.month is not None:
            return ArchiveMonth(query.year, query.month)

        archives = parse_games_archives(
            await self._client.get_player_games_archives(username)
        )
        return archives.months[-1] if archives.months else None

    async def _month_games(
        self,
        username: str,
        month: ArchiveMonth,
        keep: Callable[[dict], bool] | None = None,
    ) -> list[ChessComGame]:
        """Returns (parsed) games of the month that `keep` accepts (all by default)."""
        raw_games = await self._client.get_player_monthly_games(
            username, str(month.year), f"{month.month:02d}"
        )
        return parse_monthly_games(raw_games, keep)


# Mappings of Chess.com games to Response schemas ----------------------------------------------


def to_game_response(game: ChessComGame, username: str) -> GameResponse:
    """Returns game details from the point of view of `username` (selected player)."""
    return GameResponse(**_game_fields(game, username))


def to_game_board_details(
    game: ChessComGame, username: str
) -> GameBoardDetailsResponse:
    """Builds GameBoardDetailsResponse from ChessComGame (game with the moves (PGN) and positions (FEN) for the game details page)."""
    if not game.pgn or not game.fen:
        raise ChessAPIParseError("monthly games", f"game {game.url} has no PGN / FEN")

    return GameBoardDetailsResponse(
        **_game_fields(game, username),
        pgn=game.pgn,
        initial_setup=game.initial_setup or STANDARD_START_FEN,
        fen=game.fen,
    )


def _game_fields(game: ChessComGame, username: str) -> dict:
    player = game.side_of(username)
    opponent = game.opponent_of(username)
    return {
        "id": game.game_id,
        "url": game.url,
        "time_class": game.time_class,
        "time_control": game.time_control,
        "end_time": game.end_time,
        "rated": game.rated,
        "rules": game.rules,
        "color": game.color_of(username),
        "result": game.result_for(username),
        "player": GameMemberResponse(username=player.username, rating=player.rating),
        "opponent": GameMemberResponse(
            username=opponent.username, rating=opponent.rating
        ),
    }
