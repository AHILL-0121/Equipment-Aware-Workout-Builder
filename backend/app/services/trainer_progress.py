"""One scoped, read-only snapshot for comparison, weekly charts and paged history."""

from datetime import date, timedelta
from typing import Literal

from fastapi import HTTPException
from sqlalchemy import text

from app.core.config import settings
from app.services.progress import totals
from app.utils.dates import local_date

Period = Literal["7d", "30d", "6w", "all", "custom"]

# Match scheduled_day's floor(i * 7 / days) and half-open approval intervals.
# Keep only keys in the calendar. Read exercise snapshots for the requested page.
REPORT = text("""
WITH roster AS (
    SELECT t.id, t.trainee_id, u.name, u.is_active, t.goals, p.id AS plan_id,
           v.version_number, v.status
    FROM coachplan.trainer_profiles coach
    JOIN coachplan.trainee_profiles t ON t.assigned_trainer_id = coach.id
    JOIN coachplan.users u ON u.id = t.user_id AND u.deleted_at IS NULL
    LEFT JOIN coachplan.workout_plans p ON p.trainee_id = t.id AND u.is_active
    LEFT JOIN coachplan.workout_plan_versions v ON v.id = p.active_version_id
    WHERE coach.user_id = :actor
), members AS (
    SELECT * FROM roster
    WHERE (:code = '' OR trainee_id = :code)
      AND strpos(lower(name), lower(:q)) > 0
), versions AS (
    SELECT m.id AS member, v.id, jsonb_array_length(v.days) AS n,
           CAST(v.approved_at AT TIME ZONE :zone AS date) AS first_day,
           CAST(v.ended_at AT TIME ZONE :zone AS date) AS stop_day
    FROM members m JOIN coachplan.workout_plan_versions v ON v.plan_id = m.plan_id
    WHERE v.approved_at IS NOT NULL
), scheduled AS (
    SELECT v.member, v.id AS version_id, i+1 AS day_number, d.workout_date
    FROM versions v
    CROSS JOIN LATERAL generate_series(0, v.n - 1) i
    CROSS JOIN LATERAL generate_series(
        greatest(0, (CAST(:start AS date) - v.first_day) / 7),
        (least(:finish, v.stop_day - 1) - v.first_day) / 7
    ) w
    CROSS JOIN LATERAL (SELECT v.first_day + w*7 + i*7/v.n AS workout_date) d
    WHERE d.workout_date BETWEEN coalesce(CAST(:start AS date), v.first_day) AND :finish
      AND (v.stop_day IS NULL OR d.workout_date < v.stop_day)
), logged AS (
    SELECT l.trainee_id AS member, l.scheduled_date AS workout_date,
           l.id AS log_id, l.plan_version_id AS version_id, l.day_number,
           l.completion_status AS status, l.feedback, l.trainer_reviewed
    FROM versions v JOIN coachplan.workout_logs l
      ON l.plan_version_id = v.id AND l.trainee_id = v.member
    WHERE l.scheduled_date <= least(:today, :finish)
      AND l.scheduled_date >= coalesce(CAST(:start AS date), l.scheduled_date)
), sessions AS (
    -- A logged workout wins even if its plan changed or paused that day.
    SELECT member, workout_date, coalesce(l.version_id, s.version_id) AS version_id,
           coalesce(l.day_number, s.day_number) AS day_number, l.log_id,
           coalesce(l.status, CASE WHEN workout_date < :today THEN 'Missed'
                                  ELSE 'Upcoming' END) AS status,
           l.feedback, coalesce(l.trainer_reviewed, false) AS trainer_reviewed
    FROM scheduled s FULL JOIN logged l USING (member, workout_date)
), stats AS (
    SELECT member, count(*) AS scheduled,
           count(*) FILTER (WHERE status='Completed') AS completed,
           count(*) FILTER (WHERE status='Missed') AS missed,
           count(*) FILTER (WHERE jsonb_typeof(feedback) = 'object' AND NOT trainer_reviewed) AS pending,
           count(*) FILTER (WHERE feedback->>'joint_discomfort' <> 'none') AS discomfort,
           max(workout_date) FILTER (WHERE status='Completed') AS last_completed,
           max(workout_date) FILTER (WHERE log_id IS NOT NULL) AS last_activity
    FROM sessions GROUP BY member
), people AS (
    SELECT m.trainee_id, m.name, m.is_active, CASE WHEN m.is_active THEN m.goals END AS goal,
           m.version_number, m.status, s.scheduled, s.completed, s.missed, s.pending,
           s.discomfort, s.last_completed, s.last_activity
    FROM members m LEFT JOIN stats s ON s.member = m.id
    ORDER BY lower(m.name), m.trainee_id
), weekly AS (
    SELECT workout_date - ((workout_date - coalesce(CAST(:start AS date),
           date '2000-01-03')) % 7) AS week, count(*) AS scheduled,
           count(*) FILTER (WHERE status='Completed') AS completed,
           count(*) FILTER (WHERE status='Missed') AS missed
    FROM sessions GROUP BY 1
), page AS (
    SELECT s.*, m.name, m.trainee_id FROM sessions s JOIN members m ON s.member=m.id
    WHERE s.status <> 'Upcoming'
    ORDER BY workout_date DESC, m.trainee_id LIMIT :size OFFSET :skip
), history AS (
    SELECT p.name, p.trainee_id, p.workout_date AS date, p.status, p.feedback,
           p.trainer_reviewed, p.day_number, 'v' || v.version_number AS plan_version,
           coalesce(CAST(p.log_id AS text), v.id || '-' || p.workout_date) AS id,
           v.days->(p.day_number-1)->>'day_label' AS day_label,
           ARRAY(SELECT ex->>'name' FROM jsonb_array_elements(
               v.days->(p.day_number-1)->'exercises') ex) AS exercises
    FROM page p JOIN coachplan.workout_plan_versions v ON v.id=p.version_id
)
SELECT (SELECT json_agg(json_build_object('trainee_id', trainee_id, 'name', name,
         'is_active', is_active) ORDER BY lower(name), trainee_id) FROM roster) AS choices,
       (SELECT json_agg(people) FROM people) AS people,
       (SELECT json_agg(weekly ORDER BY week) FROM weekly) AS weeks,
       (SELECT json_agg(history ORDER BY date DESC, trainee_id) FROM history) AS history
""")


