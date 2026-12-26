from datetime import date
from uuid import UUID

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.core.dependencies import DB, Coach, Member
from app.models import Log, Trainee
from app.repositories.access import required, trainee
from app.schemas import FeedbackRequest, LogRequest
from app.services import progress as svc
from app.services.trainer_progress import Period, report
from app.services.workouts import view
from app.utils.dates import local_date

router = APIRouter(tags=["Sessions and progress"])


@router.get("/trainee/workout/active")
def active(actor: Member, db: DB):
    t = trainee(db, actor, actor.code)
    return view(db, t, svc.active(db, t))


@router.get("/trainee/workout/today")
def today(actor: Member, db: DB):
    v = svc.active(db, trainee(db, actor, actor.code))
    return (
        {
            "version_id": v.id,
            "date": local_date(),
            "day": svc.scheduled_day(v, local_date()),
        }
        if v
        else None
    )


@router.post("/trainee/workout/log")
def log(body: LogRequest, actor: Member, db: DB):
    return svc.record(db, trainee(db, actor, actor.code), body)


@router.post("/trainee/workout/feedback")
def feedback(body: FeedbackRequest, actor: Member, db: DB):
    t = trainee(db, actor, actor.code)
    entry = required(
        db.scalar(select(Log).where(Log.id == body.log_id, Log.trainee_id == t.id))
    )
    entry.feedback = body.feedback.model_dump()
    entry.trainer_reviewed = False
    return entry.feedback


@router.post("/trainer/feedback/{log_id}/review")
def reviewed(log_id: UUID, actor: Coach, db: DB):
    entry = required(db.get(Log, log_id))
    trainee(db, actor, db.get(Trainee, entry.trainee_id).trainee_id)
    entry.trainer_reviewed = True
    return {"reviewed": True}


@router.get("/trainee/progress")
def progress(actor: Member, db: DB):
    return svc.summarize(svc.calendar(db, [trainee(db, actor, actor.code)]).values())


@router.get("/trainee/workout/history")
def history(actor: Member, db: DB):
    return progress(actor, db)["sessionLogs"]


@router.get("/trainer/progress")
def trainer_progress(
    actor: Coach,
    db: DB,
    period: Period = "6w",
    start: date | None = None,
    end: date | None = None,
    trainee_id: str = Query("", max_length=64),
    q: str = Query("", max_length=100),
    page: int = Query(1, ge=1, le=1000000),
    size: int = Query(10, ge=1, le=50),
):
    return report(db, actor, period, start, end, trainee_id, q, page, size)


@router.get("/trainer/trainees/{code}/progress")
def member_progress(code: str, actor: Coach, db: DB):
    return svc.summarize(svc.calendar(db, [trainee(db, actor, code)]).values())
