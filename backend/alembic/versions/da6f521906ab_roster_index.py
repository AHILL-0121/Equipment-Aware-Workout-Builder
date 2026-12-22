"""Support ordered paging of the non-archived gym roster."""

import sqlalchemy as sa
from alembic import op

revision = "da6f521906ab"
down_revision = "b8c3d592a1e4"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index(
        "ix_roster_name_code",
        "users",
        [sa.text("lower(name)"), "code"],
        schema="coachplan",
        postgresql_where=sa.text("deleted_at IS NULL AND role <> 'admin'"),
    )


def downgrade():
    op.drop_index("ix_roster_name_code", table_name="users", schema="coachplan")
