from collections import defaultdict, deque
from time import monotonic

from fastapi import HTTPException, Request

HOUR = 3600
ADDRESSES = 10_000


class PerHour:
    """Lets one address do something a number of times per hour. Counts in this process only."""

    def __init__(self, times: int) -> None:
        self.times = times
        self.calls: defaultdict[str, deque[float]] = defaultdict(deque)

    def __call__(self, request: Request) -> None:
        now = monotonic()
        if len(self.calls) > ADDRESSES:
            recent = {who: calls for who, calls in self.calls.items() if calls[-1] > now - HOUR}
            self.calls = defaultdict(deque, recent)
        calls = self.calls[request.client.host if request.client else ""]
        while calls and calls[0] <= now - HOUR:
            calls.popleft()
        if len(calls) >= self.times:
            wait = str(int(calls[0] + HOUR - now) + 1)
            raise HTTPException(429, "Too many requests, try again later", {"Retry-After": wait})
        calls.append(now)
