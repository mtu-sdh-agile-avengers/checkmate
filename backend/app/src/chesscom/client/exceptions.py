class ChessAPIError(Exception):
    """Base exception class for external chess API client."""


class ChessAPITooManyRetriesError(ChessAPIError):
    pass


class ChessAPINotFoundError(ChessAPIError):
    """Raised when a requested Chess.com resource is not found."""

    def __init__(self, path: str, message: str | None = None) -> None:

        if message is None:
            message = f"Requested resource not found at path: {path}"

        super().__init__(message)


class ChessComGameNotFoundError(ChessAPINotFoundError):
    """Raised when a game is not in the player's monthly archive.

    The message is meant for the end-user (returned as the 404 `detail`).
    """

    def __init__(
        self, username: str, game_id: str, year: int | None, month: int | None
    ) -> None:
        message = f"Game {game_id} was not found in {username}'s games"
        path = f"/player/{username}/games"
        if year is not None and month is not None:
            message = f"{message} from {year}-{month:02d}"
            path = f"{path}/{year}/{month:02d}"

        super().__init__(path, message)


class ChessComPlayersNotFoundError(ChessAPINotFoundError):
    """Raised when one or more of several requested players do not exist.

    The message is meant for the end-user (returned as the 404 `detail`),
    e.g. "Players ghost1, ghost2 data is unavailable".
    """

    def __init__(self, usernames: list[str]) -> None:
        self.usernames = usernames
        subject = "Player" if len(usernames) == 1 else "Players"
        message = f"{subject} {', '.join(usernames)} data is unavailable"
        super().__init__(f"/player/{usernames[0]}", message)


class ChessAPIRateLimitError(ChessAPIError):
    """Raised when a Chess.com rate limit is exceeded.

    `retry_after` is the pause (seconds) asked by the `Retry-After` header, or None if it was not sent.
    """

    def __init__(self, path: str, retry_after: float | None = None) -> None:
        self.retry_after = retry_after
        message = f"Rate limit exceeded at path: {path}"
        if retry_after is not None:
            message = f"{message} (Retry-After: {retry_after:g}s)"

        super().__init__(message)


class ChessAPIUnavailableError(ChessAPIError):
    """Raised when external chess API is down or encounters server errors (5xx).

    `retryable` is False for errors a repeated request is unlikely to fix (e.g. `500`, `501`).
    """

    def __init__(self, message: str = "", *, retryable: bool = True) -> None:
        self.retryable = retryable
        super().__init__(message)


class ChessAPIParseError(ChessAPIError):
    """Raised when an external chess API response has an unexpected format."""

    def __init__(self, source: str, details: str | None = None) -> None:
        message = f"Unexpected response format from {source}"
        if details:
            message = f"{message}: {details}"

        super().__init__(message)
