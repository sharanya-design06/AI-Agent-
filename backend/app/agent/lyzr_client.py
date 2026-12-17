import json
import urllib.error
import urllib.request
from typing import Any


class LyzrUnavailable(Exception):
    pass


class LyzrClient:
    def __init__(
        self,
        base_url: str,
        api_key: str,
        agent_id: str,
        *,
        timeout_seconds: float = 20,
        retries: int = 1,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.agent_id = agent_id
        self.timeout_seconds = timeout_seconds
        self.retries = retries

    def call(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.base_url or not self.api_key or not self.agent_id:
            raise LyzrUnavailable()
        user_ref = payload.get("user_ref")
        message = payload.get("message")
        if not isinstance(user_ref, str) or not isinstance(message, str):
            raise LyzrUnavailable()
        body = json.dumps(
            {
                "user_id": user_ref,
                "agent_id": self.agent_id,
                "session_id": f"{self.agent_id}-{user_ref[:12]}",
                "message": message,
            },
            separators=(",", ":"),
        ).encode()
        headers = {
            "x-api-key": self.api_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        last_error: Exception | None = None
        for _ in range(self.retries + 1):
            try:
                request = urllib.request.Request(  # noqa: S310
                    self.base_url,
                    data=body,
                    headers=headers,
                    method="POST",
                )
                with urllib.request.urlopen(  # noqa: S310
                    request, timeout=self.timeout_seconds
                ) as response:
                    result = json.loads(response.read().decode())
                if not isinstance(result, dict):
                    raise LyzrUnavailable()
                return result
            except (
                urllib.error.HTTPError,
                urllib.error.URLError,
                TimeoutError,
                OSError,
                json.JSONDecodeError,
            ) as error:
                last_error = error
        raise LyzrUnavailable() from last_error
