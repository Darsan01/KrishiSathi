"""TOTP two-factor codes using only the Python standard library (RFC 6238)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _code_at(secret: str, counter: int) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF
    return f"{value % 1_000_000:06d}"


def current_code(secret: str, at: float | None = None) -> str:
    return _code_at(secret, int((at if at is not None else time.time()) // 30))


def verify(secret: str, code: str, window: int = 1) -> bool:
    if not secret or not code:
        return False
    code = code.strip().replace(" ", "")
    counter = int(time.time() // 30)
    return any(hmac.compare_digest(_code_at(secret, counter + delta), code)
               for delta in range(-window, window + 1))


def otpauth_url(secret: str, email: str, issuer: str = "Chiya Sathi") -> str:
    label = quote(f"{issuer}:{email}")
    return (f"otpauth://totp/{label}?secret={secret}"
            f"&issuer={quote(issuer)}&digits=6&period=30")
