from datetime import timedelta

from fastapi import APIRouter
from sqlalchemy import case, func, select, true
from sqlalchemy.dialects.postgresql import aggregate_order_by
from sqlalchemy.orm import Load, contains_eager, joinedload

from app.core.dependencies import DB, Admin, Coach, Member
from app.models import Audit, Equipment, Exercise, Plan, Trainee, Trainer, User, Version
from app.services.accounts import member_info, trainer_info
from app.services.catalogue import equipment_view, exercise_view
from app.services.progress import calendar, scheduled_day, summarize
from app.services.workouts import view
from app.utils.dates import local_date

router = APIRouter(tags=["Dashboards"])


def dashboard(db, actor, *, include_catalogue=True, compact=False):
    query = (
        select(Trainee, Plan)
        .join(User, User.id == Trainee.user_id)
        .outerjoin(Plan, Plan.trainee_id == Trainee.id)
        .options(
            contains_eager(Trainee.user).defer(User.password_hash),
            joinedload(Trainee.assigned_trainer)
            .joinedload(Trainer.user)
            .defer(User.password_hash)
            if actor.role in ("trainer", "trainee")
            else joinedload(Trainee.assigned_trainer)
            .load_only(Trainer.trainer_id)
            .lazyload(Trainer.user),
        )
        .where(User.is_active)
        .order_by(Trainee.trainee_id)
    )
    if actor.role == "trainer":
        query = query.where(
            Trainee.assigned_trainer_id
            == select(Trainer.id).where(Trainer.user_id == actor.id).scalar_subquery()
        )
    if actor.role == "trainee":
        query = query.where(Trainee.user_id == actor.id)
    # A trainee has at most one plan (unique trainee_id).
    rows = db.execute(query).all()
    members = [t for t, _ in rows]
    plans = {plan.id: plan for _, plan in rows if plan is not None}
    by_id = {t.id: t for t in members}
    coaches = (
        select(Trainer)
        .join(User)
        .options(contains_eager(Trainer.user).defer(User.password_hash))
        .where(User.is_active)
        .order_by(Trainer.trainer_id)
    )
    if actor.role == "trainer":
        coaches = coaches.where(Trainer.user_id == actor.id)
    if actor.role == "trainer" and members:
        trainers = [members[0].assigned_trainer]
    elif actor.role == "trainee":
        trainers = [
            t.assigned_trainer
            for t in members
            if t.assigned_trainer and t.assigned_trainer.user.is_active
        ]
    else:
        trainers = db.scalars(coaches).all()
    active, drafts, plan_ids = {}, {}, {}
    today = local_date()
    week = []
    today_day = None
    paused = None
    for p in plans.values():
        plan_ids[by_id[p.trainee_id].trainee_id] = p.id
    statuses = (
        ["ACTIVE", "PAUSED"]
        if actor.role == "trainee"
        else ["ACTIVE", "PAUSED", "DRAFT"]
    )
    for v in (
        db.scalars(
            select(Version)
            .options(joinedload(Version.approver).load_only(User.name))
            .where(Version.plan_id.in_(plans), Version.status.in_(statuses))
        )
        if plans
        else ()
    ):
        plan = plans[v.plan_id]
        t = by_id[plan.trainee_id]
        if v.status == "DRAFT":
            drafts[t.trainee_id] = view(db, t, v)
        elif v.id == plan.active_version_id:
            if actor.role == "trainee" and v.status == "PAUSED":
                paused = v.pause_reason
                continue
            active[t.trainee_id] = view(db, t, v)
            if actor.role == "trainee":
                today_day = scheduled_day(v, today)
                monday = today - timedelta(days=today.weekday())
                for offset in range(7):
                    date = monday + timedelta(days=offset)
                    scheduled = scheduled_day(v, date)
                    week.append(
                        {
                            "date": date,
                            "day": scheduled["day_number"] if scheduled else None,
                            "label": scheduled["day_label"] if scheduled else None,
                        }
                    )
    dates = calendar(db, members) if plans else {t.id: {} for t in members}
    summary = summarize(dates.values())
    if compact:
        summary["pending_feedback"] = sum(
            bool(log["feedback"] and not log["trainer_reviewed"])
            for log in summary.pop("sessionLogs")
        )
        summary.pop("weeklyAdherence")
    profiles = []
    for t in members:
        stats = summary if len(members) == 1 else summarize([dates[t.id]])
        profiles.append(
            dict(
                **member_info(db, t),
                adherence_rate=stats["adherence_pct"],
                streak_days=stats["streak_days"],
                last_session_date=stats["last_session_date"],
            )
        )
    roster = []
    assignments = {}
    for t in members:
        assignments.setdefault(t.assigned_trainer_id, []).append(t.trainee_id)
    for tr in trainers:
        assigned = assignments.get(tr.id, [])
        roster.append(
            dict(
                **trainer_info(tr),
                active_caseload=len(assigned),
                pending_reviews=sum(code in drafts for code in assigned),
            )
        )
    logs = []
    if actor.role != "trainee":
        audits = (
            select(Audit, User)
            .join(User)
            .options(Load(User).load_only(User.name, User.role))
            .order_by(Audit.created_at.desc())
            .limit(100)
        )
        if actor.role == "trainer":
            audits = audits.where(
                Audit.entity_id.in_(
                    [str(p) for p in plans] + [t.trainee_id for t in members]
                )
            )
        logs = [
            {
                "id": a.id,
                "actor": u.name,
                "actor_role": u.role,
                "timestamp": a.created_at,
                "action": a.action,
                "version": a.version,
                "summary": a.summary,
                "entity_id": a.entity_id,
            }
            for a, u in db.execute(audits)
        ]
    inventory = [
        equipment_view(e)
        for e in db.scalars(select(Equipment).order_by(Equipment.name))
    ]
    available = sum(row["is_available"] for row in inventory)
    catalogue = (
        []
        if actor.role == "trainee" or not include_catalogue
        else [
            exercise_view(e)
            for e in db.scalars(
                select(Exercise)
                .options(joinedload(Exercise.equipment).load_only(Equipment.name))
                .where(Exercise.is_verified)
                .order_by(Exercise.code)
            ).unique()
        ]
    )
    return dict(
        trainers=roster,
        trainees=profiles,
        activePlans=active,
        draftPlans=drafts,
        planIds=plan_ids if actor.role == "trainer" else {},
        auditLogs=logs,
        exercises=catalogue,
        equipmentInventory=inventory,
        today=today,
        week=week,
        todayDay=today_day,
        pauseReason=paused,
        pending_approvals=len(drafts),
        active_trainees=len(members),
        available_equipment=available,
        unavailable_equipment=len(inventory) - available,
        **summary,
    )