def report(
    db,
    actor,
    period: Period = "6w",
    start=None,
    end=None,
    trainee_id="",
    q="",
    page=1,
    size=10,
):
    today = local_date()
    if period == "custom":
        if not start or not end or start > end or (end - start).days > 3660:
            raise HTTPException(422, "Choose an ordered date range of up to ten years")
    elif start or end:
        raise HTTPException(422, "Dates require a custom period")
    else:
        end = today
        length = {"7d": 7, "30d": 30, "6w": 42}.get(period)
        start = today - timedelta(days=length - 1) if length else None

    row = db.execute(
        REPORT,
        {
            "actor": actor.id,
            "zone": settings.gym_timezone,
            "today": today,
            "start": start,
            "finish": end,
            "code": trainee_id,
            "q": q.strip(),
            "skip": (page - 1) * size,
            "size": size,
        },
    ).one()
    choices = row.choices or []
    if trainee_id and not any(
        t["trainee_id"] == trainee_id and t["is_active"] for t in choices
    ):
        raise HTTPException(404, "Trainee not found")

    people = row.people or []
    for t in people:
        t.update(totals(t["scheduled"] or 0, t["completed"] or 0, t["missed"] or 0))
        t["pending"] = t["pending"] or 0
        t["discomfort"] = t["discomfort"] or 0
        t["attention"] = bool(t["missed"] or t["pending"])

    def total(key):
        return sum(t[key] for t in people)

    summary = dict(
        **totals(total("scheduled"), total("completed"), total("missed")),
        assigned=len(people),
        active=total("is_active"),
        pending=total("pending"),
        attention=total("attention"),
        discomfort=total("discomfort"),
    )
    # Keep gaps as N/A, never interpolate an empty week.
    buckets = {date.fromisoformat(w["week"]): w for w in row.weeks or []}
    first = start or min(buckets, default=end)
    weeks = []
    for offset in range(0, (end - first).days + 1, 7):
        day = first + timedelta(days=offset)
        w = buckets.get(day)
        stats = (
            totals(w["scheduled"], w["completed"], w["missed"])
            if w
            else totals(0, 0, 0)
        )
        weeks.append(
            dict(
                week=day.strftime("%d %b %y" if first.year != end.year else "%d %b"),
                **stats,
            )
        )
    return {
        "choices": choices,
        "trainees": people,
        "summary": summary,
        "weekly": weeks,
        "history": row.history or [],
        "page": page,
        "size": size,
        "total": summary["completed"] + summary["missed"],
        "start": first,
        "end": end,
    }
