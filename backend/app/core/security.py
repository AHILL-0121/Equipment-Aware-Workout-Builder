from datetime import timedelta
from hashlib import sha256
from uuid import UUID, uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException
from sqlalchemy import update

from app.core.config import settings
from app.db.base import now
from app.models import Refresh

hasher = PasswordHasher()
dummy = hasher.hash(str(uuid4()))


def can_sign_in(user):
    return (
        user.is_active
        and user.deleted_at is None
        and (not user.development_only or settings.app_env == "development")
    )


def verify(encoded, password):
    try:
        return hasher.verify(encoded, password)
    except (InvalidHashError, VerificationError):
        return False


def digest(token):
    return sha256(token.encode()).hexdigest()


def claims(token, kind):
    try:
        payload = jwt.decode(
            token or "",
            settings.jwt_secret_key.get_secret_value(),
            algorithms=["HS256"],
            issuer="coachplan",
            options={"require": ["exp", "sub", "sid", "kind"]},
        )
        if payload["kind"] != kind:
            raise ValueError
        return UUID(payload["sub"]), UUID(payload["sid"])
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise HTTPException(401, "Session expired. Please sign in again.")


def issue(db, user, response):
    sid = uuid4()
    issued = now()
    for kind, ttl in [
        ("access", timedelta(minutes=settings.access_token_expire_minutes)),
        ("refresh", timedelta(days=settings.refresh_token_expire_days)),
    ]:
        token = jwt.encode(
            {
                "iss": "coachplan",
                "sub": str(user.id),
                "sid": str(sid),
                "kind": kind,
                "iat": issued,
                "exp": issued + ttl,
            },
            settings.jwt_secret_key.get_secret_value(),
            algorithm="HS256",
        )
        response.set_cookie(
            kind,
            token,
            max_age=int(ttl.total_seconds()),
            httponly=True,
            secure=settings.production,
            samesite="lax",
            path="/api" if kind == "access" else "/api/auth",
        )
        if kind == "refresh":
            db.add(
                Refresh(
                    id=sid,
                    user_id=user.id,
                    expires_at=issued + ttl,
                    token_hash=digest(token),
                )
            )


def revoke_all(db, uid):
    db.execute(
        update(Refresh)
        .where(Refresh.user_id == uid, Refresh.revoked_at.is_(None))
        .values(revoked_at=now())
    )
