"""Operator commands. Run as ``python -m app.cli <command>`` on the server."""

import argparse
import getpass
import sys
from collections.abc import Callable, Sequence

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.crypto import FieldCrypto
from app.core.db import get_engine
from app.services.accounts import create_admin

MIN_ADMIN_PASSWORD = 14


def run_create_admin(
    email: str,
    prompt: Callable[[str], str] = getpass.getpass,
    out: Callable[[str], None] = print,
) -> int:
    password = prompt(f"Password (minimum {MIN_ADMIN_PASSWORD} characters): ")
    if password != prompt("Confirm password: "):
        out("Passwords do not match.")
        return 1

    settings = get_settings()
    with Session(get_engine(), expire_on_commit=False) as session:
        crypto = FieldCrypto(session, settings.MASTER_KEK, settings.KEK_VERSION)
        try:
            user = create_admin(session, crypto, email, password)
        except ValueError as error:
            out(str(error))
            return 1
    out(f"Admin created: {user.email} (status pending_2fa).")
    out("Next: sign in at /login and enrol two-factor authentication at /2fa/setup.")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="Maxi operator tools")
    commands = parser.add_subparsers(dest="command", required=True)
    admin = commands.add_parser("create-admin", help="create the first admin account")
    admin.add_argument("--email", required=True)
    args = parser.parse_args(argv)
    return run_create_admin(args.email)


if __name__ == "__main__":
    sys.exit(main())
