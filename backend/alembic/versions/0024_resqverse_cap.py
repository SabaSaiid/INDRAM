"""Preserve additional source CAP fields along the existing ingest path."""

from alembic import op
from sqlalchemy import Column
from sqlalchemy.dialects.postgresql import JSONB

revision = '0024_resqverse_cap'
down_revision = '0023_report_withdrawal'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('agency_alerts', Column('resqverse_cap', JSONB, nullable=True))


def downgrade():
    op.drop_column('agency_alerts', 'resqverse_cap')
