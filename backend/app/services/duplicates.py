from dataclasses import dataclass
import uuid

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.normalisation import normalize_domain, normalize_organisation_name
from app.models.intelligence import Organisation
from app.models.lead import WorkspaceLead


@dataclass(frozen=True)
class DuplicateCandidate:
    organisation: Organisation
    match_basis: list[str]
    confidence: str
    existing_lead_id: uuid.UUID | None = None


def _visible(model, workspace_id: uuid.UUID):
    return or_(
        model.owner_workspace_id.is_(None),
        model.owner_workspace_id == workspace_id,
    )


def describe_match_basis(match_basis: list[str]) -> str:
    labels: list[str] = []
    if "registration_identity" in match_basis:
        labels.append("same registration number and jurisdiction")
    if "normalized_name_country" in match_basis:
        labels.append("same normalised name and compatible country")
    if "domain" in match_basis:
        labels.append("same website domain")
    return "; ".join(labels) or "possible duplicate"


def _existing_lead_id(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
) -> uuid.UUID | None:
    return db.scalar(
        select(WorkspaceLead.id).where(
            WorkspaceLead.workspace_id == workspace_id,
            WorkspaceLead.organisation_id == organisation_id,
            WorkspaceLead.archived_at.is_(None),
        )
    )


def find_organisation_duplicates(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    legal_name: str,
    country: str | None,
    jurisdiction: str | None,
    registration_number: str | None,
    website_url: str | None = None,
    exclude_id: uuid.UUID | None = None,
    limit: int = 5,
) -> list[DuplicateCandidate]:
    normalized_name = normalize_organisation_name(legal_name)
    domain = normalize_domain(website_url)
    jurisdiction_code = (jurisdiction or country or "").strip().upper()

    base = select(Organisation).where(
        _visible(Organisation, workspace_id),
        Organisation.archived_at.is_(None),
    )
    if exclude_id is not None:
        base = base.where(Organisation.id != exclude_id)

    found: dict[uuid.UUID, set[str]] = {}
    organisations: dict[uuid.UUID, Organisation] = {}

    def collect(rows: list[Organisation], basis: str) -> None:
        for organisation in rows:
            organisations[organisation.id] = organisation
            found.setdefault(organisation.id, set()).add(basis)

    if registration_number and jurisdiction_code:
        collect(
            list(
                db.scalars(
                    base.where(
                        Organisation.registration_jurisdiction == jurisdiction_code,
                        Organisation.registration_number == registration_number,
                    ).limit(20)
                ).all()
            ),
            "registration_identity",
        )

    if normalized_name:
        name_matches = list(
            db.scalars(
                base.where(Organisation.normalized_name == normalized_name).limit(30)
            ).all()
        )
        compatible = [
            organisation
            for organisation in name_matches
            if country is None
            or organisation.country is None
            or organisation.country.upper() == country.upper()
        ]
        collect(compatible, "normalized_name_country")

    if domain:
        collect(
            list(
                db.scalars(
                    base.where(Organisation.normalized_domain == domain).limit(20)
                ).all()
            ),
            "domain",
        )

    candidates: list[DuplicateCandidate] = []
    for organisation_id, basis in found.items():
        organisation = organisations[organisation_id]
        confidence = (
            "exact"
            if "registration_identity" in basis
            else "likely"
        )
        candidates.append(
            DuplicateCandidate(
                organisation=organisation,
                match_basis=sorted(basis),
                confidence=confidence,
                existing_lead_id=_existing_lead_id(
                    db,
                    workspace_id=workspace_id,
                    organisation_id=organisation.id,
                ),
            )
        )

    candidates.sort(
        key=lambda candidate: (
            0 if candidate.confidence == "exact" else 1,
            candidate.organisation.name.casefold(),
        )
    )
    return candidates[:limit]
