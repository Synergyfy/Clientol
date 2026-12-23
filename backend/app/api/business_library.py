import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.auth.admin import PlatformAdminPrincipal, require_platform_admin
from app.db.session import get_db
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
    ProspectSearchActivityResponse,
)
from app.services import business_library
from app.services.business_library import (
    BusinessLibraryError,
    ImportNotFoundError,
    SourceNotFoundError,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/admin/business-data-library",
    tags=["admin-business-data-library"],
)


def _service_error(exc: Exception) -> HTTPException:
    if isinstance(exc, (ImportNotFoundError, SourceNotFoundError, LookupError)):
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "not_found", "message": str(exc)},
        )
    if isinstance(exc, BusinessLibraryError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "business_library_validation_error", "message": str(exc)},
        )
    if isinstance(exc, ValueError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "validation_error", "message": str(exc)},
        )
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "code": "business_library_conflict",
            "message": "The business library request conflicts with existing data.",
        },
    )


def _set_total_header(response: Response, total: int) -> None:
    response.headers["X-Total-Count"] = str(total)


@router.get(
    "/summary",
    response_model=BusinessLibrarySummaryResponse,
    summary="Get Business Data Library summary counts",
)
def read_library_summary(
    _: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessLibrarySummaryResponse:
    return business_library.library_summary(db)


@router.get(
    "/imports",
    response_model=list[ImportBatchResponse],
    summary="List business data import batches",
)
def list_imports(
    response: Response,
    status_filter: str | None = Query(default=None, alias="status"),
    source_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> list[ImportBatchResponse]:
    total = business_library.count_import_batches(
        db, status_filter=status_filter, source_id=source_id
    )
    _set_total_header(response, total)
    return [
        business_library._batch_response(batch)
        for batch in business_library.list_import_batches(
            db,
            status_filter=status_filter,
            source_id=source_id,
            limit=limit,
            offset=offset,
        )
    ]


@router.post(
    "/imports/upload",
    response_model=ImportBatchResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a CSV or XLSX dataset to private backend storage",
)
async def upload_import(
    request: Request,
    dataset_name: str = Query(min_length=1, max_length=200),
    filename: str = Query(min_length=1, max_length=255),
    source_id: uuid.UUID | None = Query(default=None),
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> ImportBatchResponse:
    content = await request.body()
    try:
        return business_library.upload_import(
            db,
            content=content,
            filename=filename,
            dataset_name=dataset_name,
            source_id=source_id,
            actor_user_id=admin.user.id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.get(
    "/imports/{batch_id}",
    response_model=ImportBatchDetail,
    summary="Read import batch details and sample preview",
)
def read_import(
    batch_id: uuid.UUID,
    _: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> ImportBatchDetail:
    try:
        return business_library.import_batch_detail(db, batch_id)
    except Exception as exc:
        raise _service_error(exc) from exc


@router.put(
    "/imports/{batch_id}/mapping",
    response_model=ImportBatchResponse,
    summary="Save spreadsheet column mapping for an import batch",
)
def map_import(
    batch_id: uuid.UUID,
    payload: ImportMappingRequest,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> ImportBatchResponse:
    try:
        return business_library.map_import_batch(
            db,
            batch_id=batch_id,
            payload=payload,
            actor_user_id=admin.user.id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.post(
    "/imports/{batch_id}/validate",
    response_model=ImportBatchResponse,
    summary="Validate mapped business rows and preview import counts",
)
def validate_import(
    batch_id: uuid.UUID,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> ImportBatchResponse:
    try:
        return business_library.validate_import_batch(
            db,
            batch_id=batch_id,
            actor_user_id=admin.user.id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.post(
    "/imports/{batch_id}/confirm",
    response_model=ImportBatchResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Confirm validated import and queue background processing",
)
def confirm_import(
    batch_id: uuid.UUID,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> ImportBatchResponse:
    try:
        batch = business_library.confirm_import_batch(
            db,
            batch_id=batch_id,
            actor_user_id=admin.user.id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc
    try:
        from app.workers.tasks.business_library import process_import_batch

        process_import_batch.delay(str(batch_id))
    except Exception as exc:
        logger.exception("Failed to queue business library import task")
        batch = business_library.get_import_batch(db, batch_id)
        batch.status = "failed"
        batch.error_summary = (
            "Import was confirmed, but background processing could not be queued: "
            + str(exc)[:500]
        )
        db.commit()
        return business_library._batch_response(batch)
    return batch


@router.post(
    "/imports/{batch_id}/retry",
    response_model=ImportBatchResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Retry a failed import batch in the background",
)
def retry_import(
    batch_id: uuid.UUID,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> ImportBatchResponse:
    try:
        batch = business_library.retry_import_batch(
            db,
            batch_id=batch_id,
            actor_user_id=admin.user.id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc
    try:
        from app.workers.tasks.business_library import process_import_batch

        process_import_batch.delay(str(batch_id))
    except Exception as exc:
        logger.exception("Failed to queue business library retry task")
        batch = business_library.get_import_batch(db, batch_id)
        batch.status = "failed"
        batch.error_summary = (
            "Import retry could not be queued: " + str(exc)[:500]
        )
        db.commit()
        return business_library._batch_response(batch)
    return batch

@router.get(
    "/records",
    response_model=list[BusinessRecordResponse],
    summary="Search and filter central business records",
)
def list_records(
    response: Response,
    search: str | None = Query(default=None, max_length=200),
    country: str | None = Query(default=None, max_length=2),
    city: str | None = Query(default=None, max_length=150),
    region: str | None = Query(default=None, max_length=150),
    industry: str | None = Query(default=None, max_length=150),
    business_category: str | None = Query(default=None, max_length=150),
    business_status: str | None = Query(default=None, max_length=50),
    source_id: uuid.UUID | None = Query(default=None),
    freshness_status: str | None = Query(default=None),
    quality_status: str | None = Query(default=None),
    record_status: str | None = Query(default=None),
    import_batch_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> list[BusinessRecordResponse]:
    filters = {
        "search": search,
        "country": country,
        "city": city,
        "region": region,
        "industry": industry,
        "business_category": business_category,
        "business_status": business_status,
        "source_id": source_id,
        "freshness_status": freshness_status,
        "quality_status": quality_status,
        "record_status": record_status,
        "import_batch_id": import_batch_id,
    }
    total = business_library.count_records(db, **filters)
    _set_total_header(response, total)
    return business_library.list_records(db, **filters, limit=limit, offset=offset)


@router.get(
    "/records/{organisation_id}",
    response_model=BusinessRecordDetail,
    summary="Inspect a business record with provenance and history",
)
def read_record(
    organisation_id: uuid.UUID,
    _: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessRecordDetail:
    try:
        return business_library.get_record_detail(db, organisation_id)
    except Exception as exc:
        raise _service_error(exc) from exc


@router.patch(
    "/records/{organisation_id}",
    response_model=BusinessRecordDetail,
    summary="Correct or manage a central business record",
)
def update_record(
    organisation_id: uuid.UUID,
    payload: BusinessRecordUpdate,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessRecordDetail:
    try:
        return business_library.update_record(
            db,
            organisation_id=organisation_id,
            payload=payload,
            actor_user_id=admin.user.id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.post(
    "/records/{organisation_id}/exclude",
    response_model=BusinessRecordDetail,
    summary="Exclude a business record from customer prospecting",
)
def exclude_record(
    organisation_id: uuid.UUID,
    reason: str = Query(default="", max_length=1000),
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessRecordDetail:
    try:
        return business_library.exclude_record(
            db,
            organisation_id=organisation_id,
            reason=reason,
            actor_user_id=admin.user.id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.post(
    "/records/{organisation_id}/reactivate",
    response_model=BusinessRecordDetail,
    summary="Reactivate an excluded central business record",
)
def reactivate_record(
    organisation_id: uuid.UUID,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessRecordDetail:
    try:
        return business_library.reactivate_record(
            db,
            organisation_id=organisation_id,
            actor_user_id=admin.user.id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.delete(
    "/records/{organisation_id}",
    response_model=BusinessRecordDetail,
    summary="Controlled soft deletion / removal of a central business record",
)
def delete_record(
    organisation_id: uuid.UUID,
    reason: str = Query(default="", max_length=1000),
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessRecordDetail:
    try:
        return business_library.delete_record(
            db,
            organisation_id=organisation_id,
            reason=reason,
            actor_user_id=admin.user.id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.get(
    "/search-activity",
    response_model=ProspectSearchActivityResponse,
    summary="Admin monitoring summary of customer prospect searches",
)
def read_search_activity(
    limit: int = Query(default=20, ge=1, le=100),
    _: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> ProspectSearchActivityResponse:
    return business_library.search_activity(db, limit=limit)


@router.get(
    "/sources",
    response_model=list[BusinessDataSourceResponse],
    summary="List approved business data sources and sync configuration",
)
def list_sources(
    _: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> list[BusinessDataSourceResponse]:
    return business_library.list_sources(db)


@router.post(
    "/sources",
    response_model=BusinessDataSourceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Configure an approved business data source",
)
def create_source(
    payload: BusinessDataSourceConfigCreate,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessDataSourceResponse:
    try:
        return business_library.create_source(
            db, payload=payload, actor_user_id=admin.user.id
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.patch(
    "/sources/{source_id}",
    response_model=BusinessDataSourceResponse,
    summary="Update an approved business data source or sync settings",
)
def update_source(
    source_id: uuid.UUID,
    payload: BusinessDataSourceConfigUpdate,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessDataSourceResponse:
    try:
        return business_library.update_source(
            db, source_id=source_id, payload=payload, actor_user_id=admin.user.id
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.post(
    "/sources/{source_id}/pause",
    response_model=BusinessDataSourceResponse,
    summary="Pause synchronisation for a source",
)
def pause_source(
    source_id: uuid.UUID,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessDataSourceResponse:
    try:
        return business_library.set_source_paused(
            db, source_id=source_id, paused=True, actor_user_id=admin.user.id
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.post(
    "/sources/{source_id}/resume",
    response_model=BusinessDataSourceResponse,
    summary="Resume synchronisation for a source",
)
def resume_source(
    source_id: uuid.UUID,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessDataSourceResponse:
    try:
        return business_library.set_source_paused(
            db, source_id=source_id, paused=False, actor_user_id=admin.user.id
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.post(
    "/sources/{source_id}/sync",
    response_model=BusinessDataSourceSyncRunResponse,
    summary="Request a manual source synchronisation",
)
def sync_source(
    source_id: uuid.UUID,
    admin: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> BusinessDataSourceSyncRunResponse:
    try:
        return business_library.request_source_sync(
            db, source_id=source_id, actor_user_id=admin.user.id
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.get(
    "/sync-runs",
    response_model=list[BusinessDataSourceSyncRunResponse],
    summary="List source synchronisation history",
)
def list_sync_runs(
    source_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    _: PlatformAdminPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> list[BusinessDataSourceSyncRunResponse]:
    return business_library.list_sync_runs(db, source_id=source_id, limit=limit)


