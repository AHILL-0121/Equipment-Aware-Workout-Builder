from zoneinfo import ZoneInfo

from app.core.config import settings
from app.db.base import now


def local_date(value=None):
    return (value or now()).astimezone(ZoneInfo(settings.gym_timezone)).date()
