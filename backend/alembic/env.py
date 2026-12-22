from alembic import context
from app.models import Base
from app.db.session import engine

# Never include Supabase-managed schemas in generated revisions.
with engine.begin() as conn:
    # Serialize migrations when multiple containers start together.
    conn.exec_driver_sql("SELECT pg_advisory_xact_lock(160060)")
    conn.exec_driver_sql("CREATE SCHEMA IF NOT EXISTS coachplan")
    context.configure(
        connection=conn,
        target_metadata=Base.metadata,
        include_schemas=True,
        version_table_schema="coachplan",
        include_name=lambda name, kind, parents: (
            kind != "schema" or name == "coachplan"
        ),
    )
    with context.begin_transaction():
        context.run_migrations()
