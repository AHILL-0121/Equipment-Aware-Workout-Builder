"""Immutable sign-in IDs and the first-password gate. Keep profile codes intact."""

import sqlalchemy as sa
from alembic import op

revision = "f31ac48e2b07"
down_revision = "da6f521906ab"
branch_labels = None
depends_on = None

ROLES = ("admin", "trainer", "trainee")


def upgrade():
    # The table lock covers the snapshot, backfill and trigger installation.
    op.execute("LOCK TABLE coachplan.users IN ACCESS EXCLUSIVE MODE")
    db = op.get_bind()
    before = db.scalar(sa.text("SELECT count(*) FROM coachplan.users"))
    op.add_column("users", sa.Column("user_code", sa.Text()), schema="coachplan")
    op.add_column(
        "users",
        sa.Column("must_change_password", sa.Boolean(), nullable=False, server_default=sa.false()),
        schema="coachplan",
    )
    for role in ROLES:
        op.execute(f"CREATE SEQUENCE coachplan.{role}_login_seq START WITH 101")

    # Reserve ID-shaped usernames for new writes. Keep any existing username
    # unchanged and skip its number, even if the account has been archived.
    op.execute("""
        CREATE FUNCTION coachplan.assign_login_id() RETURNS trigger
        LANGUAGE plpgsql SET search_path = pg_catalog AS $$
        BEGIN
          IF NEW.username ~* '^(adm|trainer|trainee)[0-9]+$'
             AND (TG_OP = 'INSERT' OR lower(NEW.username) <> lower(OLD.username)) THEN
            RAISE EXCEPTION 'Username reserved for login IDs' USING ERRCODE = '23514';
          END IF;
          IF TG_OP = 'UPDATE' AND OLD.user_code IS NOT NULL THEN
            IF NEW.user_code IS DISTINCT FROM OLD.user_code OR NEW.role <> OLD.role THEN
              RAISE EXCEPTION 'Immutable login ID and role' USING ERRCODE = '23514';
            END IF;
            RETURN NEW;
          END IF;
          LOOP
            NEW.user_code := CASE NEW.role
              WHEN 'admin' THEN 'ADM' || nextval('coachplan.admin_login_seq')
              WHEN 'trainer' THEN 'TRAINER' || nextval('coachplan.trainer_login_seq')
              WHEN 'trainee' THEN 'TRAINEE' || nextval('coachplan.trainee_login_seq')
            END;
            EXIT WHEN NOT EXISTS (
              SELECT 1 FROM coachplan.users WHERE lower(username) = lower(NEW.user_code)
            );
          END LOOP;
          IF TG_OP = 'INSERT' AND NEW.role IN ('trainer', 'trainee') THEN
            NEW.must_change_password := true;
          END IF;
          RETURN NEW;
        END
        $$
    """)
    op.execute("""
        CREATE TRIGGER assign_login_id
        BEFORE INSERT OR UPDATE OF user_code, username, role ON coachplan.users
        FOR EACH ROW EXECUTE FUNCTION coachplan.assign_login_id()
    """)
    op.execute("""
        DO $$
        DECLARE account uuid;
        BEGIN
          FOR account IN SELECT id FROM coachplan.users ORDER BY created_at, id LOOP
            UPDATE coachplan.users SET user_code = NULL WHERE id = account;
          END LOOP;
        END
        $$
    """)
    op.alter_column("users", "user_code", nullable=False, schema="coachplan")
    op.create_unique_constraint("uq_users_user_code", "users", ["user_code"], schema="coachplan")
    after = db.scalar(sa.text("""
        SELECT count(DISTINCT u.user_code) FROM coachplan.users u
        WHERE NOT u.must_change_password AND NOT EXISTS (
          SELECT 1 FROM coachplan.users x WHERE lower(x.username) = lower(u.user_code)
        )
    """))
    if before != after:
        raise RuntimeError("Account count or login ID validation failed")


def downgrade():
    op.execute("LOCK TABLE coachplan.users IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(sa.text(
        "SELECT EXISTS (SELECT 1 FROM coachplan.users WHERE must_change_password)"
    )):
        raise RuntimeError("Resolve temporary passwords before removing the sign-in gate")
    op.execute("DROP TRIGGER assign_login_id ON coachplan.users")
    op.execute("DROP FUNCTION coachplan.assign_login_id()")
    op.drop_constraint("uq_users_user_code", "users", schema="coachplan", type_="unique")
    op.drop_column("users", "must_change_password", schema="coachplan")
    op.drop_column("users", "user_code", schema="coachplan")
    for role in ROLES:
        op.execute(f"DROP SEQUENCE coachplan.{role}_login_seq")
