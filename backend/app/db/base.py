from datetime import UTC, datetime
from uuid import uuid4

import sqlalchemy as sa
from sqlalchemy.orm import DeclarativeBase


def now():
    return datetime.now(UTC)


class Base(DeclarativeBase):
    metadata = sa.MetaData(schema="coachplan")


def pk():
    return sa.Column(sa.Uuid, primary_key=True, default=uuid4)


def fk(target, nullable=False, **kw):
    return sa.Column(
        sa.Uuid,
        sa.ForeignKey("coachplan." + target + ".id"),
        nullable=nullable,
        index=True,
        **kw,
    )


def timestamp(**kw):
    return sa.Column(
        sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now(), **kw
    )
