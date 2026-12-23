from __future__ import annotations

import csv
import hashlib
import io
import json
import logging
import re
import uuid
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.normalisation import (
    normalize_country_code,
    normalize_domain,
    normalize_http_url,
    normalize_jurisdiction,
    normalize_lei,
    normalize_organisation_name,
)
from app.models.business_library import (
    BusinessDataImportBatch,
    BusinessDataImportRowResult,
    BusinessDataSourceSyncConfig,
    BusinessDataSourceSyncRun,
    BusinessLibraryProvenance,
    BusinessLibraryRecord,
)
from app.models.enums import (
    AuditEventType,
    SourceAccessMethod,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
)
from app.models.intelligence import DataSource, Organisation
from app.models.prospect_search import ProspectSearchLog
from app.models.workspace import Workspace
from app.schemas.business_library import (
    BusinessDataSourceConfigCreate,
    BusinessDataSourceConfigUpdate,
    BusinessDataSourceResponse,
    BusinessDataSourceSyncRunResponse,
    BusinessLibrarySummaryResponse,
    BusinessRecordDetail,
    BusinessRecordResponse,
    BusinessRecordUpdate,
    ImportBatchDetail,
    ImportBatchResponse,
    ImportMappingRequest,
    ImportRowResultResponse,
    ProspectSearchActivityResponse,
    ProspectSearchLogResponse,
    ProvenanceResponse,
)
from app.services.audit import record_audit_event
from app.services.identity import normalize_email

logger = logging.getLogger(__name__)

IMPORTABLE_FIELDS: tuple[str, ...] = (
    "business_name",
    "website_url",
    "business_email",
    "phone",
    "country",
    "region",
    "city",
    "address",
    "industry",
    "business_category",
    "description",
    "registration_number",
    "registration_jurisdiction",
    "lei",
    "business_status",
    "source_name",
    "source_record_id",
    "source_url",
    "source_collected_at",
)

FIELD_ALIASES: dict[str, str] = {
    "business_name": "business_name",
    "company_name": "business_name",
    "organisation_name": "business_name",
    "organization_name": "business_name",
    "name": "business_name",
    "website_url": "website_url",
    "website": "website_url",
    "url": "website_url",
    "domain": "website_url",
    "business_email": "business_email",
    "email": "business_email",
    "phone": "phone",
    "telephone": "phone",
    "country": "country",
    "country_code": "country",
    "state": "region",
    "region": "region",
    "city": "city",
    "town": "city",
    "address": "address",
    "street_address": "address",
    "industry": "industry",
    "sector": "industry",
    "business_category": "business_category",
    "category": "business_category",
    "description": "description",
    "company_description": "description",
    "registration_number": "registration_number",
    "company_number": "registration_number",
    "registration_jurisdiction": "registration_jurisdiction",
    "jurisdiction": "registration_jurisdiction",
    "lei": "lei",
    "business_status": "business_status",
    "company_status": "business_status",
    "source_name": "source_name",
    "source": "source_name",
    "source_record_id": "source_record_id",
    "source_id": "source_record_id",
    "source_url": "source_url",
    "record_url": "source_url",
    "source_collected_at": "source_collected_at",
    "collected_at": "source_collected_at",
    "date_collected": "source_collected_at",
    "updated_at": "source_collected_at",
}

_MAX_TEXT = 5000
_SOURCE_TYPE_TO_ACCESS = {
    "api": SourceAccessMethod.API,
    "file_import": SourceAccessMethod.FILE_IMPORT,
    "integration": SourceAccessMethod.INTEGRATION,
    "manual": SourceAccessMethod.MANUAL,
}


class BusinessLibraryError(ValueError):
    """A validation or state error in the business data library."""


class ImportNotFoundError(LookupError):
    pass


class SourceNotFoundError(LookupError):
    pass


@dataclass(frozen=True)
class NormalisedImportRow:
    values: dict[str, Any]
    warnings: list[str]
    fatal_error: str | None = None


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _canonical_header(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "_", value.strip().lower()).strip("_")
    return cleaned


def suggest_column_mapping(headers: list[str]) -> dict[str, str]:
    mapping: dict[str, str] = {}
    used_columns: set[str] = set()
    for header in headers:
        target = FIELD_ALIASES.get(_canonical_header(header))
        if target and target not in mapping and header not in used_columns:
            mapping[target] = header
            used_columns.add(header)
    return mapping


