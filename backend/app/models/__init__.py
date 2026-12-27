import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.db.base import Base, fk, now, pk, timestamp


def string(**kw):
    return sa.Column(sa.Text, nullable=False, **kw)


def number(**kw):
    return sa.Column(sa.Integer, nullable=False, **kw)


def flag(default=False):
    return sa.Column(sa.Boolean, nullable=False, default=default)


def instant():
    return sa.Column(sa.DateTime(timezone=True))


def data(**kw):
    return sa.Column(JSONB, nullable=False, **kw)


class User(Base):
    __tablename__ = "users"
    id = pk()
    code = string(unique=True)
    # The database assigns the immutable login ID independently of profile codes.
    user_code = string(server_default=sa.FetchedValue())
    must_change_password = sa.Column(sa.Boolean, nullable=False, server_default=sa.false())
    name = string()
    username = string()
    email = sa.Column(sa.Text, unique=True)
    deleted_at = instant()
    development_only = flag()
    password_hash = string()
    role = string(index=True)
    gender = sa.Column(sa.Text)
    is_active = flag(True)
    created_at = timestamp()
    updated_at = timestamp(onupdate=now)
    __table_args__ = (
        sa.CheckConstraint("role in ('admin','trainer','trainee')"),
        sa.CheckConstraint("email=lower(email)"),
        sa.CheckConstraint(
            "deleted_at IS NULL OR NOT is_active", name="deleted_inactive"
        ),
        sa.UniqueConstraint("user_code", name="uq_users_user_code"),
        sa.Index("uq_users_username_lower", sa.func.lower(username), unique=True),
        sa.Index(
            "ix_roster_name_code",
            sa.func.lower(name),
            code,
            postgresql_where=sa.text("deleted_at IS NULL AND role <> 'admin'"),
        ),
    )


class Trainer(Base):
    __tablename__ = "trainer_profiles"
    id = pk()
    user_id = fk("users", unique=True)
    user = relationship(User, lazy="selectin")
    trainer_id = string(unique=True)
    specialization = string()
    qualification = string()
    facility = string()


class Trainee(Base):
    __tablename__ = "trainee_profiles"
    id = pk()
    user_id = fk("users", unique=True)
    user = relationship(User, lazy="selectin")
    trainee_id = string(unique=True)
    assigned_trainer_id = fk("trainer_profiles", nullable=True)
    assigned_trainer = relationship(Trainer, viewonly=True)
    experience_level = string()
    goals = string()
    restrictions = data()
    restriction_data_confirmed = flag()
    available_equipment = data()
    days_per_week = number()
    updated_at = timestamp(onupdate=now)
    __table_args__ = (
        sa.CheckConstraint("days_per_week between 1 and 7"),
        sa.CheckConstraint(
            "experience_level in ('beginner','intermediate','advanced')"
        ),
        sa.CheckConstraint("goals in ('strength','hypertrophy','endurance')"),
    )


class Equipment(Base):
    __tablename__ = "equipment"
    id = pk()
    name = string(unique=True)
    category = string()
    is_available = flag(True)
    units_total = number(default=1)
    units_operational = number(default=1)
    zone = string(default="")
    maintenance_note = string(default="")
    updated_at = timestamp(onupdate=now)
    updated_by = fk("users")
    __table_args__ = (
        sa.CheckConstraint(
            "units_total > 0 and units_operational between 0 and units_total and is_available = (units_operational > 0)"
        ),
    )


class ExerciseEquipment(Base):
    __tablename__ = "exercise_equipment"
    exercise_id = fk("exercises", primary_key=True)
    equipment_id = fk("equipment", primary_key=True)


class Exercise(Base):
    __tablename__ = "exercises"
    id = pk()
    code = string(unique=True)
    name = string(unique=True)
    muscle_group = string()
    experience_level = string()
    contraindications = data()
    is_verified = flag()
    source_note = string()
    details = data()
    equipment = relationship(
        Equipment,
        secondary=ExerciseEquipment.__table__,
        lazy="selectin",
        order_by=Equipment.name,
    )


