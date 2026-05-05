# threat-model-api/app/models/threat.py
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import String, Text, JSON, ForeignKey

from app.database import Base


class Threat(Base):
    """Threat scenario definition."""

    __tablename__ = "threats"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)

    # Canonical fields
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text)
    examples: Mapped[list[dict] | None] = mapped_column(JSON, nullable=True)
    consequences: Mapped[str | None] = mapped_column(Text, nullable=True)

    cases: Mapped[list["ThreatCase"]] = relationship(
        back_populates="threat",
        cascade="all, delete-orphan",
        order_by="ThreatCase.id"
    )


class ThreatCase(Base):
    """Specific case/variant of a threat."""

    __tablename__ = "threat_cases"

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    threat_id: Mapped[str] = mapped_column(ForeignKey("threats.id"))

    # Canonical fields
    title: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)

    # Target specification
    target_kind: Mapped[str] = mapped_column(String(20))  # "node" | "edge"
    target_node_types: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    target_from_node_types: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    target_to_node_types: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)

    # Applicability conditions
    applicability: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Relationships
    threat: Mapped["Threat"] = relationship(back_populates="cases")
    control_links: Mapped[list["ThreatCaseControl"]] = relationship(
        back_populates="case",
        cascade="all, delete-orphan",
        order_by="ThreatCaseControl.control_id"
    )


class ThreatCaseControl(Base):
    """Junction table linking threat cases to controls with rationale."""

    __tablename__ = "threat_case_controls"

    id: Mapped[str] = mapped_column(String(200), primary_key=True)  # "{case_id}::{control_id}"
    case_id: Mapped[str] = mapped_column(ForeignKey("threat_cases.id", ondelete="CASCADE"))
    control_id: Mapped[str] = mapped_column(ForeignKey("controls.id", ondelete="CASCADE"))
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    applies_to: Mapped[str | None] = mapped_column(String(50), nullable=True)

    # Relationships
    case: Mapped["ThreatCase"] = relationship(back_populates="control_links")
    control: Mapped["Control"] = relationship()