def _cell_text(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    text = str(value).strip()
    return text or None


def _read_xlsx_rows(data: bytes) -> tuple[list[str], list[dict[str, Any]]]:
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise BusinessLibraryError("The uploaded file is not a valid .xlsx workbook.") from exc
    with archive:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in archive.namelist():
            root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
            for item in root.findall("m:si", ns):
                shared_strings.append("".join(text.text or "" for text in item.findall(".//m:t", ns)))
        sheet_names = [
            name
            for name in archive.namelist()
            if name.startswith("xl/worksheets/sheet") and name.endswith(".xml")
        ]
        if not sheet_names:
            raise BusinessLibraryError("The workbook does not contain a worksheet.")
        sheet_name = sorted(sheet_names)[0]
        root = ET.fromstring(archive.read(sheet_name))
        ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        rows: list[list[str | None]] = []
        for row_element in root.findall(".//m:sheetData/m:row", ns):
            row_values: list[str | None] = []
            for cell in row_element.findall("m:c", ns):
                cell_ref = cell.attrib.get("r", "")
                column_letters = re.match(r"[A-Z]+", cell_ref)
                if column_letters:
                    letters = column_letters.group(0)
                    column_index = 0
                    for char in letters:
                        column_index = column_index * 26 + (ord(char) - ord("A") + 1)
                    while len(row_values) < column_index - 1:
                        row_values.append(None)
                cell_type = cell.attrib.get("t")
                value: str | None = None
                if cell_type == "inlineStr":
                    value = "".join(
                        text.text or "" for text in cell.findall(".//m:is//m:t", ns)
                    )
                else:
                    value_element = cell.find("m:v", ns)
                    raw = value_element.text if value_element is not None else None
                    if cell_type == "s" and raw is not None:
                        try:
                            value = shared_strings[int(raw)]
                        except (ValueError, IndexError):
                            value = None
                    elif cell_type == "b" and raw is not None:
                        value = "true" if raw == "1" else "false"
                    else:
                        value = raw
                row_values.append(_cell_text(value))
            if any(item is not None for item in row_values):
                rows.append(row_values)
        if not rows:
            return [], []
        width = max(len(row) for row in rows)
        headers = [
            (rows[0][index] if index < len(rows[0]) and rows[0][index] else f"column_{index + 1}")
            for index in range(width)
        ]
        result: list[dict[str, Any]] = []
        for row in rows[1:]:
            if not any(item is not None for item in row):
                continue
            result.append(
                {
                    headers[index]: row[index] if index < len(row) else None
                    for index in range(width)
                }
            )
        return headers, result


def _read_stored_rows(
    storage_path: str,
    file_format: str,
    *,
    preview_limit: int | None = None,
) -> tuple[list[str], list[dict[str, Any]], int]:
    path = Path(storage_path)
    try:
        if file_format == "xlsx":
            headers, rows = _read_xlsx_rows(path.read_bytes())
        else:
            text = path.read_text(encoding="utf-8-sig")
            reader = csv.DictReader(io.StringIO(text))
            headers = [header.strip() if header else "" for header in (reader.fieldnames or [])]
            rows = []
            for row in reader:
                if not any(_cell_text(value) for value in row.values()):
                    continue
                rows.append({key: _cell_text(value) for key, value in row.items() if key is not None})
    except UnicodeDecodeError as exc:
        raise BusinessLibraryError("CSV file must be UTF-8 encoded.") from exc
    except OSError as exc:
        raise BusinessLibraryError("The stored import file could not be read.") from exc
    if not headers or not any(header for header in headers):
        raise BusinessLibraryError("The uploaded file has no header row.")
    total_rows = len(rows)
    if preview_limit is not None:
        rows = rows[:preview_limit]
    return [header for header in headers if header], rows, total_rows


def _detect_file_format(filename: str) -> str:
    suffix = Path(filename).suffix.lower()
    if suffix == ".csv":
        return "csv"
    if suffix == ".xlsx":
        return "xlsx"
    raise BusinessLibraryError("Only .csv and .xlsx files are supported.")


def _normalise_datetime(value: Any) -> datetime | None:
    text = _cell_text(value)
    if text is None:
        return None
    candidate = text.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(candidate)
    except ValueError:
        for pattern in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y"):
            try:
                parsed = datetime.strptime(text, pattern)
                break
            except ValueError:
                parsed = None
        if parsed is None:
            raise ValueError("Date value is not in a supported format")
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _normalise_import_row(
    row: dict[str, Any], mapping: dict[str, str]
) -> NormalisedImportRow:
    raw_values: dict[str, Any] = {}
    for target, column in mapping.items():
        raw_values[target] = _cell_text(row.get(column))

    warnings: list[str] = []
    business_name = raw_values.get("business_name")
    if not business_name:
        return NormalisedImportRow({}, warnings, "Business name is required.")

    values: dict[str, Any] = {
        "business_name": business_name[:300],
        "normalized_name": normalize_organisation_name(business_name),
        "business_category": (raw_values.get("business_category") or None),
        "business_status": (raw_values.get("business_status") or None),
        "source_name": (raw_values.get("source_name") or None),
        "source_record_id": (raw_values.get("source_record_id") or None),
        "source_url": None,
        "description": (raw_values.get("description") or None),
        "industry": (raw_values.get("industry") or None),
        "region": (raw_values.get("region") or None),
        "city": (raw_values.get("city") or None),
        "address": (raw_values.get("address") or None),
        "phone": (raw_values.get("phone") or None),
        "registration_number": (raw_values.get("registration_number") or None),
        "registration_jurisdiction": None,
        "lei": None,
        "country": None,
        "website_url": None,
        "normalized_domain": None,
        "business_email": None,
        "normalized_email": None,
        "source_collected_at": None,
    }

    for field in ("business_category", "business_status", "source_name", "source_record_id", "industry", "region", "city"):
        if values[field] is not None:
            values[field] = str(values[field])[:200]

    if raw_values.get("description"):
        values["description"] = str(raw_values["description"])[:_MAX_TEXT]
    if raw_values.get("address"):
        values["address"] = str(raw_values["address"])[:1000]
    if raw_values.get("phone"):
        values["phone"] = str(raw_values["phone"])[:50]
    if raw_values.get("registration_number"):
        values["registration_number"] = str(raw_values["registration_number"])[:100]

    try:
        if raw_values.get("website_url"):
            values["website_url"] = normalize_http_url(raw_values["website_url"])
            values["normalized_domain"] = normalize_domain(values["website_url"])
    except ValueError:
        warnings.append("Website URL was invalid and was not stored.")

    try:
        if raw_values.get("business_email"):
            values["business_email"] = raw_values["business_email"][:320]
            values["normalized_email"] = normalize_email(values["business_email"])
    except ValueError:
        warnings.append("Business email was invalid and was not stored.")
        values["business_email"] = None
        values["normalized_email"] = None

    try:
        if raw_values.get("country"):
            values["country"] = normalize_country_code(raw_values["country"])
    except ValueError:
        warnings.append("Country code was invalid and was not stored.")

    try:
        if raw_values.get("registration_jurisdiction"):
            values["registration_jurisdiction"] = normalize_jurisdiction(
                raw_values["registration_jurisdiction"]
            )
    except ValueError:
        warnings.append("Registration jurisdiction was invalid and was not stored.")

    try:
        if raw_values.get("lei"):
            values["lei"] = normalize_lei(raw_values["lei"])
    except ValueError:
        warnings.append("LEI was invalid and was not stored.")

    if raw_values.get("source_url"):
        try:
            values["source_url"] = normalize_http_url(raw_values["source_url"])
        except ValueError:
            warnings.append("Source URL was invalid and was not stored.")

    try:
        values["source_collected_at"] = _normalise_datetime(
            raw_values.get("source_collected_at")
        )
    except ValueError:
        warnings.append("Collection date was invalid and was not stored.")

    return NormalisedImportRow(values=values, warnings=warnings)


def _freshness_for(collected_at: datetime | None) -> str:
    if collected_at is None:
        return "unknown"
    age = _now() - collected_at
    return "fresh" if age <= timedelta(days=90) else "stale"


def _source_prospecting_allowed(source: DataSource | None) -> bool:
    if source is None:
        return False
    return bool(
        source.status == SourceStatus.ACTIVE
        and source.licence_status == SourceLicenceStatus.APPROVED
        and source.commercial_use_allowed
    )


def _licence_snapshot(source: DataSource | None) -> dict[str, Any]:
    if source is None:
        return {"source_configured": False}
    return {
        "source_configured": True,
        "source_id": str(source.id),
        "source_name": source.name,
        "source_type": source.source_type.value,
        "licence_status": source.licence_status.value,
        "commercial_use_allowed": source.commercial_use_allowed,
        "permitted_fields": list(source.permitted_fields),
        "retention_requirements": source.retention_requirements,
        "attribution_requirements": source.attribution_requirements,
        "licence_reference": source.licence_reference,
    }


def _batch_response(batch: BusinessDataImportBatch) -> ImportBatchResponse:
    return ImportBatchResponse(
        id=batch.id,
        source_id=batch.source_id,
        source_name=batch.source.name if batch.source is not None else None,
        dataset_name=batch.dataset_name,
        original_filename=batch.original_filename,
        file_format=batch.file_format,
        file_size_bytes=batch.file_size_bytes,
        checksum_sha256=batch.checksum_sha256,
        status=batch.status,
        column_mapping=batch.column_mapping or {},
        detected_columns=batch.detected_columns or [],
        preview_data=batch.preview_data or {},
        validation_summary=batch.validation_summary or {},
        options=batch.options or {},
        total_rows=batch.total_rows,
        processed_rows=batch.processed_rows,
        new_count=batch.new_count,
        updated_count=batch.updated_count,
        duplicate_count=batch.duplicate_count,
        rejected_count=batch.rejected_count,
        needs_review_count=batch.needs_review_count,
        invalid_count=batch.invalid_count,
        error_summary=batch.error_summary,
        started_at=batch.started_at,
        completed_at=batch.completed_at,
        created_at=batch.created_at,
        updated_at=batch.updated_at,
    )


def _ensure_source(db: Session, source_id: uuid.UUID | None) -> DataSource | None:
    if source_id is None:
        return None
    source = db.get(DataSource, source_id)
    if source is None:
        raise SourceNotFoundError("Data source not found")
    return source


def upload_import(
    db: Session,
    *,
    content: bytes,
    filename: str,
    dataset_name: str,
    source_id: uuid.UUID | None,
    actor_user_id: uuid.UUID | None,
) -> ImportBatchResponse:
    settings = get_settings()
    if not content:
        raise BusinessLibraryError("Uploaded file is empty.")
    if len(content) > settings.business_data_upload_max_bytes:
        raise BusinessLibraryError("Uploaded file is too large.")
    safe_filename = Path(filename).name
    if not safe_filename:
        raise BusinessLibraryError("A filename is required.")
    file_format = _detect_file_format(safe_filename)
    cleaned_dataset = dataset_name.strip()
    if not cleaned_dataset:
        raise BusinessLibraryError("Dataset name is required.")
    source = _ensure_source(db, source_id)

    storage_dir = settings.business_library_storage_path
    storage_dir.mkdir(parents=True, exist_ok=True)
    batch_id = uuid.uuid4()
    stored_path = storage_dir / f"{batch_id}.{file_format}"
    stored_path.write_bytes(content)
    checksum = hashlib.sha256(content).hexdigest()
    try:
        headers, sample_rows, total_rows = _read_stored_rows(
            str(stored_path),
            file_format,
            preview_limit=settings.business_data_preview_rows,
        )
    except Exception:
        stored_path.unlink(missing_ok=True)
        raise

    batch = BusinessDataImportBatch(
        id=batch_id,
        source_id=source.id if source is not None else None,
        dataset_name=cleaned_dataset[:200],
        original_filename=safe_filename[:255],
        file_format=file_format,
        storage_path=str(stored_path),
        file_size_bytes=len(content),
        checksum_sha256=checksum,
        status="uploaded",
        detected_columns=headers,
        preview_data={
            "columns": headers,
            "sample_rows": sample_rows,
            "suggested_mapping": suggest_column_mapping(headers),
        },
        total_rows=total_rows,
        created_by_user_id=actor_user_id,
    )
    db.add(batch)
    db.flush()
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_IMPORT_UPLOADED,
        actor_user_id=actor_user_id,
        target_type="business_data_import_batch",
        target_id=str(batch.id),
        event_data={
            "filename": batch.original_filename,
            "file_format": batch.file_format,
            "dataset_name": batch.dataset_name,
            "source_id": str(batch.source_id) if batch.source_id else None,
            "sha256": checksum,
        },
    )
    db.commit()
    db.refresh(batch)
    return _batch_response(batch)


def get_import_batch(db: Session, batch_id: uuid.UUID) -> BusinessDataImportBatch:
    batch = db.scalar(
        select(BusinessDataImportBatch)
        .options(joinedload(BusinessDataImportBatch.source))
        .where(BusinessDataImportBatch.id == batch_id)
    )
    if batch is None:
        raise ImportNotFoundError("Import batch not found")
    return batch


