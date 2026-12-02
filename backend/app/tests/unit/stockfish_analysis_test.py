"""Tests for Stockfish move evaluation and categorisation (CMG4-70).

Most tests use a fake engine with scripted evaluations, so they run without Stockfish.
The last test runs the real engine and is skipped unless STOCKFISH_PATH is set in
`.env` (or `stockfish` is on PATH).
"""

import asyncio
import shutil
import sys
import threading
from types import SimpleNamespace

import chess
import chess.engine
import pytest
from pydantic import ValidationError

from src.analysis import stockfish
from src.analysis.stockfish import (
    CategoryThresholds,
    EngineSettings,
    PlayLevelSettings,
    PositionAnalysis,
    StockfishConfig,
    StockfishEngine,
    categorize_move,
    evaluate_moves,
    load_stockfish_config,
    run_with_engine,
)
from src.chesscom.parser.parser import parse_pgn_moves
from src.config import get_config
from src.enums import ComputerLevel, MoveCategory, PlayerColor
from src.services.exceptions import ChessEngineUnavailableError

FOOLS_MATE_PGN = "1. f3 e5 2. g4 Qh4# 0-1"

THRESHOLDS = CategoryThresholds(
    good_max_loss=50,
    inaccuracy_max_loss=100,
    blunder_min_loss=300,
    miss_winning_advantage=200,
    mate_score=10000,
)
CONFIG = StockfishConfig(
    engine=EngineSettings(depth=10, threads=1, hash_mb=16),
    categories=THRESHOLDS,
    play=load_stockfish_config().play,
)


class FakeEngine:
    """Returns scripted analyses, keyed by FEN; records which positions were asked."""

    def __init__(self, analyses: dict[str, PositionAnalysis]) -> None:
        self._analyses = analyses
        self.calls: list[str] = []

    async def analyse(self, board: chess.Board) -> PositionAnalysis:
        self.calls.append(board.fen())
        return self._analyses[board.fen()]


def _white_cp(cp: int, best_uci: str) -> PositionAnalysis:
    return PositionAnalysis(
        score=chess.engine.PovScore(chess.engine.Cp(cp), chess.WHITE),
        best_move=chess.Move.from_uci(best_uci),
    )


# Configuration ----------------------------------------------------------------------


def test_load_stockfish_config_from_repo_file():
    config = load_stockfish_config()

    assert config.engine.depth == 15
    assert config.engine.threads == 1
    assert config.engine.hash_mb == 128
    assert config.categories == THRESHOLDS
    # one strength per level of the In-Game Chess page, aimed at a human rating
    play = config.play
    # ~300 and ~1000: below Stockfish's minimum Elo, so weakest Stockfish + random moves
    assert play[ComputerLevel.BEGINNER].uci_elo is None
    assert play[ComputerLevel.BEGINNER].skill_level == 0
    assert play[ComputerLevel.INTERMEDIATE].uci_elo is None
    assert play[ComputerLevel.INTERMEDIATE].skill_level == 0
    assert (
        play[ComputerLevel.BEGINNER].random_move_percent
        > play[ComputerLevel.INTERMEDIATE].random_move_percent
        > 0
    )
    # ~1800 and ~2400: Stockfish's own Elo limit, no random moves
    assert play[ComputerLevel.ADVANCED].uci_elo == 1800
    assert play[ComputerLevel.EXPERT].uci_elo == 2400
    assert play[ComputerLevel.ADVANCED].random_move_percent == 0
    assert play[ComputerLevel.EXPERT].random_move_percent == 0


def test_load_stockfish_config_rejects_unknown_keys(tmp_path):
    path = tmp_path / "stockfish.toml"
    path.write_text(
        "[engine]\ndepth = 15\nthreads = 1\nhash_mb = 128\ndeph = 20\n"
        "[categories]\ngood_max_loss = 20\ninaccuracy_max_loss = 100\n"
        "blunder_min_loss = 300\nmiss_winning_advantage = 200\nmate_score = 10000\n"
        + "".join(
            f"[play.{level}]\nskill_level = 5\ndepth = 5\nmovetime_ms = 100\n"
            for level in ("beginner", "intermediate", "advanced", "expert")
        )
    )

    with pytest.raises(ValidationError):  # "deph" is a typo of "depth"
        load_stockfish_config(path)