class Plan(Base):
    __tablename__ = "workout_plans"
    id = pk()
    trainee_id = fk("trainee_profiles", unique=True)
    trainer_id = fk("trainer_profiles")
    active_version_id = sa.Column(sa.Uuid)
    created_at = timestamp()
    __table_args__ = (
        sa.ForeignKeyConstraint(
            ["id", "active_version_id"],
            [
                "coachplan.workout_plan_versions.plan_id",
                "coachplan.workout_plan_versions.id",
            ],
            use_alter=True,
            name="active_version_for_plan",
        ),
    )


class Version(Base):
    __tablename__ = "workout_plan_versions"
    id = pk()
    plan_id = fk("workout_plans")
    version_number = number()
    status = string()
    rationale = string()
    source = string()
    safety_flags = data()
    exclusions = data(default=list)
    days = data()
    created_at = timestamp()
    approved_at = instant()
    approved_by = fk("users", nullable=True)
    approver = relationship(User, viewonly=True)
    ended_at = instant()
    pause_reason = sa.Column(sa.Text)
    revision_reason = sa.Column(sa.Text)
    __table_args__ = (
        sa.UniqueConstraint("plan_id", "version_number"),
        sa.UniqueConstraint("plan_id", "id"),
        sa.CheckConstraint(
            "status in ('DRAFT','ACTIVE','PAUSED','RETIRED','REJECTED','REVISION_REQUESTED','SUPERSEDED')"
        ),
        sa.Index(
            "unique_current_version",
            "plan_id",
            unique=True,
            postgresql_where=sa.text("status in ('ACTIVE','PAUSED')"),
        ),
        sa.Index(
            "unique_open_draft",
            "plan_id",
            unique=True,
            postgresql_where=sa.text("status='DRAFT'"),
        ),
    )


class Item(Base):
    __tablename__ = "workout_plan_items"
    id = pk()
    plan_version_id = fk("workout_plan_versions")
    day_number = number()
    position = number()
    exercise_id = fk("exercises")
    snapshot = data()
    sets = number()
    reps = string()
    intensity_rpe = sa.Column(sa.Float, nullable=False)
    rest_seconds = number()
    __table_args__ = (
        sa.CheckConstraint(
            "sets > 0 and day_number between 1 and 7 and intensity_rpe between 1 and 10 and rest_seconds >= 0"
        ),
        sa.UniqueConstraint("plan_version_id", "day_number", "position"),
    )


class Review(Base):
    __tablename__ = "plan_reviews"
    id = pk()
    version_id = fk("workout_plan_versions")
    reviewer_id = fk("users")
    decision = string()
    reason = sa.Column(sa.Text)
    reviewed_at = timestamp()


class Log(Base):
    __tablename__ = "workout_logs"
    id = pk()
    trainee_id = fk("trainee_profiles")
    plan_version_id = fk("workout_plan_versions")
    session_key = string(unique=True)
    scheduled_date = sa.Column(sa.Date, nullable=False, index=True)
    day_number = number()
    completion_status = string()
    feedback = sa.Column(JSONB)
    trainer_reviewed = flag()
    logged_at = timestamp()
    __table_args__ = (
        sa.UniqueConstraint("trainee_id", "scheduled_date"),
        sa.CheckConstraint("completion_status in ('Completed','Missed')"),
    )


class Audit(Base):
    __tablename__ = "audit_logs"
    id = pk()
    user_id = fk("users")
    action = string()
    entity_type = string()
    entity_id = string(index=True)
    version = string(default="")
    summary = string()
    created_at = timestamp(index=True)


class Refresh(Base):
    __tablename__ = "refresh_sessions"
    id = pk()
    user_id = fk("users")
    token_hash = string(unique=True)
    expires_at = sa.Column(sa.DateTime(timezone=True), nullable=False, index=True)
    revoked_at = instant()
