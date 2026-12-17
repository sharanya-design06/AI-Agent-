import logging
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_engine
from app.scheduler.worker import run_once

logger = logging.getLogger("maxi.scheduler")


class HealthHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path != "/health":
            self.send_error(404)
            return
        body = b'{"status":"ok"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:
        return


def _health_server() -> ThreadingHTTPServer:
    server = ThreadingHTTPServer(("0.0.0.0", 8080), HealthHandler)  # noqa: S104
    server.daemon_threads = True
    return server


def main() -> None:
    settings = get_settings()
    engine = get_engine()
    server = _health_server()
    threading.Thread(target=server.serve_forever, daemon=True).start()

    while True:
        try:
            with Session(engine) as session:
                run_once(session, settings)
        except Exception as error:
            logger.error("scheduler_error type=%s", type(error).__name__)
        time.sleep(30)


if __name__ == "__main__":
    main()