def list_import_batches(
    db: Session,
    *,
    status_filter: str | None = None,
    source_id: uuid.UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[BusinessDataImportBatch]:
    query = select(BusinessDataImportBatch).options(
        joinedload(BusinessDataImportBatch.source)
    )
    if status_filter:
        query = query.where(BusinessDataImportBatch.status == status_filter)
    if source_id:
        query = query.where(BusinessDataImportBatch.source_id == source_id)
    return list(
        db.scalars(
            query.order_by(BusinessDataImportBatch.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_import_batches(
    db: Session,
    *,
    status_filter: str | None = None,
    source_id: uuid.UUID | None = None,
) -> int:
    query = select(func.count()).select_from(BusinessDataImportBatch)
    if status_filter:
        query = query.where(BusinessDataImportBatch.status == status_filter)
    if source_id:
        query = query.where(BusinessDataImportBatch.source_id == source_id)
    return int(db.scalar(query) or 0)


def import_batch_detail(db: Session, batch_id: uuid.UUID) -> ImportBatchDetail:
    batch = get_import_batch(db, batch_id)
    rows = list(
        db.scalars(
            select(BusinessDataImportRowResult)
            .where(BusinessDataImportRowResult.batch_id == batch.id)
            .order_by(BusinessDataImportRowResult.row_number.asc())
            .limit(200)
        ).all()
    )
    response = _batch_response(batch)
    return ImportBatchDetail(
        **response.model_dump(),
        row_results=[ImportRowResultResponse.model_validate(row) for row in rows],
    )


def map_import_batch(
    db: Session,
    *,
    batch_id: uuid.UUID,
    payload: ImportMappingRequest,
    actor_user_id: uuid.UUID | None,
) -> ImportBatchResponse:
    batch = get_import_batch(db, batch_id)
    if batch.status in {"importing", "completed", "cancelled"}:
        raise BusinessLibraryError("This import batch can no longer be changed.")
    source = _ensure_source(db, payload.source_id) if payload.source_id else None
    invalid_fields = [field for field in payload.column_mapping if field not in IMPORTABLE_FIELDS]
    if invalid_fields:
        raise BusinessLibraryError(
            "Unsupported mapped fields: " + ", ".join(sorted(invalid_fields))
        )
    headers = set(batch.detected_columns or [])
    invalid_columns = [
        column for column in payload.column_mapping.values() if column not in headers
    ]
    if invalid_columns:
        raise BusinessLibraryError(
            "Mapped columns were not found in the uploaded file: "
            + ", ".join(sorted(set(invalid_columns)))
        )
    if "business_name" not in payload.column_mapping:
        raise BusinessLibraryError("Mapping must include business_name.")
    if payload.dataset_name:
        batch.dataset_name = payload.dataset_name[:200]
    if payload.source_id:
        batch.source_id = source.id if source else None
    batch.column_mapping = payload.column_mapping
    batch.options = payload.options
    batch.status = "uploaded"
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_IMPORT_MAPPED,
        actor_user_id=actor_user_id,
        target_type="business_data_import_batch",
        target_id=str(batch.id),
        event_data={"mapped_fields": sorted(payload.column_mapping.keys())},
    )
    db.commit()
    db.refresh(batch)
    return _batch_response(batch)


def validate_import_batch(
    db: Session,
    *,
    batch_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
) -> ImportBatchResponse:
    batch = get_import_batch(db, batch_id)
    if batch.status in {"importing", "completed", "cancelled"}:
        raise BusinessLibraryError("This import batch can no longer be validated.")
    if not batch.column_mapping:
        raise BusinessLibraryError("Map the spreadsheet columns before validation.")
    source = _ensure_source(db, batch.source_id)
    _, rows, total_rows = _read_stored_rows(batch.storage_path, batch.file_format)
    summary = {
        "total_rows": total_rows,
        "valid_rows": 0,
        "new_preview": 0,
        "updated_preview": 0,
        "duplicate_preview": 0,
        "needs_review_preview": 0,
        "invalid_rows": 0,
        "rejected_rows": 0,
        "warning_count": 0,
        "sample_errors": [],
        "sample_preview": [],
        "source_prospecting_allowed": _source_prospecting_allowed(source),
    }
    seen_source_ids: set[str] = set()
    for index, row in enumerate(rows, start=2):
        normalised = _normalise_import_row(row, batch.column_mapping)
        if normalised.fatal_error:
            summary["rejected_rows"] += 1
            if len(summary["sample_errors"]) < get_settings().business_data_validation_error_limit:
                summary["sample_errors"].append(
                    {"row": index, "message": normalised.fatal_error}
                )
            continue
        values = normalised.values
        warnings = list(normalised.warnings)
        row_source_id = values.get("source_record_id")
        if row_source_id and row_source_id in seen_source_ids:
            warnings.append("Duplicate source_record_id within this file.")
        if row_source_id:
            seen_source_ids.add(row_source_id)
        match = _find_match(
            db,
            source_id=batch.source_id,
            values=values,
        )
        if match.kind == "suppressed":
            summary["rejected_rows"] += 1
            if len(summary["sample_errors"]) < get_settings().business_data_validation_error_limit:
                summary["sample_errors"].append(
                    {
                        "row": index,
                        "message": "Matches a removed/suppressed business record; manual review required.",
                    }
                )
            continue
        if match.kind == "strong":
            summary["updated_preview"] += 1
            status = "updated"
        elif match.kind == "possible_duplicate":
            summary["duplicate_preview"] += 1
            summary["needs_review_preview"] += 1
            status = "possible_duplicate"
            warnings.append(f"Possible duplicate of {match.label}; manual review required.")
        else:
            summary["new_preview"] += 1
            status = "new"
        summary["valid_rows"] += 1
        summary["warning_count"] += len(warnings)
        if warnings and status == "new":
            summary["needs_review_preview"] += 1
        if len(summary["sample_preview"]) < get_settings().business_data_preview_rows:
            summary["sample_preview"].append(
                {
                    "row": index,
                    "status": status,
                    "business_name": values.get("business_name"),
                    "country": values.get("country"),
                    "city": values.get("city"),
                    "industry": values.get("industry"),
                    "warnings": warnings,
                }
            )
        if warnings and len(summary["sample_errors"]) < get_settings().business_data_validation_error_limit:
            summary["sample_errors"].append(
                {"row": index, "message": "; ".join(warnings)}
            )
    summary["invalid_rows"] = summary["rejected_rows"]
    batch.validation_summary = summary
    batch.total_rows = total_rows
    batch.status = "validated"
    batch.error_summary = (
        f"{summary['rejected_rows']} row(s) have blocking errors."
        if summary["rejected_rows"]
        else None
    )
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_IMPORT_VALIDATED,
        actor_user_id=actor_user_id,
        target_type="business_data_import_batch",
        target_id=str(batch.id),
        event_data=summary,
    )
    db.commit()
    db.refresh(batch)
    return _batch_response(batch)


def retry_import_batch(
    db: Session,
    *,
    batch_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
) -> ImportBatchResponse:
    batch = get_import_batch(db, batch_id)
    if batch.status != "failed":
        raise BusinessLibraryError("Only a failed import can be retried.")
    if batch.source_id is None:
        raise BusinessLibraryError("Select a data source before retrying the import.")
    _ensure_source(db, batch.source_id)
    batch.status = "importing"
    batch.error_summary = None
    batch.completed_at = None
    batch.started_at = _now()
    batch.processed_rows = 0
    batch.new_count = 0
    batch.updated_count = 0
    batch.duplicate_count = 0
    batch.rejected_count = 0
    batch.needs_review_count = 0
    batch.invalid_count = 0
    db.query(BusinessDataImportRowResult).filter(
        BusinessDataImportRowResult.batch_id == batch.id
    ).delete()
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_IMPORT_CONFIRMED,
        actor_user_id=actor_user_id,
        target_type="business_data_import_batch",
        target_id=str(batch.id),
        event_data={"retry": True, "dataset_name": batch.dataset_name},
    )
    db.commit()
    db.refresh(batch)
    return _batch_response(batch)

def confirm_import_batch(
    db: Session,
    *,
    batch_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
) -> ImportBatchResponse:
    batch = get_import_batch(db, batch_id)
    if batch.status != "validated":
        raise BusinessLibraryError("Import must be validated before it can be confirmed.")
    if batch.source_id is None:
        raise BusinessLibraryError("Select a data source before importing records.")
    _ensure_source(db, batch.source_id)
    batch.status = "importing"
    batch.error_summary = None
    batch.processed_rows = 0
    batch.new_count = 0
    batch.updated_count = 0
    batch.duplicate_count = 0
    batch.rejected_count = 0
    batch.needs_review_count = 0
    batch.invalid_count = 0
    batch.started_at = _now()
    batch.completed_at = None
    db.query(BusinessDataImportRowResult).filter(
        BusinessDataImportRowResult.batch_id == batch.id
    ).delete()
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_IMPORT_CONFIRMED,
        actor_user_id=actor_user_id,
        target_type="business_data_import_batch",
        target_id=str(batch.id),
        event_data={"dataset_name": batch.dataset_name, "source_id": str(batch.source_id)},
    )
    db.commit()
    db.refresh(batch)
    return _batch_response(batch)


