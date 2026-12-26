from typing import Annotated

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select, text
from sqlalchemy.orm import Session, defer

from app.core.security import can_sign_in, claims
from app.db.base import now
from app.db.session import database
from app.models import Refresh, User

DB = Annotated[Session, Depends(database, scope="function")]


def session_user(request: Request, db: DB):
    uid, sid = claims(request.cookies.get("access"), "access")
    # Serialize cross-table changes in this single gym (inventory, assignments and approvals).
    if request.method != "GET" and not request.url.path.endswith("/generate"):
        db.execute(text("select pg_advisory_xact_lock(160061)"))
    return authenticated(db, uid, sid)


def authenticated(db, uid, sid):
    user = db.scalar(
        select(User)
        .options(defer(User.password_hash))
        .join(Refresh)
        .where(
            User.id == uid,
            User.is_active,
            Refresh.id == sid,
            Refresh.revoked_at.is_(None),
            Refresh.expires_at > now(),
        )
    )
    if not user or not can_sign_in(user):
        raise HTTPException(401, "Invalid session")
    return user


SessionUser = Annotated[User, Depends(session_user)]


def current(user: SessionUser):
    if user.must_change_password:
        raise HTTPException(403, "Change your temporary password to continue")
    return user


Actor = Annotated[User, Depends(current)]


def permit(role):
    def authorized(actor: Actor):
        if actor.role != role:
            raise HTTPException(403, "Access denied")
        return actor

    return authorized


Admin = Annotated[User, Depends(permit("admin"))]
Coach = Annotated[User, Depends(permit("trainer"))]
Member = Annotated[User, Depends(permit("trainee"))]