def test_stockfish_engine_without_path_raises():
    with pytest.raises(ChessEngineUnavailableError, match="STOCKFISH_PATH"):
        StockfishEngine(None, CONFIG.engine)


@pytest.mark.anyio
async def test_a_loop_that_cannot_start_processes_is_an_engine_error(monkeypatch):
    # e.g. the SelectorEventLoop of `uvicorn --reload` on Windows
    async def cannot_start(*args, **kwargs):
        raise NotImplementedError

    monkeypatch.setattr(chess.engine, "popen_uci", cannot_start)

    with pytest.raises(ChessEngineUnavailableError, match="Cannot start Stockfish"):
        async with StockfishEngine("stockfish", CONFIG.engine):
            pass


@pytest.mark.anyio
@pytest.mark.parametrize("own_loop", [False, True])
async def test_run_with_engine_without_path_raises(monkeypatch, own_loop):
    monkeypatch.setattr(
        "src.analysis.stockfish._loop_can_start_processes", lambda: not own_loop
    )

    with pytest.raises(ChessEngineUnavailableError, match="STOCKFISH_PATH"):
        await run_with_engine(
            None, CONFIG.engine, lambda engine: engine.analyse(chess.Board())
        )


class BrokenProtocol:
    """Stands in for a running Stockfish process that fails or has no move."""

    def __init__(self, error: Exception | None = None, move=None) -> None:
        self._error = error
        self._move = move

    async def configure(self, options: dict) -> None:
        pass

    async def analyse(self, board, limit):
        raise self._error

    async def play(self, board, limit):
        if self._error is not None:
            raise self._error
        return SimpleNamespace(move=self._move)


def engine_with(protocol: BrokenProtocol) -> StockfishEngine:
    engine = StockfishEngine("stockfish", CONFIG.engine)
    engine._engine = protocol  # white-box: as if __aenter__ had started the process
    return engine


@pytest.mark.anyio
@pytest.mark.parametrize(
    "error",
    [chess.engine.EngineError("bad option"), chess.engine.EngineTerminatedError()],
)
async def test_engine_failures_are_engine_errors(error):
    engine = engine_with(BrokenProtocol(error))
    level = CONFIG.play[ComputerLevel.BEGINNER]

    with pytest.raises(ChessEngineUnavailableError, match="Stockfish failed"):
        await engine.analyse(chess.Board())
    with pytest.raises(ChessEngineUnavailableError, match="Stockfish failed"):
        await engine.play(chess.Board(), level)


def test_uci_elo_must_be_within_stockfish_range():
    with pytest.raises(ValidationError):  # Stockfish cannot play below 1320
        PlayLevelSettings(uci_elo=1000, movetime_ms=100)
    with pytest.raises(ValidationError):
        PlayLevelSettings(random_move_percent=101, movetime_ms=100)


class RecordingProtocol(BrokenProtocol):
    """A working engine that records its options and search limit."""

    def __init__(self) -> None:
        super().__init__(move=chess.Move.from_uci("e2e4"))
        self.options: dict = {}
        self.limit = None

    async def configure(self, options: dict) -> None:
        self.options.update(options)

    async def play(self, board, limit):
        self.limit = limit
        return await super().play(board, limit)


@pytest.mark.anyio
async def test_elo_levels_limit_stockfish_strength():
    protocol = RecordingProtocol()

    await engine_with(protocol).play(chess.Board(), CONFIG.play[ComputerLevel.EXPERT])

    assert protocol.options["UCI_LimitStrength"] is True
    assert protocol.options["UCI_Elo"] == 2400
    # thinking time only, as Stockfish calibrated it
    assert protocol.limit.depth is None
    assert protocol.limit.time == 1.0


