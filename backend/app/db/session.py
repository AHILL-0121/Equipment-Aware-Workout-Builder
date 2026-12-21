from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings

engine = create_engine(
    settings.url,
    pool_pre_ping=True,
    pool_size=5,
    pool_use_lifo=True,
    pool_timeout=8,
    max_overflow=3,
    hide_parameters=True,
    connect_args={"prepare_threshold": None, "connect_timeout": 8},
)
Session = sessionmaker(engine, expire_on_commit=False)


def database():
    with Session.begin() as session:
        yield session