@router.get("/admin/dashboard")
def admin(db: DB, actor: Admin, summary: bool = False):
    if summary:
        return overview(db)

    data = dashboard(db, actor)
    data["inactiveAccounts"] = []
    for profile in (Trainer, Trainee):
        query = (
            select(profile)
            .join(User)
            .where(~User.is_active, User.deleted_at.is_(None))
            .options(contains_eager(profile.user).defer(User.password_hash))
        )
        if profile is Trainee:
            query = query.options(
                joinedload(Trainee.assigned_trainer)
                .load_only(Trainer.trainer_id)
                .lazyload(Trainer.user)
            )
        data["inactiveAccounts"].extend(
            trainer_info(t) if profile is Trainer else member_info(db, t)
            for t in db.scalars(query)
        )
    data["reservedIds"] = list(db.scalars(select(User.code)))
    return data


@router.get("/trainer/dashboard")
def coach(db: DB, actor: Coach, include_catalogue: bool = True, compact: bool = False):
    return dashboard(db, actor, include_catalogue=include_catalogue, compact=compact)


@router.get("/trainee/dashboard")
def member(db: DB, actor: Member):
    return dashboard(db, actor)


def overview(db):
    # No profile details, exercise catalogue or historical plan snapshots on sign-in.
    counts = (
        select(
            func.count().filter(User.role == "trainer").label("trainers"),
            func.count().filter(User.role == "trainee").label("trainees"),
            func.count().filter(User.is_active).label("active"),
            func.count().filter(~User.is_active).label("inactive"),
        )
        .where(User.deleted_at.is_(None), User.role != "admin")
        .subquery()
    )
    recent = (
        select(
            Audit.id,
            Audit.action,
            Audit.entity_id,
            Audit.summary,
            Audit.created_at.label("timestamp"),
            Audit.version,
            User.name.label("actor"),
            User.role.label("actor_role"),
        )
        .join(User)
        .where(User.role == "admin")
        .order_by(Audit.created_at.desc(), Audit.id.desc())
        .limit(8)
        .subquery()
    )
    events = select(
        func.json_agg(
            aggregate_order_by(
                func.row_to_json(recent.table_valued()),
                recent.c.timestamp.desc(),
                recent.c.id.desc(),
            )
        )
    ).scalar_subquery()
    # One result even with no equipment. Send the audit array only once,
    # without multiplying the inventory by the number of events.
    first = func.row_number().over(order_by=Equipment.name) == 1
    rows = db.execute(
        select(counts, case((first, events)).label("events"), Equipment)
        .select_from(counts)
        .outerjoin(Equipment, true())
        .order_by(Equipment.name)
    ).all()
    totals = {col.key: rows[0]._mapping[col.key] for col in counts.c}
    inventory = [equipment_view(r.Equipment) for r in rows if r.Equipment]
    conflicts = []
    unavailable = {item["type"] for item in inventory if not item["is_available"]}
    if unavailable:
        for name, code, days in db.execute(
            select(User.name, Trainee.trainee_id, Version.days)
            .select_from(Trainee)
            .join(User)
            .join(Plan, Plan.trainee_id == Trainee.id)
            .join(Version, Version.id == Plan.active_version_id)
            .where(User.is_active, Version.status.in_(["ACTIVE", "PAUSED"]))
        ):
            hits = {
                ex["name"]
                for day in days
                for ex in day["exercises"]
                if unavailable.intersection(ex["equipment_types"])
            }
            if hits:
                conflicts.append({"name": name, "id": code, "exercises": sorted(hits)})
    return {
        "accountCounts": totals,
        "equipmentInventory": inventory,
        "auditLogs": rows[0].events or [],
        "conflicts": conflicts,
        "today": local_date(),
    }
