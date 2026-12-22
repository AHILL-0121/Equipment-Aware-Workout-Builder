"""Login names, optional contact/assignment and account lifecycle."""

import sqlalchemy as sa

from alembic import op

revision = "b8c3d592a1e4"
down_revision = "c78cc4eaeb32"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("username", sa.Text()), schema="coachplan")
    # Use existing public codes. Case variants need different login names.
    op.execute("""
        WITH names AS (
            SELECT id, code, count(*) OVER (PARTITION BY lower(code)) AS variants
            FROM coachplan.users
        )
        UPDATE coachplan.users u SET username =
            CASE WHEN n.variants = 1 THEN n.code ELSE 'user.' || u.id::text END
        FROM names n WHERE u.id = n.id
    """)
    op.alter_column("users", "username", nullable=False, schema="coachplan")
    op.create_index(
        "uq_users_username_lower",
        "users",
        [sa.text("lower(username)")],
        unique=True,
        schema="coachplan",
    )
    op.add_column(
        "users", sa.Column("deleted_at", sa.DateTime(timezone=True)), schema="coachplan"
    )
    op.add_column(
        "users",
        sa.Column(
            "development_only", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
        schema="coachplan",
    )
    op.alter_column(
        "users", "development_only", server_default=None, schema="coachplan"
    )
    op.create_check_constraint(
        "deleted_inactive",
        "users",
        "deleted_at IS NULL OR NOT is_active",
        schema="coachplan",
    )
    op.alter_column("users", "email", nullable=True, schema="coachplan")
    op.alter_column(
        "trainee_profiles", "assigned_trainer_id", nullable=True, schema="coachplan"
    )


def downgrade():
    # Refuse incompatible data rather than fabricate email addresses or assignments.
    op.alter_column(
        "trainee_profiles", "assigned_trainer_id", nullable=False, schema="coachplan"
    )
    op.alter_column("users", "email", nullable=False, schema="coachplan")
    op.drop_constraint("deleted_inactive", "users", schema="coachplan")
    op.drop_index("uq_users_username_lower", table_name="users", schema="coachplan")
    for column in ("development_only", "deleted_at", "username"):
        op.drop_column("users", column, schema="coachplan")