@pytest.mark.anyio
async def test_skill_levels_do_not_limit_by_elo():
    protocol = RecordingProtocol()

    await engine_with(protocol).play(chess.Board(), CONFIG.play[ComputerLevel.BEGINNER])

    assert protocol.options["UCI_LimitStrength"] is False
    assert "UCI_Elo" not in protocol.options
    assert protocol.options["Skill Level"] == 0
    assert protocol.limit.depth == 1


@pytest.mark.anyio
async def test_no_move_from_the_engine_is_an_engine_error():
    engine = engine_with(BrokenProtocol(move=None))

    with pytest.raises(ChessEngineUnavailableError, match="no move"):
        await engine.play(chess.Board(), CONFIG.play[ComputerLevel.BEGINNER])


@pytest.mark.anyio
async def test_the_engine_is_only_usable_inside_async_with():
    engine = StockfishEngine("stockfish", CONFIG.engine)

    with pytest.raises(RuntimeError, match="async with"):
        _ = engine.name
    await engine.__aexit__(None, None, None)  # leaving without a process is fine


@pytest.mark.anyio
async def test_windows_selector_loop_cannot_start_processes(monkeypatch):
    class ProactorEventLoop:  # stands in for the Windows-only class
        pass

    monkeypatch.setattr(sys, "platform", "win32")
    monkeypatch.setattr(asyncio, "ProactorEventLoop", ProactorEventLoop, raising=False)

    assert stockfish._loop_can_start_processes() is False
    assert stockfish._process_loop_factory() is ProactorEventLoop


@pytest.mark.anyio
async def test_a_drawn_final_position_is_scored_without_the_engine():
    stalemate = chess.Board("k7/8/1Q6/8/8/8/8/K7 b - - 0 1")
    engine = FakeEngine({})  # would fail if asked

    analysis = await stockfish._analyse_position(stalemate, engine)

    assert analysis.score.white() == chess.engine.Cp(0)
    assert analysis.best_move is None
    assert engine.calls == []


# Categories -------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("played_best_move", "best_cp", "played_cp", "expected"),
    [
        (True, 50, 40, MoveCategory.BEST),  # engine's top move, whatever the numbers
        (False, 50, 50, MoveCategory.GOOD),  # no loss
        (False, 50, 25, MoveCategory.GOOD),  # loss 25: not really a mistake
        (False, 50, 0, MoveCategory.GOOD),  # loss 50 (boundary)
        (False, 50, -1, MoveCategory.INACCURACY),  # loss 51
        (False, 50, -50, MoveCategory.INACCURACY),  # loss 100 (boundary)
        (False, 50, -51, MoveCategory.MISS),  # loss 101
        (False, 50, -249, MoveCategory.MISS),  # loss 299
        (False, 50, -250, MoveCategory.BLUNDER),  # loss 300 (boundary)
        (False, 9999, 0, MoveCategory.BLUNDER),  # missed a forced mate
        (False, 250, 150, MoveCategory.MISS),  # loss 100, but gave up a winning +250
        (False, 210, 195, MoveCategory.GOOD),  # below +200 now, but loss is tiny
        (False, 230, 190, MoveCategory.GOOD),  # below +200 now, loss 40 is still good
        (False, 500, 420, MoveCategory.INACCURACY),  # loss 80, still clearly winning
        (False, -100, -300, MoveCategory.MISS),  # loss 200 while already worse
    ],
)
def test_categorize_move(played_best_move, best_cp, played_cp, expected):
    category = categorize_move(
        played_best_move=played_best_move,
        best_cp=best_cp,
        played_cp=played_cp,
        thresholds=THRESHOLDS,
    )

    assert category == expected


# Evaluating a game ------------------------------------------------------------------


@pytest.fixture
def fools_mate():
    return parse_pgn_moves(FOOLS_MATE_PGN)


@pytest.fixture
def fools_mate_engine(fools_mate):
    start, after_f3, after_e5, after_g4, _mate = fools_mate.fens
    return FakeEngine(
        {
            start: _white_cp(30, "e2e4"),
            after_f3: _white_cp(-40, "e7e5"),
            after_e5: _white_cp(-50, "e2e4"),
            # Black to move and mates in 1
            after_g4: PositionAnalysis(
                score=chess.engine.PovScore(chess.engine.Mate(1), chess.BLACK),
                best_move=chess.Move.from_uci("d8h4"),
            ),
        }
    )


