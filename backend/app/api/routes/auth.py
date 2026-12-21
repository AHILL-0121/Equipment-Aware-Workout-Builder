from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import func, select, tuple_, update

from app.api.routes.dashboard import overview
from app.core import security as sec
from app.core.dependencies import DB, Actor, authenticated
from app.db.base import now
from app.models import Refresh, User
from app.repositories.access import audit
from app.schemas import Change, Login

router = APIRouter(prefix="/auth", tags=["Authentication"])


def identity(user):
    return {
        "isAuthenticated": True,
        "role": user.role,
        "userId": user.code,
        "userName": user.name,
        "username": user.username,
        "email": user.email,
    }


@router.post("/login")
def login(body: Login, db: DB, response: Response, include_overview: bool = False):
    user = db.scalar(
        select(User)
        .where(func.lower(User.username) == body.username.lower())
        .with_for_update()
    )
    valid = sec.verify(user.password_hash if user else sec.dummy, body.password)
    # Give actionable guidance only after a correct password, without revealing
    # whether an arbitrary username is registered.
    if valid and user and not user.is_active and user.deleted_at is None:
        raise HTTPException(
            401, "This account is inactive. Ask the gym admin to activate it."
        )
    if (
        valid
        and user
        and sec.can_sign_in(user)
        and body.role
        and body.role != user.role
    ):
        raise HTTPException(
            401, "Check your portal. Sign in through the " + user.role + " portal."
        )
    if not valid or not user or not sec.can_sign_in(user):
        raise HTTPException(
            401,
            "Check your username and password. Ask your gym admin for a reset if needed.",
        )
    sec.issue(db, user, response)
    # Only an authenticated admin can bootstrap this private summary.
    # Keep the identity-only response for existing API clients.
    if include_overview and user.role == "admin":
        return {**identity(user), "overview": overview(db)}
    return identity(user)


@router.get("/me")
def me(actor: Actor):
    return identity(actor)


@router.post("/refresh")
def refresh(request: Request, response: Response, db: DB):
    token = request.cookies.get("refresh")
    uid, sid = sec.claims(token, "refresh")
    user = db.scalar(
        select(User).where(User.id == uid, User.is_active).with_for_update()
    )
    session = db.scalar(
        select(Refresh)
        .where(
            Refresh.id == sid,
            Refresh.user_id == uid,
            Refresh.token_hash == sec.digest(token),
            Refresh.revoked_at.is_(None),
            Refresh.expires_at > now(),
        )
        .with_for_update()
    )
    if not user or not sec.can_sign_in(user) or not session:
        raise HTTPException(401, "Session expired")
    session.revoked_at = now()
    sec.issue(db, user, response)
    return identity(user)


@router.post("/session")
def session_status(request: Request, response: Response, db: DB):
    """Restore a browser session, rotating only when access has expired."""
    if access := request.cookies.get("access"):
        try:
            return identity(authenticated(db, *sec.claims(access, "access")))
        except HTTPException as exc:
            if exc.status_code != 401:
                raise
    if request.cookies.get("refresh"):
        try:
            return refresh(request, response, db)
        except HTTPException as exc:
            if exc.status_code != 401:
                raise
    return None


@router.post("/logout")
def logout(request: Request, response: Response, db: DB):
    sessions = set()
    for name, path in [("access", "/api"), ("refresh", "/api/auth")]:
        response.delete_cookie(name, path=path)
        try:
            uid, sid = sec.claims(request.cookies.get(name), name)
        except HTTPException:
            continue
        sessions.add((sid, uid))
    if sessions:
        db.execute(
            update(Refresh)
            .where(
                tuple_(Refresh.id, Refresh.user_id).in_(sessions),
                Refresh.revoked_at.is_(None),
            )
            .values(revoked_at=now())
        )
    return {"ok": True}


@router.post("/change-password")
def change_password(body: Change, actor: Actor, db: DB, response: Response):
    db.refresh(actor, with_for_update=True)
    if actor.role == "admin" and len(body.new_password) < 12:
        raise HTTPException(422, "Admin passwords require at least 12 characters")
    if (
        not sec.verify(actor.password_hash, body.current_password)
        or body.current_password == body.new_password
    ):
        raise HTTPException(
            400, "Check the current password and choose a different new password"
        )
    actor.development_only = False
    actor.password_hash = sec.hasher.hash(body.new_password)
    sec.revoke_all(db, actor.id)
    sec.issue(db, actor, response)
    audit(db, actor, "PASSWORD_CHANGED", "user", actor.code, "Password changed")
    return identity(actor)