@dataclass(frozen=True)
class _MatchResult:
    kind: str  # "strong", "possible_duplicate", "none"
    organisation_id: uuid.UUID | None = None
    label: str | None = None
    reason: str | None = None
    library_record: BusinessLibraryRecord | None = None


def _find_match(
    db: Session,
    *,
    source_id: uuid.UUID | None,
    values: dict[str, Any],
    exclude_organisation_id: uuid.UUID | None = None,
) -> _MatchResult:
    if source_id is not None and values.get("source_record_id"):
        row = db.scalar(
            select(BusinessLibraryRecord).where(
                BusinessLibraryRecord.source_id == source_id,
                BusinessLibraryRecord.source_record_id == values["source_record_id"],
            )
        )
        if row is not None and row.organisation_id != exclude_organisation_id:
            org = db.get(Organisation, row.organisation_id)
            if org is not None and org.archived_at is not None:
                return _MatchResult(
                    "suppressed",
                    organisation_id=row.organisation_id,
                    label=org.name,
                    reason="matching removed/suppressed record",
                    library_record=row,
                )
            return _MatchResult(
                "strong",
                organisation_id=row.organisation_id,
                label=org.name if org else str(row.organisation_id),
                reason="same source record identifier",
                library_record=row,
            )

    org_query = select(Organisation)
    if exclude_organisation_id:
        org_query = org_query.where(Organisation.id != exclude_organisation_id)

    def _active_or_suppressed(kind: str, org: Organisation, reason: str) -> _MatchResult:
        if org.archived_at is not None:
            return _MatchResult(
                "suppressed",
                organisation_id=org.id,
                label=org.name,
                reason="matching removed/suppressed record",
            )
        return _MatchResult(kind, org.id, org.name, reason)

    if values.get("lei"):
        org = db.scalar(org_query.where(Organisation.lei == values["lei"]).limit(1))
        if org is not None:
            return _active_or_suppressed("strong", org, "same LEI")

    if values.get("registration_number") and values.get("registration_jurisdiction"):
        org = db.scalar(
            org_query.where(
                Organisation.registration_number == values["registration_number"],
                Organisation.registration_jurisdiction
                == values["registration_jurisdiction"],
            ).limit(1)
        )
        if org is not None:
            return _active_or_suppressed(
                "strong", org, "same registration number and jurisdiction"
            )

    if values.get("normalized_domain"):
        org = db.scalar(
            org_query.where(
                Organisation.normalized_domain == values["normalized_domain"]
            ).limit(1)
        )
        if org is not None:
            return _active_or_suppressed("strong", org, "same website domain")

    if values.get("normalized_name") and values.get("country"):
        org = db.scalar(
            org_query.where(
                Organisation.normalized_name == values["normalized_name"],
                Organisation.country == values["country"],
                or_(
                    Organisation.city == values.get("city"),
                    Organisation.city.is_(None),
                    values.get("city") is None,
                ),
            ).limit(1)
        )
        if org is not None:
            return _active_or_suppressed(
                "possible_duplicate", org, "same normalised name and location"
            )

    return _MatchResult("none")


def _clean_org_values(values: dict[str, Any]) -> dict[str, Any]:
    mapping = {
        "business_name": "name",
        "website_url": "website_url",
        "normalized_domain": "normalized_domain",
        "business_email": "email",
        "phone": "phone",
        "country": "country",
        "region": "region",
        "city": "city",
        "address": "address",
        "industry": "industry",
        "description": "description",
        "registration_number": "registration_number",
        "registration_jurisdiction": "registration_jurisdiction",
        "lei": "lei",
        "business_status": "organisation_status",
    }
    cleaned: dict[str, Any] = {}
    for source_key, org_key in mapping.items():
        value = values.get(source_key)
        if value not in (None, ""):
            cleaned[org_key] = value
    if values.get("business_name"):
        cleaned["normalized_name"] = normalize_organisation_name(str(values["business_name"]))
    if values.get("business_email") and values.get("normalized_email"):
        cleaned["email"] = values["business_email"]
    return cleaned


def _apply_org_values(
    org: Organisation,
    values: dict[str, Any],
    *,
    incoming_collected_at: datetime | None,
) -> list[str]:
    changed: list[str] = []
    for key, value in _clean_org_values(values).items():
        if value in (None, ""):
            continue
        existing = getattr(org, key, None)
        if existing in (None, ""):
            setattr(org, key, value)
            changed.append(key)
        elif key in {"name", "website_url", "normalized_domain", "email", "phone", "country", "region", "city", "address", "industry", "description", "registration_number", "registration_jurisdiction", "lei", "organisation_status"}:
            # Newer/non-dated imports may fill changed values. When an explicit
            # older collection date is supplied, preserve existing newer values.
            if incoming_collected_at is None or getattr(org, "last_observed_at", None) is None or incoming_collected_at >= getattr(org, "last_observed_at"):
                if existing != value:
                    setattr(org, key, value)
                    changed.append(key)
    return changed


def _upsert_library_record(
    db: Session,
    *,
    organisation: Organisation,
    source: DataSource | None,
    batch: BusinessDataImportBatch,
    values: dict[str, Any],
    warnings: list[str],
    duplicate_of: uuid.UUID | None,
) -> tuple[BusinessLibraryRecord, str]:
    record = db.get(BusinessLibraryRecord, organisation.id)
    now = _now()
    allowed = _source_prospecting_allowed(source)
    was_excluded = record is not None and (
        record.record_status == "excluded" or organisation.archived_at is not None
    )
    quality = "needs_review" if warnings or duplicate_of else (
        "incomplete" if not values.get("country") or not values.get("city") or not values.get("industry") else "unverified"
    )
    status = "possible_duplicate" if duplicate_of else ("needs_review" if warnings else "active")
    from_batch = False
    if record is None:
        record = BusinessLibraryRecord(organisation_id=organisation.id)
        db.add(record)
        from_batch = True
    record.source_id = source.id if source is not None else record.source_id
    record.created_from_batch_id = record.created_from_batch_id or batch.id
    record.source_record_id = values.get("source_record_id") or record.source_record_id
    record.source_url = values.get("source_url") or record.source_url
    record.source_name = values.get("source_name") or (source.name if source else record.source_name)
    record.business_category = values.get("business_category") or record.business_category
    record.business_status = values.get("business_status") or record.business_status
    if values.get("source_collected_at"):
        record.source_collected_at = values["source_collected_at"]
    record.last_synced_at = now
    record.freshness_status = _freshness_for(record.source_collected_at)
    record.quality_status = quality
    record.record_status = status
    record.is_prospecting_allowed = bool(
        allowed and not warnings and not duplicate_of and not was_excluded
    )
    if was_excluded:
        # Exclusion/suppression survives later imports. An admin must explicitly
        # reactivate the record before it can be prospected again.
        record.record_status = "excluded"
        record.is_prospecting_allowed = False
        if not record.exclusion_reason:
            record.exclusion_reason = "Previously excluded by administrator."
    if duplicate_of:
        record.exclusion_reason = "Possible duplicate requires manual review."
    provenance = BusinessLibraryProvenance(
        organisation_id=organisation.id,
        source_id=source.id if source is not None else None,
        import_batch_id=batch.id,
        source_name=values.get("source_name") or (source.name if source else None),
        source_record_id=values.get("source_record_id"),
        source_url=values.get("source_url"),
        collected_at=values.get("source_collected_at"),
        last_seen_at=now,
        contribution_type="created" if from_batch else "updated",
        contributed_fields={key: value for key, value in values.items() if value not in (None, "") and key not in {"normalized_name"}},
        licence_snapshot=_licence_snapshot(source),
        prospecting_allowed=allowed,
    )
    db.add(provenance)
    if duplicate_of:
        row_status = "duplicate"
    elif warnings:
        row_status = "needs_review"
    elif from_batch:
        row_status = "new"
    else:
        row_status = "updated"
    return record, row_status


