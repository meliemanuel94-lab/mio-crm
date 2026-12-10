"""In-process WebSocket hub: every mutation broadcasts a small {topic, client_id} event and
connected browsers invalidate the matching react-query keys."""

import logging

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class Hub:
    def __init__(self) -> None:
        self.sockets: set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        self.sockets.add(ws)
        await self.broadcast({"topic": "presence", "count": len(self.sockets)})

    async def disconnect(self, ws: WebSocket) -> None:
        self.sockets.discard(ws)
        await self.broadcast({"topic": "presence", "count": len(self.sockets)})

    async def broadcast(self, event: dict) -> None:
        dead = []
        for ws in list(self.sockets):
            try:
                await ws.send_json(event)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.sockets.discard(ws)


hub = Hub()


async def emit(topic: str, client_id: str | None = None) -> None:
    await hub.broadcast({"topic": topic, "client_id": client_id})