@pytest.mark.anyio
async def test_evaluate_moves_fools_mate(fools_mate, fools_mate_engine):
    evaluations = await evaluate_moves(fools_mate, fools_mate_engine, CONFIG)

    assert [e.san for e in evaluations] == ["f3", "e5", "g4", "Qh4#"]
    assert [e.uci for e in evaluations] == ["f2f3", "e7e5", "g2g4", "d8h4"]
    assert [e.color for e in evaluations] == [
        PlayerColor.WHITE,
        PlayerColor.BLACK,
        PlayerColor.WHITE,
        PlayerColor.BLACK,
    ]
    assert [e.best_move_san for e in evaluations] == ["e4", "e5", "e4", "Qh4#"]
    assert [e.category for e in evaluations] == [
        MoveCategory.INACCURACY,  # f3: +30 -> -40, loss 70
        MoveCategory.BEST,  # e5: engine's top move
        MoveCategory.BLUNDER,  # g4: allows mate in 1
        MoveCategory.BEST,  # Qh4#: engine's top move
    ]
    # evaluation after each move, from White's point of view
    assert [e.eval_cp for e in evaluations] == [-40, -50, -9999, -10000]
    # API contract (CMG4-73): half-move number, position after the move, forced mate
    assert [e.ply for e in evaluations] == [1, 2, 3, 4]
    assert [e.move_number for e in evaluations] == [1, 1, 2, 2]
    assert [e.fen for e in evaluations] == fools_mate.fens[1:]
    assert [e.mate_in for e in evaluations] == [None, None, -1, 0]


@pytest.mark.anyio
async def test_evaluate_moves_does_not_ask_engine_about_game_over_position(
    fools_mate, fools_mate_engine
):
    await evaluate_moves(fools_mate, fools_mate_engine, CONFIG)

    # 4 positions before the 4 moves; the final checkmate is scored without the engine
    assert fools_mate_engine.calls == fools_mate.fens[:4]


@pytest.mark.anyio
async def test_evaluate_moves_game_without_moves():
    engine = FakeEngine({})

    assert await evaluate_moves(parse_pgn_moves("*"), engine, CONFIG) == []


# Real Stockfish (skipped when it is not installed) ----------------------------------

STOCKFISH_PATH = get_config().stockfish_path or shutil.which("stockfish")


@pytest.mark.anyio
@pytest.mark.integration  # starts a real Stockfish process
@pytest.mark.skipif(not STOCKFISH_PATH, reason="Stockfish is not installed")
async def test_real_stockfish_fools_mate(fools_mate):
    async with StockfishEngine(STOCKFISH_PATH, CONFIG.engine) as engine:
        evaluations = await evaluate_moves(fools_mate, engine, CONFIG)

        assert "Stockfish" in engine.name

    by_san = {e.san: e for e in evaluations}
    assert by_san["g4"].category == MoveCategory.BLUNDER  # allows mate in 1
    assert by_san["Qh4#"].category == MoveCategory.BEST
    assert by_san["Qh4#"].eval_cp == -10000  # White is checkmated


@pytest.mark.anyio
@pytest.mark.integration  # starts a real Stockfish process
@pytest.mark.skipif(not STOCKFISH_PATH, reason="Stockfish is not installed")
@pytest.mark.parametrize("own_loop", [False, True])
async def test_run_with_engine_real_stockfish(monkeypatch, own_loop):
    # own_loop=True is the Windows dev server: the engine runs in a worker thread
    monkeypatch.setattr(
        "src.analysis.stockfish._loop_can_start_processes", lambda: not own_loop
    )
    board = chess.Board()
    threads = []

    async def play(engine: StockfishEngine) -> chess.Move:
        threads.append(threading.get_ident())
        return await engine.play(board, CONFIG.play[ComputerLevel.BEGINNER])

    move = await run_with_engine(STOCKFISH_PATH, CONFIG.engine, play)

    assert move in board.legal_moves
    assert (threads[0] != threading.get_ident()) == own_loop