def process_import_batch(
    db: Session,
    *,
    batch_id: uuid.UUID,
    actor_user_id: uuid.UUID | None = None,
) -> ImportBatchResponse:
    batch = get_import_batch(db, batch_id)
    if batch.status == "completed":
        return _batch_response(batch)
    if batch.status not in {"importing", "validated", "failed"}:
        raise BusinessLibraryError("Import batch is not ready for processing.")
    source = _ensure_source(db, batch.source_id)
    if batch.status != "importing":
        batch.status = "importing"
        batch.started_at = _now()
        db.commit()
    try:
        _, rows, _ = _read_stored_rows(batch.storage_path, batch.file_format)
        batch.total_rows = len(rows)
        for index, row in enumerate(rows, start=2):
            normalised = _normalise_import_row(row, batch.column_mapping)
            if normalised.fatal_error:
                batch.rejected_count += 1
                row_status = "rejected"
                row_result = BusinessDataImportRowResult(
                    batch_id=batch.id,
                    row_number=index,
                    status=row_status,
                    message=normalised.fatal_error,
                    raw_data=row,
                    normalized_data={},
                )
                db.add(row_result)
                batch.processed_rows += 1
                continue
            values = normalised.values
            warnings = list(normalised.warnings)
            if not values.get("source_url") and values.get("source_record_id"):
                values["source_url"] = None
            match = _find_match(db, source_id=batch.source_id, values=values)
            if match.kind == "suppressed":
                batch.rejected_count += 1
                db.add(
                    BusinessDataImportRowResult(
                        batch_id=batch.id,
                        row_number=index,
                        status="suppressed",
                        message=(
                            f"Matches removed/suppressed business {match.label}; "
                            "row was not re-imported."
                        ),
                        business_name=values.get("business_name"),
                        source_record_id=values.get("source_record_id"),
                        raw_data=row,
                        normalized_data={
                            key: value.isoformat() if isinstance(value, datetime) else value
                            for key, value in values.items()
                        },
                    )
                )
                batch.processed_rows += 1
                if batch.processed_rows % 100 == 0:
                    db.commit()
                continue
            if match.kind == "strong" and match.organisation_id:
                organisation = db.get(Organisation, match.organisation_id)
                if organisation is None:
                    match = _MatchResult("none")
            else:
                organisation = None
            if match.kind == "strong" and organisation is not None:
                changed = _apply_org_values(
                    organisation,
                    values,
                    incoming_collected_at=values.get("source_collected_at"),
                )
                organisation.last_observed_at = _now()
                organisation.updated_at = _now()
                _upsert_library_record(
                    db,
                    organisation=organisation,
                    source=source,
                    batch=batch,
                    values=values,
                    warnings=warnings,
                    duplicate_of=None,
                )
                row_status = "updated"
                batch.updated_count += 1
                message = f"Updated existing business ({match.reason}); changed {len(changed)} field(s)."
                if warnings:
                    row_status = "needs_review"
                    batch.needs_review_count += 1
                    message += " " + "; ".join(warnings)
            else:
                duplicate_of = (
                    match.organisation_id if match.kind == "possible_duplicate" else None
                )
                organisation = Organisation(
                    owner_workspace_id=None,
                    name=values["business_name"],
                    normalized_name=values["normalized_name"],
                    first_observed_at=values.get("source_collected_at") or _now(),
                    last_observed_at=_now(),
                )
                _apply_org_values(
                    organisation,
                    values,
                    incoming_collected_at=values.get("source_collected_at"),
                )
                db.add(organisation)
                db.flush()
                _, row_status = _upsert_library_record(
                    db,
                    organisation=organisation,
                    source=source,
                    batch=batch,
                    values=values,
                    warnings=warnings,
                    duplicate_of=duplicate_of,
                )
                if duplicate_of:
                    batch.duplicate_count += 1
                    batch.needs_review_count += 1
                    message = (
                        f"Possible duplicate of {match.label or duplicate_of}; "
                        "stored separately for manual review."
                    )
                elif warnings:
                    batch.needs_review_count += 1
                    message = "; ".join(warnings)
                else:
                    batch.new_count += 1
                    message = "New business record created."
            row_result = BusinessDataImportRowResult(
                batch_id=batch.id,
                row_number=index,
                status=row_status,
                message=message,
                business_name=values.get("business_name"),
                source_record_id=values.get("source_record_id"),
                organisation_id=organisation.id,
                raw_data=row,
                normalized_data={
                    key: value.isoformat() if isinstance(value, datetime) else value
                    for key, value in values.items()
                },
            )
            db.add(row_result)
            batch.processed_rows += 1
            if batch.processed_rows % 100 == 0:
                db.commit()
        batch.status = "completed"
        batch.completed_at = _now()
        if batch.invalid_count == 0 and batch.rejected_count > 0:
            batch.invalid_count = batch.rejected_count
        record_audit_event(
            db,
            AuditEventType.BUSINESS_LIBRARY_IMPORT_COMPLETED,
            actor_user_id=actor_user_id,
            target_type="business_data_import_batch",
            target_id=str(batch.id),
            event_data={
                "processed_rows": batch.processed_rows,
                "new_count": batch.new_count,
                "updated_count": batch.updated_count,
                "duplicate_count": batch.duplicate_count,
                "needs_review_count": batch.needs_review_count,
                "rejected_count": batch.rejected_count,
                "invalid_count": batch.invalid_count,
            },
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        batch = get_import_batch(db, batch_id)
        batch.status = "failed"
        batch.completed_at = _now()
        batch.error_summary = str(exc)[:2000] or "Import processing failed."
        record_audit_event(
            db,
            AuditEventType.BUSINESS_LIBRARY_IMPORT_FAILED,
            actor_user_id=actor_user_id,
            target_type="business_data_import_batch",
            target_id=str(batch.id),
            event_data={"error": batch.error_summary},
        )
        db.commit()
        logger.exception("Business library import failed for batch %s", batch.id)
    db.refresh(batch)
    return _batch_response(batch)


def record_response(
    record: BusinessLibraryRecord,
    organisation: Organisation,
    *,
    source_name: str | None = None,
) -> BusinessRecordResponse:
    return BusinessRecordResponse(
        id=organisation.id,
        business_name=organisation.name,
        trading_name=organisation.trading_name,
        website_url=organisation.website_url,
        business_email=organisation.email,
        phone=organisation.phone,
        country=organisation.country,
        region=organisation.region,
        city=organisation.city,
        address=organisation.address,
        industry=organisation.industry,
        business_category=record.business_category,
        description=organisation.description,
        registration_number=organisation.registration_number,
        registration_jurisdiction=organisation.registration_jurisdiction,
        lei=organisation.lei,
        business_status=record.business_status or organisation.organisation_status,
        source_id=record.source_id,
        source_name=record.source_name or source_name,
        source_record_id=record.source_record_id,
        source_url=record.source_url,
        created_from_batch_id=record.created_from_batch_id,
        source_collected_at=record.source_collected_at,
        last_synced_at=record.last_synced_at,
        freshness_status=record.freshness_status,
        quality_status=record.quality_status,
        record_status=record.record_status,
        is_prospecting_allowed=record.is_prospecting_allowed,
        exclusion_reason=record.exclusion_reason,
        retention_until=record.retention_until,
        archived_at=organisation.archived_at,
        created_at=record.created_at,
        updated_at=max(record.updated_at, organisation.updated_at),
    )


def _base_record_query():
    return select(BusinessLibraryRecord, Organisation).join(
        Organisation,
        Organisation.id == BusinessLibraryRecord.organisation_id,
    )


def list_records(
    db: Session,
    *,
    search: str | None = None,
    country: str | None = None,
    city: str | None = None,
    region: str | None = None,
    industry: str | None = None,
    business_category: str | None = None,
    business_status: str | None = None,
    source_id: uuid.UUID | None = None,
    freshness_status: str | None = None,
    quality_status: str | None = None,
    record_status: str | None = None,
    import_batch_id: uuid.UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[BusinessRecordResponse]:
    query = _base_record_query()
    if search:
        term = f"%{search.strip()}%"
        query = query.where(
            or_(
                Organisation.name.ilike(term),
                Organisation.normalized_name.ilike(term),
                Organisation.normalized_domain.ilike(term),
                Organisation.email.ilike(term),
                Organisation.city.ilike(term),
                Organisation.industry.ilike(term),
            )
        )
    if country:
        query = query.where(Organisation.country == country.strip().upper())
    if city:
        query = query.where(Organisation.city.ilike(f"%{city.strip()}%"))
    if region:
        query = query.where(Organisation.region.ilike(f"%{region.strip()}%"))
    if industry:
        query = query.where(Organisation.industry.ilike(f"%{industry.strip()}%"))
    if business_category:
        query = query.where(
            BusinessLibraryRecord.business_category.ilike(f"%{business_category.strip()}%")
        )
    if business_status:
        query = query.where(
            or_(
                BusinessLibraryRecord.business_status == business_status.strip(),
                Organisation.organisation_status == business_status.strip(),
            )
        )
    if source_id:
        query = query.where(BusinessLibraryRecord.source_id == source_id)
    if freshness_status:
        query = query.where(BusinessLibraryRecord.freshness_status == freshness_status)
    if quality_status:
        query = query.where(BusinessLibraryRecord.quality_status == quality_status)
    if record_status:
        query = query.where(BusinessLibraryRecord.record_status == record_status)
    if import_batch_id:
        query = query.where(BusinessLibraryRecord.created_from_batch_id == import_batch_id)
    rows = db.execute(
        query.order_by(BusinessLibraryRecord.updated_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return [record_response(record, organisation) for record, organisation in rows]


def count_records(
    db: Session,
    *,
    search: str | None = None,
    country: str | None = None,
    city: str | None = None,
    region: str | None = None,
    industry: str | None = None,
    business_category: str | None = None,
    business_status: str | None = None,
    source_id: uuid.UUID | None = None,
    freshness_status: str | None = None,
    quality_status: str | None = None,
    record_status: str | None = None,
    import_batch_id: uuid.UUID | None = None,
) -> int:
    query = (
        select(func.count())
        .select_from(BusinessLibraryRecord)
        .join(Organisation, Organisation.id == BusinessLibraryRecord.organisation_id)
    )
    if search:
        term = f"%{search.strip()}%"
        query = query.where(
            or_(
                Organisation.name.ilike(term),
                Organisation.normalized_name.ilike(term),
                Organisation.normalized_domain.ilike(term),
                Organisation.email.ilike(term),
                Organisation.city.ilike(term),
                Organisation.industry.ilike(term),
            )
        )
    if country:
        query = query.where(Organisation.country == country.strip().upper())
    if city:
        query = query.where(Organisation.city.ilike(f"%{city.strip()}%"))
    if region:
        query = query.where(Organisation.region.ilike(f"%{region.strip()}%"))
    if industry:
        query = query.where(Organisation.industry.ilike(f"%{industry.strip()}%"))
    if business_category:
        query = query.where(
            BusinessLibraryRecord.business_category.ilike(f"%{business_category.strip()}%")
        )
    if business_status:
        query = query.where(
            or_(
                BusinessLibraryRecord.business_status == business_status.strip(),
                Organisation.organisation_status == business_status.strip(),
            )
        )
    if source_id:
        query = query.where(BusinessLibraryRecord.source_id == source_id)
    if freshness_status:
        query = query.where(BusinessLibraryRecord.freshness_status == freshness_status)
    if quality_status:
        query = query.where(BusinessLibraryRecord.quality_status == quality_status)
    if record_status:
        query = query.where(BusinessLibraryRecord.record_status == record_status)
    if import_batch_id:
        query = query.where(BusinessLibraryRecord.created_from_batch_id == import_batch_id)
    return int(db.scalar(query) or 0)


def get_record_detail(db: Session, organisation_id: uuid.UUID) -> BusinessRecordDetail:
    row = db.execute(
        _base_record_query().where(BusinessLibraryRecord.organisation_id == organisation_id)
    ).first()
    if row is None:
        raise LookupError("Business record not found")
    record, organisation = row
    provenance = list(
        db.scalars(
            select(BusinessLibraryProvenance)
            .where(BusinessLibraryProvenance.organisation_id == organisation_id)
            .order_by(BusinessLibraryProvenance.created_at.desc())
        ).all()
    )
    base = record_response(record, organisation)
    return BusinessRecordDetail(
        **base.model_dump(),
        provenance=[ProvenanceResponse.model_validate(item) for item in provenance],
    )


def update_record(
    db: Session,
    *,
    organisation_id: uuid.UUID,
    payload: BusinessRecordUpdate,
    actor_user_id: uuid.UUID | None,
) -> BusinessRecordDetail:
    row = db.execute(
        _base_record_query().where(BusinessLibraryRecord.organisation_id == organisation_id)
    ).first()
    if row is None:
        raise LookupError("Business record not found")
    record, organisation = row
    values = payload.model_dump(exclude_unset=True)
    if "business_name" in values and not values["business_name"]:
        raise BusinessLibraryError("Business name cannot be blank.")
    if "country" in values and values["country"]:
        values["country"] = normalize_country_code(values["country"])
    if "lei" in values and values["lei"]:
        values["lei"] = normalize_lei(values["lei"])
    if "registration_jurisdiction" in values and values["registration_jurisdiction"]:
        values["registration_jurisdiction"] = normalize_jurisdiction(
            values["registration_jurisdiction"]
        )
    if "website_url" in values and values["website_url"]:
        values["website_url"] = normalize_http_url(values["website_url"])
        values["normalized_domain"] = normalize_domain(values["website_url"])
    if "business_email" in values and values["business_email"]:
        values["normalized_email"] = normalize_email(values["business_email"])
    org_fields = {
        "business_name": "name",
        "trading_name": "trading_name",
        "website_url": "website_url",
        "business_email": "email",
        "phone": "phone",
        "country": "country",
        "region": "region",
        "city": "city",
        "address": "address",
        "industry": "industry",
        "description": "description",
        "registration_number": "registration_number",
        "registration_jurisdiction": "registration_jurisdiction",
        "lei": "lei",
    }
    for key, org_field in org_fields.items():
        if key in values:
            setattr(organisation, org_field, values[key])
    if "business_name" in values:
        organisation.normalized_name = normalize_organisation_name(values["business_name"])
    if "normalized_domain" in values:
        organisation.normalized_domain = values["normalized_domain"]
    if "business_category" in values:
        record.business_category = values["business_category"]
    if "business_status" in values:
        record.business_status = values["business_status"]
    if "quality_status" in values and values["quality_status"]:
        record.quality_status = values["quality_status"]
    if "record_status" in values and values["record_status"]:
        record.record_status = values["record_status"]
    if "is_prospecting_allowed" in values and values["is_prospecting_allowed"] is not None:
        record.is_prospecting_allowed = bool(values["is_prospecting_allowed"])
    if "exclusion_reason" in values:
        record.exclusion_reason = values["exclusion_reason"]
    if "retention_until" in values:
        record.retention_until = values["retention_until"]
    if record.record_status == "excluded":
        record.is_prospecting_allowed = False
    record.updated_at = _now()
    organisation.updated_at = _now()
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_RECORD_UPDATED,
        actor_user_id=actor_user_id,
        target_type="business_library_record",
        target_id=str(organisation_id),
        event_data={"fields": sorted(values.keys())},
    )
    db.commit()
    return get_record_detail(db, organisation_id)


def exclude_record(
    db: Session,
    *,
    organisation_id: uuid.UUID,
    reason: str,
    actor_user_id: uuid.UUID | None,
) -> BusinessRecordDetail:
    record = db.get(BusinessLibraryRecord, organisation_id)
    if record is None:
        raise LookupError("Business record not found")
    record.record_status = "excluded"
    record.is_prospecting_allowed = False
    record.exclusion_reason = reason.strip()[:1000] or "Excluded by administrator."
    record.updated_at = _now()
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_RECORD_EXCLUDED,
        actor_user_id=actor_user_id,
        target_type="business_library_record",
        target_id=str(organisation_id),
        event_data={"reason": record.exclusion_reason},
    )
    db.commit()
    return get_record_detail(db, organisation_id)


def reactivate_record(
    db: Session,
    *,
    organisation_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
) -> BusinessRecordDetail:
    record = db.get(BusinessLibraryRecord, organisation_id)
    if record is None:
        raise LookupError("Business record not found")
    source = db.get(DataSource, record.source_id) if record.source_id else None
    record.record_status = "active"
    record.exclusion_reason = None
    record.is_prospecting_allowed = _source_prospecting_allowed(source)
    organization = db.get(Organisation, organisation_id)
    if organization is not None and organization.archived_at is not None:
        organization.archived_at = None
        organization.updated_at = _now()
    record.updated_at = _now()
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_RECORD_REACTIVATED,
        actor_user_id=actor_user_id,
        target_type="business_library_record",
        target_id=str(organisation_id),
        event_data={"prospecting_allowed": record.is_prospecting_allowed},
    )
    db.commit()
    return get_record_detail(db, organisation_id)


def delete_record(
    db: Session,
    *,
    organisation_id: uuid.UUID,
    reason: str,
    actor_user_id: uuid.UUID | None,
) -> BusinessRecordDetail:
    organisation = db.get(Organisation, organisation_id)
    record = db.get(BusinessLibraryRecord, organisation_id)
    if organisation is None or record is None:
        raise LookupError("Business record not found")
    now = _now()
    record.record_status = "excluded"
    record.is_prospecting_allowed = False
    record.exclusion_reason = reason.strip()[:1000] or "Removed by administrator."
    record.updated_at = now
    organisation.archived_at = now
    organisation.updated_at = now
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_RECORD_DELETED,
        actor_user_id=actor_user_id,
        target_type="business_library_record",
        target_id=str(organisation_id),
        event_data={"reason": record.exclusion_reason, "soft_delete": True},
    )
    db.commit()
    return get_record_detail(db, organisation_id)


