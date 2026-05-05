# threat-model-api/app/models/assessment.py
"""Assessment model for tracking product evaluation state."""
from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import String, DateTime, Integer, Text, ForeignKey
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.product import NodePredicateValue, EdgePredicateValue
    from app.models.control import ControlImplementation


class Assessment(Base):
    """Assessment instance for a product at a specific library version."""

    __tablename__ = "assessments"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    product_id: Mapped[UUID] = mapped_column(ForeignKey("products.id"))
    library_version: Mapped[str] = mapped_column(String(50))
    status: Mapped[str] = mapped_column(String(20), default="draft")
    revision_number: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    updated_by: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Relationships (will be added as we create related models)
    product: Mapped["Product"] = relationship(back_populates="assessments")
    control_implementations: Mapped[list["ControlImplementation"]] = relationship(
        back_populates="assessment", cascade="all, delete-orphan"
    )
