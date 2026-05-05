# threat-model-api/app/models/control.py
from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import String, Text, JSON, ForeignKey, DateTime
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

from app.database import Base

if TYPE_CHECKING:
    from app.models.assessment import Assessment


class Control(Base):
    """Security control definition."""

    __tablename__ = "controls"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)

    # Canonical fields
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Classification fields
    requirement_level: Mapped[str | None] = mapped_column(String(50), nullable=True)
    control_type: Mapped[str] = mapped_column(String(50))
    control_prerequisites: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)

    # Technical implementations
    implementations: Mapped[list[dict] | None] = mapped_column(JSON, nullable=True)


class ControlImplementation(Base):
    """Control implementation status for a specific scope."""

    __tablename__ = "control_implementations"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    assessment_id: Mapped[UUID] = mapped_column(ForeignKey("assessments.id"))
    control_id: Mapped[str] = mapped_column(ForeignKey("controls.id"))
    target_kind: Mapped[str] = mapped_column(String(20))  # "node" | "edge" | "system"
    target_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="not_implemented")
    assessor_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    assessment: Mapped["Assessment"] = relationship(back_populates="control_implementations")
    control: Mapped["Control"] = relationship()