def library_summary(db: Session) -> BusinessLibrarySummaryResponse:
    now = _now()
    total_records = int(db.scalar(select(func.count()).select_from(BusinessLibraryRecord)) or 0)
    import_records = int(
        db.scalar(
            select(func.count())
            .select_from(BusinessLibraryRecord)
            .where(BusinessLibraryRecord.created_from_batch_id.is_not(None))
        )
        or 0
    )
    updated_recently = int(
        db.scalar(
            select(func.count())
            .select_from(BusinessLibraryRecord)
            .where(BusinessLibraryRecord.updated_at >= now - timedelta(days=30))
        )
        or 0
    )
    needs_review = int(
        db.scalar(
            select(func.count())
            .select_from(BusinessLibraryRecord)
            .where(BusinessLibraryRecord.record_status.in_(["needs_review", "possible_duplicate"]))
        )
        or 0
    )
    failed_imports = int(
        db.scalar(
            select(func.count())
            .select_from(BusinessDataImportBatch)
            .where(BusinessDataImportBatch.status == "failed")
        )
        or 0
    )
    total_batches = int(
        db.scalar(select(func.count()).select_from(BusinessDataImportBatch)) or 0
    )
    active_sources = int(
        db.scalar(
            select(func.count())
            .select_from(DataSource)
            .where(DataSource.status == SourceStatus.ACTIVE)
        )
        or 0
    )
    last_import = db.scalar(
        select(func.max(BusinessDataImportBatch.completed_at)).where(
            BusinessDataImportBatch.status == "completed"
        )
    )
    last_sync = db.scalar(
        select(func.max(BusinessDataSourceSyncConfig.last_successful_sync_at))
    )
    candidates = [value for value in (last_import, last_sync) if value is not None]
    last_successful_update = max(candidates) if candidates else None
    return BusinessLibrarySummaryResponse(
        total_records=total_records,
        import_records=import_records,
        integration_records=max(0, total_records - import_records),
        updated_recently=updated_recently,
        needs_review=needs_review,
        failed_imports=failed_imports,
        last_successful_update=last_successful_update,
        total_import_batches=total_batches,
        active_sources=active_sources,
    )


