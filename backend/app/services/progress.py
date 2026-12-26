from datetime import date as calendar_date
from datetime import timedelta
from types import SimpleNamespace

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import load_only

from app.models import Log, Plan, Version
from app.services.workouts import version_name
from app.utils.dates import local_date


def scheduled_day(v, date):
    offset = (date - local_date(v.approved_at)).days
    if offset < 0:
        return None
    return next(
        (d for i, d in enumerate(v.days) if i * 7 // len(v.days) == offset % 7), None
    )


def active(db, t):
    return db.scalar(
        select(Version)
        .join(Plan, Plan.active_version_id == Version.id)
        .where(Plan.trainee_id == t.id, Version.status == "ACTIVE")
    )


def event(t, v, day, date, log=None):
    status = log.completion_status if log else "Missed"
    count = len(day["exercises"])
    return {
        "id": str(log.id) if log else f"{v.id}-{date}",
        "trainee_id": t.trainee_id,
        "plan_version": version_name(v),
        "version_id": v.id,
        "day_number": day["day_number"],
        "day_label": day["day_label"],
        "date": date,
        "status": status,
        "completed_exercises": count if status == "Completed" else 0,
        "total_exercises": count,
        "feedback": log.feedback if log else None,
        "trainer_reviewed": log.trainer_reviewed if log else False,
    }


def record(db, t, body):
    today = local_date()
    old = db.scalar(
        select(Log).where(Log.trainee_id == t.id, Log.scheduled_date == today)
    )
    if old:
        if (old.plan_version_id, old.day_number, old.completion_status) != (
            body.version_id,
            body.day_number,
            body.status,
        ):
            raise HTTPException(
                409, "A different session is already recorded for today"
            )
        v = db.get(Version, old.plan_version_id)
        return event(t, v, v.days[old.day_number - 1], today, old)
    v = active(db, t)
    day = scheduled_day(v, today) if v else None
    if not day or v.id != body.version_id or day["day_number"] != body.day_number:
        raise HTTPException(409, "Only today's scheduled active workout can be logged")
    log = Log(
        trainee_id=t.id,
        plan_version_id=v.id,
        session_key=f"{t.id}:{today}",
        scheduled_date=today,
        day_number=body.day_number,
        completion_status=body.status,
        feedback=body.feedback.model_dump() if body.feedback else None,
    )
    db.add(log)
    db.flush()
    return event(t, v, day, today, log)


def calendar(db, members):
    # Approval intervals are half-open. Preserve logged dates even on replacement or pause days.
    today = local_date()
    sessions = {t.id: {} for t in members}
    profiles = {t.id: t for t in members}
    if not profiles:
        return sessions
    # One round trip for approved version snapshots and their recorded outcomes.
    # Group by version so the large days JSON only crosses the wire once.
    outcomes = func.json_agg(
        func.json_build_object(
            "id",
            Log.id,
            "day_number",
            Log.day_number,
            "day",
            Log.scheduled_date,
            "completion_status",
            Log.completion_status,
            "feedback",
            Log.feedback,
            "trainer_reviewed",
            Log.trainer_reviewed,
        )
    ).filter(Log.id.is_not(None))
    recorded = []
    for tid, v, logs in db.execute(
        select(Plan.trainee_id, Version, outcomes)
        .select_from(Plan)
        .options(
            load_only(
                Version.id,
                Version.days,
                Version.approved_at,
                Version.ended_at,
                Version.version_number,
            )
        )
        .join(Version, Version.plan_id == Plan.id)
        .outerjoin(
            Log,
            (Log.plan_version_id == Version.id)
            & (Log.trainee_id == Plan.trainee_id)
            & (Log.scheduled_date <= today),
        )
        .where(Plan.trainee_id.in_(profiles), Version.approved_at.is_not(None))
        .group_by(Plan.trainee_id, Version.id)
    ):
        recorded.extend((tid, v, item) for item in logs or ())
        start = local_date(v.approved_at)
        stop = today + timedelta(days=1)
        if v.ended_at:
            stop = min(stop, local_date(v.ended_at))
        for offset in range(0, (stop - start).days, 7):
            for i, day in enumerate(v.days):
                date = start + timedelta(days=offset + i * 7 // len(v.days))
                if date < stop:
                    sessions[tid][date] = (
                        event(profiles[tid], v, day, date) if date < today else None
                    )
    for tid, v, item in recorded:
        date = calendar_date.fromisoformat(item["day"])
        sessions[tid][date] = event(
            profiles[tid],
            v,
            v.days[item["day_number"] - 1],
            date,
            SimpleNamespace(**item),
        )
    return sessions


def counts(entries):
    done = sum(bool(e and e["status"] == "Completed") for e in entries)
    missed = sum(bool(e and e["status"] == "Missed") for e in entries)
    return totals(len(entries), done, missed)


def totals(total, done, missed):
    eligible = done + missed
    return {
        "scheduled": total,
        "completed": done,
        "missed": missed,
        "upcoming": total - eligible,
        "adherence_pct": round(100 * done / eligible, 1) if eligible else None,
    }


def summarize(calendars):
    today = local_date()
    monday = today - timedelta(days=today.weekday())
    buckets = [[] for _ in range(6)]
    month_start = today.replace(day=1)
    month = []
    entries = []
    for dates in calendars:
        for date, entry in dates.items():
            entries.append(entry)
            index = 5 + (date - monday).days // 7
            if 0 <= index < 6:
                buckets[index].append(entry)
            if date >= month_start:
                month.append(entry)
    history = sorted((e for e in entries if e), key=lambda e: e["date"], reverse=True)
    weekly = [
        dict(
            week=(monday - timedelta(weeks=5 - i)).strftime("%d %b"),
            **counts(bucket),
        )
        for i, bucket in enumerate(buckets)
    ]
    streak = 0
    for row in history:
        if row["status"] != "Completed":
            break
        streak += 1
    return dict(
        **counts(entries),
        weekly_adherence=weekly[-1]["adherence_pct"],
        monthly_adherence=counts(month)["adherence_pct"],
        weeklyAdherence=weekly,
        sessionLogs=history,
        streak_days=streak,
        last_session_date=history[0]["date"] if history else None,
    )
