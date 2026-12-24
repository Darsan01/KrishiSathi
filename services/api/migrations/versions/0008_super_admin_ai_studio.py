"""Super admin role (value only) + AI Studio tables. Additive."""
from alembic import op
import sqlalchemy as sa
revision = "0008_super_admin_ai_studio"
down_revision = "0007_enhancements"
branch_labels = None
depends_on = None
def upgrade():
    op.create_table("training_datasets",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("description", sa.Text), sa.Column("task", sa.String(80), nullable=False),
        sa.Column("crop", sa.String(80)), sa.Column("version", sa.String(40), nullable=False),
        sa.Column("source", sa.String(500), nullable=False),
        sa.Column("licence", sa.String(200), nullable=False),
        sa.Column("commercial_use", sa.Boolean, nullable=False),
        sa.Column("storage_path", sa.String(1000)),
        sa.Column("status", sa.String(40), nullable=False),
        sa.Column("sample_count", sa.Integer, nullable=False),
        sa.Column("class_count", sa.Integer, nullable=False),
        sa.Column("labels", sa.JSON, nullable=False),
        sa.Column("validation", sa.JSON, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False))
    op.create_table("training_jobs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("dataset_id", sa.String(36), sa.ForeignKey("training_datasets.id"), nullable=False),
        sa.Column("created_by", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("architecture", sa.String(60), nullable=False),
        sa.Column("task", sa.String(80), nullable=False),
        sa.Column("status", sa.String(40), nullable=False),
        sa.Column("progress", sa.Float, nullable=False),
        sa.Column("config", sa.JSON, nullable=False), sa.Column("metrics", sa.JSON, nullable=False),
        sa.Column("logs", sa.Text, nullable=False), sa.Column("failure_reason", sa.Text),
        sa.Column("cancel_requested", sa.Boolean, nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False))
    op.create_table("registered_models",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("task", sa.String(80), nullable=False), sa.Column("crop", sa.String(80)),
        sa.Column("architecture", sa.String(60), nullable=False),
        sa.Column("version", sa.String(40), nullable=False),
        sa.Column("dataset_id", sa.String(36), sa.ForeignKey("training_datasets.id")),
        sa.Column("job_id", sa.String(36), sa.ForeignKey("training_jobs.id")),
        sa.Column("status", sa.String(40), nullable=False),
        sa.Column("artifact_path", sa.String(1000)),
        sa.Column("metrics", sa.JSON, nullable=False), sa.Column("model_card", sa.JSON, nullable=False),
        sa.Column("licence", sa.String(200)),
        sa.Column("created_by", sa.String(36), sa.ForeignKey("users.id")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False))
def downgrade():
    op.drop_table("registered_models"); op.drop_table("training_jobs"); op.drop_table("training_datasets")