def _source_record_counts(db: Session) -> dict[uuid.UUID, int]:
    rows = db.execute(
        select(BusinessLibraryRecord.source_id, func.count())
        .where(BusinessLibraryRecord.source_id.is_not(None))
        .group_by(BusinessLibraryRecord.source_id)
    ).all()
    return {source_id: int(count) for source_id, count in rows if source_id is not None}


def _source_response(
    source: DataSource,
    config: BusinessDataSourceSyncConfig | None,
    record_count: int,
) -> BusinessDataSourceResponse:
    return BusinessDataSourceResponse(
        id=source.id,
        name=source.name,
        provider=source.provider,
        source_type=source.source_type.value,
        source_website=config.source_website if config else source.documentation_url,
        collection_method=config.collection_method if config else source.access_method.value,
        licence_status=source.licence_status.value,
        commercial_use_allowed=source.commercial_use_allowed,
        permitted_use=config.permitted_use if config else None,
        restrictions=config.restrictions if config else None,
        allowed_categories=list(config.allowed_categories) if config else list(source.permitted_fields),
        sync_frequency=config.sync_frequency if config else "manual",
        sync_enabled=config.sync_enabled if config else False,
        sync_status=config.sync_status if config else "idle",
        last_successful_sync_at=config.last_successful_sync_at if config else None,
        next_scheduled_sync_at=config.next_scheduled_sync_at if config else None,
        last_attempt_at=config.last_attempt_at if config else None,
        last_error=config.last_error if config else None,
        responsible_admin_email=config.responsible_admin_email if config else None,
        licence_reference=source.licence_reference,
        attribution_requirements=source.attribution_requirements,
        retention_requirements=source.retention_requirements,
        rate_limit_notes=source.rate_limit_notes,
        description=source.description,
        connector_key=source.connector_key,
        record_count=record_count,
        created_at=source.created_at,
        updated_at=config.updated_at if config else source.updated_at,
    )


def list_sources(db: Session) -> list[BusinessDataSourceResponse]:
    sources = list(db.scalars(select(DataSource).order_by(DataSource.name.asc())).all())
    configs = {
        config.source_id: config
        for config in db.scalars(select(BusinessDataSourceSyncConfig)).all()
    }
    counts = _source_record_counts(db)
    return [
        _source_response(source, configs.get(source.id), counts.get(source.id, 0))
        for source in sources
    ]


def _next_sync_time(frequency: str, now: datetime | None = None) -> datetime | None:
    reference = now or _now()
    if frequency == "hourly":
        return reference + timedelta(hours=1)
    if frequency == "daily":
        return reference + timedelta(days=1)
    if frequency == "weekly":
        return reference + timedelta(days=7)
    return None


def _validate_sync_enabled(
    *,
    enabled: bool,
    licence_status: SourceLicenceStatus,
    commercial_use_allowed: bool,
) -> None:
    if enabled and (
        licence_status != SourceLicenceStatus.APPROVED or not commercial_use_allowed
    ):
        raise BusinessLibraryError(
            "Synchronisation can only be enabled for an approved source with commercial use permitted."
        )


def create_source(
    db: Session,
    *,
    payload: BusinessDataSourceConfigCreate,
    actor_user_id: uuid.UUID | None,
) -> BusinessDataSourceResponse:
    if payload.sync_enabled:
        _validate_sync_enabled(
            enabled=True,
            licence_status=payload.licence_status,
            commercial_use_allowed=payload.commercial_use_allowed,
        )
    source = DataSource(
        owner_workspace_id=None,
        name=payload.name.strip(),
        source_type=payload.source_type,
        provider=payload.provider.strip() if payload.provider else None,
        documentation_url=payload.source_website,
        status=SourceStatus.ACTIVE,
        licence_status=payload.licence_status,
        commercial_use_allowed=payload.commercial_use_allowed,
        permitted_fields=payload.allowed_categories,
        description=payload.description,
        licence_reference=payload.licence_reference,
        attribution_requirements=payload.attribution_requirements,
        retention_requirements=payload.retention_requirements,
        rate_limit_notes=payload.rate_limit_notes,
        access_method=_SOURCE_TYPE_TO_ACCESS.get(
            payload.collection_method, SourceAccessMethod.OTHER
        ),
        connector_key=payload.connector_key,
        review_notes=payload.restrictions,
    )
    db.add(source)
    db.flush()
    config = BusinessDataSourceSyncConfig(
        source_id=source.id,
        source_website=payload.source_website,
        collection_method=payload.collection_method,
        permitted_use=payload.permitted_use,
        restrictions=payload.restrictions,
        allowed_categories=payload.allowed_categories,
        sync_frequency=payload.sync_frequency,
        sync_enabled=payload.sync_enabled,
        sync_status="idle",
        next_scheduled_sync_at=_next_sync_time(payload.sync_frequency)
        if payload.sync_enabled
        else None,
        responsible_admin_email=payload.responsible_admin_email,
        connector_config=payload.connector_config,
    )
    db.add(config)
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_SOURCE_CONFIGURED,
        actor_user_id=actor_user_id,
        target_type="data_source",
        target_id=str(source.id),
        event_data={
            "name": source.name,
            "licence_status": source.licence_status.value,
            "commercial_use_allowed": source.commercial_use_allowed,
            "sync_frequency": config.sync_frequency,
            "sync_enabled": config.sync_enabled,
        },
    )
    db.commit()
    db.refresh(source)
    db.refresh(config)
    return _source_response(source, config, 0)


def _get_source_and_config(
    db: Session, source_id: uuid.UUID
) -> tuple[DataSource, BusinessDataSourceSyncConfig | None]:
    source = db.get(DataSource, source_id)
    if source is None:
        raise SourceNotFoundError("Data source not found")
    config = db.get(BusinessDataSourceSyncConfig, source_id)
    return source, config


def update_source(
    db: Session,
    *,
    source_id: uuid.UUID,
    payload: BusinessDataSourceConfigUpdate,
    actor_user_id: uuid.UUID | None,
) -> BusinessDataSourceResponse:
    source, config = _get_source_and_config(db, source_id)
    if config is None:
        config = BusinessDataSourceSyncConfig(source_id=source.id)
        db.add(config)
    values = payload.model_dump(exclude_unset=True)
    next_licence = values.get("licence_status", source.licence_status)
    next_commercial = values.get("commercial_use_allowed", source.commercial_use_allowed)
    next_sync_enabled = values.get("sync_enabled", config.sync_enabled)
    next_frequency = values.get("sync_frequency", config.sync_frequency)
    _validate_sync_enabled(
        enabled=bool(next_sync_enabled),
        licence_status=next_licence,
        commercial_use_allowed=bool(next_commercial),
    )
    if "name" in values and values["name"]:
        source.name = values["name"].strip()[:200]
    if "provider" in values:
        source.provider = values["provider"]
    if "source_type" not in values:
        pass
    if "source_website" in values:
        source.documentation_url = values["source_website"]
        config.source_website = values["source_website"]
    if "collection_method" in values and values["collection_method"]:
        config.collection_method = values["collection_method"]
        source.access_method = _SOURCE_TYPE_TO_ACCESS.get(
            values["collection_method"], SourceAccessMethod.OTHER
        )
    if "licence_status" in values and values["licence_status"]:
        source.licence_status = values["licence_status"]
    if "commercial_use_allowed" in values and values["commercial_use_allowed"] is not None:
        source.commercial_use_allowed = bool(values["commercial_use_allowed"])
    if "permitted_use" in values:
        config.permitted_use = values["permitted_use"]
    if "restrictions" in values:
        config.restrictions = values["restrictions"]
        source.review_notes = values["restrictions"]
    if "allowed_categories" in values and values["allowed_categories"] is not None:
        config.allowed_categories = values["allowed_categories"]
        source.permitted_fields = values["allowed_categories"]
    if "sync_frequency" in values and values["sync_frequency"]:
        config.sync_frequency = values["sync_frequency"]
    if "sync_enabled" in values and values["sync_enabled"] is not None:
        config.sync_enabled = bool(values["sync_enabled"])
    if "responsible_admin_email" in values:
        config.responsible_admin_email = values["responsible_admin_email"]
    if "licence_reference" in values:
        source.licence_reference = values["licence_reference"]
    if "attribution_requirements" in values:
        source.attribution_requirements = values["attribution_requirements"]
    if "retention_requirements" in values:
        source.retention_requirements = values["retention_requirements"]
    if "rate_limit_notes" in values:
        source.rate_limit_notes = values["rate_limit_notes"]
    if "description" in values:
        source.description = values["description"]
    if "connector_key" in values:
        source.connector_key = values["connector_key"]
    if "connector_config" in values and values["connector_config"] is not None:
        config.connector_config = values["connector_config"]
    if not config.sync_enabled:
        config.sync_status = "paused" if config.sync_status == "paused" else "idle"
        config.next_scheduled_sync_at = None
    else:
        config.next_scheduled_sync_at = _next_sync_time(config.sync_frequency)
    config.updated_at = _now()
    source.updated_at = _now()
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_SOURCE_UPDATED,
        actor_user_id=actor_user_id,
        target_type="data_source",
        target_id=str(source.id),
        event_data={"fields": sorted(values.keys())},
    )
    db.commit()
    db.refresh(source)
    db.refresh(config)
    count = _source_record_counts(db).get(source.id, 0)
    return _source_response(source, config, count)


def set_source_paused(
    db: Session,
    *,
    source_id: uuid.UUID,
    paused: bool,
    actor_user_id: uuid.UUID | None,
) -> BusinessDataSourceResponse:
    source, config = _get_source_and_config(db, source_id)
    if config is None:
        config = BusinessDataSourceSyncConfig(source_id=source.id)
        db.add(config)
    if paused:
        config.sync_enabled = False
        config.sync_status = "paused"
        config.next_scheduled_sync_at = None
    else:
        _validate_sync_enabled(
            enabled=True,
            licence_status=source.licence_status,
            commercial_use_allowed=source.commercial_use_allowed,
        )
        config.sync_enabled = True
        config.sync_status = "idle"
        config.next_scheduled_sync_at = _next_sync_time(config.sync_frequency)
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_SYNC_RESUMED
        if not paused
        else AuditEventType.BUSINESS_LIBRARY_SYNC_PAUSED,
        actor_user_id=actor_user_id,
        target_type="data_source",
        target_id=str(source.id),
    )
    db.commit()
    return _source_response(source, config, _source_record_counts(db).get(source.id, 0))


def list_sync_runs(
    db: Session, *, source_id: uuid.UUID | None = None, limit: int = 50
) -> list[BusinessDataSourceSyncRunResponse]:
    query = select(BusinessDataSourceSyncRun)
    if source_id:
        query = query.where(BusinessDataSourceSyncRun.source_id == source_id)
    runs = list(
        db.scalars(query.order_by(BusinessDataSourceSyncRun.created_at.desc()).limit(limit)).all()
    )
    return [BusinessDataSourceSyncRunResponse.model_validate(run) for run in runs]


def request_source_sync(
    db: Session,
    *,
    source_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
) -> BusinessDataSourceSyncRunResponse:
    source, config = _get_source_and_config(db, source_id)
    now = _now()
    run = BusinessDataSourceSyncRun(
        source_id=source.id,
        trigger="manual",
        status="failed",
        started_at=now,
        completed_at=now,
        error_summary=(
            "No approved synchronisation connector is configured for this source. "
            "File import is available for CSV/XLSX datasets."
        ),
    )
    if config is not None:
        config.last_attempt_at = now
        config.sync_status = "unavailable"
        config.last_error = run.error_summary
    record_audit_event(
        db,
        AuditEventType.BUSINESS_LIBRARY_SYNC_FAILED,
        actor_user_id=actor_user_id,
        target_type="data_source",
        target_id=str(source.id),
        event_data={"reason": "connector_unavailable"},
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return BusinessDataSourceSyncRunResponse.model_validate(run)


def process_due_source_syncs(db: Session, *, limit: int = 25) -> list[BusinessDataSourceSyncRunResponse]:
    now = _now()
    configs = list(
        db.scalars(
            select(BusinessDataSourceSyncConfig)
            .where(
                BusinessDataSourceSyncConfig.sync_enabled.is_(True),
                BusinessDataSourceSyncConfig.sync_status != "paused",
                BusinessDataSourceSyncConfig.next_scheduled_sync_at.is_not(None),
                BusinessDataSourceSyncConfig.next_scheduled_sync_at <= now,
            )
            .order_by(BusinessDataSourceSyncConfig.next_scheduled_sync_at.asc())
            .limit(limit)
        ).all()
    )
    results: list[BusinessDataSourceSyncRunResponse] = []
    for config in configs:
        source = db.get(DataSource, config.source_id)
        if source is None:
            continue
        run = BusinessDataSourceSyncRun(
            source_id=source.id,
            trigger="scheduled",
            status="failed",
            started_at=now,
            completed_at=now,
            error_summary=(
                "No approved synchronisation connector is configured for this source. "
                "File import is available for CSV/XLSX datasets."
            ),
        )
        config.last_attempt_at = now
        config.sync_status = "unavailable"
        config.last_error = run.error_summary
        config.next_scheduled_sync_at = _next_sync_time(config.sync_frequency, now)
        db.add(run)
        record_audit_event(
            db,
            AuditEventType.BUSINESS_LIBRARY_SYNC_FAILED,
            actor_user_id=None,
            target_type="data_source",
            target_id=str(source.id),
            event_data={"reason": "connector_unavailable", "trigger": "scheduled"},
        )
        results.append(BusinessDataSourceSyncRunResponse.model_validate(run))
    db.commit()
    return results


def search_activity(
    db: Session, *, limit: int = 20
) -> ProspectSearchActivityResponse:
    now = _now()
    since_30d = now - timedelta(days=30)
    since_24h = now - timedelta(hours=24)
    totals = db.execute(
        select(
            func.count(ProspectSearchLog.id),
            func.avg(ProspectSearchLog.search_duration_ms),
            func.coalesce(func.sum(ProspectSearchLog.library_result_count), 0),
            func.coalesce(func.sum(ProspectSearchLog.external_result_count), 0),
        ).where(ProspectSearchLog.searched_at >= since_30d)
    ).one()
    searches_24h = int(
        db.scalar(
            select(func.count())
            .select_from(ProspectSearchLog)
            .where(ProspectSearchLog.searched_at >= since_24h)
        )
        or 0
    )
    rows = db.execute(
        select(ProspectSearchLog, Workspace.name)
        .outerjoin(Workspace, Workspace.id == ProspectSearchLog.workspace_id)
        .order_by(ProspectSearchLog.searched_at.desc())
        .limit(limit)
    ).all()
    return ProspectSearchActivityResponse(
        total_searches_30d=int(totals[0] or 0),
        searches_24h=searches_24h,
        average_duration_ms=(
            round(float(totals[1]), 2) if totals[1] is not None else None
        ),
        library_result_total_30d=int(totals[2] or 0),
        external_result_total_30d=int(totals[3] or 0),
        recent=[
            ProspectSearchLogResponse(
                id=row.id,
                workspace_id=row.workspace_id,
                workspace_name=workspace_name,
                actor_user_id=row.actor_user_id,
                request_filters=row.request_filters or {},
                library_result_count=row.library_result_count,
                external_result_count=row.external_result_count,
                returned_count=row.returned_count,
                total_results=row.total_results,
                external_sources=row.external_sources or [],
                source_failures=row.source_failures or [],
                search_duration_ms=row.search_duration_ms,
                searched_at=row.searched_at,
            )
            for row, workspace_name in rows
        ],
    )
