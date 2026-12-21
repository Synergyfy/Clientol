"""Workspace-scoped acquisition workflow endpoints.

Workflows are only a configuration/planning/orchestration layer. Every action
is executed by the shared workflow engine, which reuses existing internal
services and records durable audit/state.
"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.models.enums import WorkflowExecutionStatus, WorkflowStatus
from app.models.workflow import (
    WorkflowExecution,
    WorkflowStep,
    WorkflowStepExecution,
    WorkspaceWorkflow,
)
from app.schemas.workflow import (
    WorkflowActionRequest,
    WorkflowCreate,
    WorkflowExecutionResponse,
    WorkflowExecutionStatusResponse,
    WorkflowPlanResponse,
    WorkflowPlanRequest,
    WorkflowPlanReviewRequest,
    WorkflowResponse,
    WorkflowRevisionResponse,
    WorkflowStepExecutionResponse,
    
    WorkflowTemplateResponse,
    WorkflowTriggerRequest,
    WorkflowUpdate,
)
from app.services import workflow_ai, workflow_engine, workflow_triggers, workflows
from app.services.errors import (
    ServiceError,
    WorkflowAIUnavailable,
    WorkflowLimitError,
    WorkflowStateError,
    WorkflowValidationError,
)
from app.services.workflow_templates import (
    list_workflow_templates,
    workflow_template_payload,
)

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["workflows"])


def _workflow_error(exc: Exception) -> HTTPException:
    if isinstance(exc, WorkflowValidationError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "workflow_validation_error", "message": str(exc)},
        )
    if isinstance(exc, WorkflowAIUnavailable):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "workflow_ai_unavailable", "message": str(exc)},
        )
    if isinstance(exc, (WorkflowStateError, WorkflowLimitError)):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "workflow_state_conflict", "message": str(exc)},
        )
    if isinstance(exc, ServiceError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "workflow_conflict", "message": str(exc)},
        )
    if isinstance(exc, ValueError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "validation_error", "message": str(exc)},
        )
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={"code": "workflow_conflict", "message": "The workflow request conflicts with current state."},
    )


def _get_workflow_or_404(
    db: Session, *, workspace_id: uuid.UUID, workflow_id: uuid.UUID
) -> WorkspaceWorkflow:
    workflow = workflows.get_workflow(
        db, workspace_id=workspace_id, workflow_id=workflow_id
    )
    if workflow is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workflow not found",
        )
    return workflow


def _get_execution_or_404(
    db: Session, *, workspace_id: uuid.UUID, execution_id: uuid.UUID
) -> WorkflowExecution:
    execution = db.scalar(
        select(WorkflowExecution).where(
            WorkflowExecution.id == execution_id,
            WorkflowExecution.workspace_id == workspace_id,
        )
    )
    if execution is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workflow execution not found",
        )
    return execution


def _workflow_steps(db: Session, workflow: WorkspaceWorkflow) -> list[WorkflowStep]:
    return list(
        db.scalars(
            select(WorkflowStep)
            .where(
                WorkflowStep.workflow_id == workflow.id,
                WorkflowStep.workspace_id == workflow.workspace_id,
            )
            .order_by(WorkflowStep.position.asc())
        ).all()
    )


def _workflow_response(db: Session, workflow: WorkspaceWorkflow) -> WorkflowResponse:
    return WorkflowResponse(
        **{
            **WorkflowResponse.model_validate(workflow).model_dump(),
            "steps": _workflow_steps(db, workflow),
        }
    )


def _execution_response(
    db: Session, execution: WorkflowExecution
) -> WorkflowExecutionResponse:
    steps = list(
        db.scalars(
            select(WorkflowStepExecution)
            .where(
                WorkflowStepExecution.workflow_execution_id == execution.id,
                WorkflowStepExecution.workspace_id == execution.workspace_id,
            )
            .order_by(WorkflowStepExecution.position.asc())
        ).all()
    )
    return WorkflowExecutionResponse(
        **{
            **WorkflowExecutionResponse.model_validate(execution).model_dump(),
            "steps": steps,
        }
    )


@router.get(
    "/workflow-templates",
    response_model=list[WorkflowTemplateResponse],
    summary="List supported acquisition workflow templates",
)
def read_workflow_templates(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
) -> list[WorkflowTemplateResponse]:
    return [
        WorkflowTemplateResponse.model_validate(item)
        for item in list_workflow_templates()
    ]


@router.get(
    "/workflow-templates/{template_id}",
    response_model=WorkflowTemplateResponse,
    summary="Get a workflow template",
)
def read_workflow_template(
    template_id: str,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
) -> WorkflowTemplateResponse:
    try:
        return WorkflowTemplateResponse.model_validate(
            workflow_template_payload(template_id)
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.get(
    "/workflows",
    response_model=list[WorkflowResponse],
    summary="List workspace workflows",
)
def read_workflows(
    response: Response,
    workflow_status: WorkflowStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[WorkflowResponse]:
    items = workflows.list_workflows(
        db,
        workspace_id=access.workspace.id,
        status=workflow_status,
        limit=limit,
        offset=offset,
    )
    total = workflows.count_workflows(
        db,
        workspace_id=access.workspace.id,
        status=workflow_status,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [_workflow_response(db, workflow) for workflow in items]


@router.post(
    "/workflows",
    response_model=WorkflowResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a workflow from a template or validated custom steps",
)
def create_workflow(
    payload: WorkflowCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    try:
        workflow = workflows.create_workflow(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except (WorkflowValidationError, WorkflowLimitError, WorkflowStateError, ValueError) as exc:
        raise _workflow_error(exc) from exc
    return _workflow_response(db, workflow)


@router.get(
    "/workflows/{workflow_id}",
    response_model=WorkflowResponse,
    summary="Get a workspace workflow",
)
def read_workflow(
    workflow_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    return _workflow_response(db, workflow)


@router.patch(
    "/workflows/{workflow_id}",
    response_model=WorkflowResponse,
    summary="Update a workflow and create a new revision when needed",
)
def update_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    try:
        updated = workflows.update_workflow(
            db,
            workflow=workflow,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except (WorkflowValidationError, WorkflowStateError, ValueError) as exc:
        raise _workflow_error(exc) from exc
    return _workflow_response(db, updated)


@router.post(
    "/workflows/{workflow_id}/submit",
    response_model=WorkflowResponse,
    summary="Submit a workflow draft for approval",
)
def submit_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    try:
        updated = workflows.submit_workflow(
            db,
            workflow=workflow,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
            reason=payload.reason,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _workflow_response(db, updated)


@router.post(
    "/workflows/{workflow_id}/approve",
    response_model=WorkflowResponse,
    summary="Approve a workflow revision",
)
def approve_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_APPROVE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    try:
        updated = workflows.approve_workflow(
            db,
            workflow=workflow,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
            comment=payload.reason,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _workflow_response(db, updated)


@router.post(
    "/workflows/{workflow_id}/reject",
    response_model=WorkflowResponse,
    summary="Reject a workflow revision back to draft",
)
def reject_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_APPROVE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    try:
        updated = workflows.reject_workflow(
            db,
            workflow=workflow,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
            comment=payload.reason,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _workflow_response(db, updated)


@router.post(
    "/workflows/{workflow_id}/activate",
    response_model=WorkflowResponse,
    summary="Activate an approved workflow",
)
def activate_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_APPROVE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    try:
        updated = workflows.activate_workflow(
            db,
            workflow=workflow,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _workflow_response(db, updated)


@router.post(
    "/workflows/{workflow_id}/pause",
    response_model=WorkflowResponse,
    summary="Pause an active workflow",
)
def pause_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_APPROVE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    try:
        updated = workflows.pause_workflow(
            db,
            workflow=workflow,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _workflow_response(db, updated)


@router.post(
    "/workflows/{workflow_id}/resume",
    response_model=WorkflowResponse,
    summary="Resume a paused workflow",
)
def resume_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_APPROVE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    try:
        updated = workflows.resume_workflow(
            db,
            workflow=workflow,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _workflow_response(db, updated)


@router.post(
    "/workflows/{workflow_id}/archive",
    response_model=WorkflowResponse,
    summary="Archive a workflow and cancel its non-terminal executions",
)
def archive_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    try:
        updated = workflows.archive_workflow(
            db,
            workflow=workflow,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _workflow_response(db, updated)


@router.get(
    "/workflows/{workflow_id}/revisions",
    response_model=list[WorkflowRevisionResponse],
    summary="List workflow revisions",
)
def read_workflow_revisions(
    workflow_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[WorkflowRevisionResponse]:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    return [
        WorkflowRevisionResponse.model_validate(item)
        for item in workflows.list_revisions(db, workspace_id=access.workspace.id, workflow_id=workflow.id)
    ]


@router.post(
    "/workflows/{workflow_id}/execute",
    response_model=WorkflowExecutionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Start a manual workflow execution",
)
def execute_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowTriggerRequest = WorkflowTriggerRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_EXECUTE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowExecutionResponse:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    try:
        execution = workflow_engine.start_execution(
            db,
            workflow=workflow,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
        processed = workflow_engine.process_execution(
            db,
            execution=execution,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
        if processed is not None:
            execution = processed
    except (WorkflowValidationError, WorkflowStateError, WorkflowLimitError, ValueError) as exc:
        raise _workflow_error(exc) from exc
    return _execution_response(db, execution)


@router.post(
    "/workflows/{workflow_id}/trigger",
    response_model=list[WorkflowExecutionResponse],
    summary="Evaluate a supported trigger for a workflow",
)
def trigger_workflow(
    workflow_id: uuid.UUID,
    trigger_type: str = Query(..., min_length=1, max_length=100),
    payload: WorkflowTriggerRequest = WorkflowTriggerRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_EXECUTE)
    ),
    db: Session = Depends(get_db),
) -> list[WorkflowExecutionResponse]:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    if trigger_type != workflow.trigger_type.value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "code": "workflow_validation_error",
                "message": "trigger_type does not match the workflow trigger.",
            },
        )
    try:
        if workflow.trigger_type.value == "manual":
            executions = [
                workflow_engine.start_execution(
                    db,
                    workflow=workflow,
                    payload=payload,
                    actor_user_id=access.membership.user_id,
                    actor_membership_id=access.membership.id,
                )
            ]
        else:
            executions = workflow_triggers.dispatch_trigger(
                db,
                workspace_id=access.workspace.id,
                trigger_type=trigger_type,
                trigger_payload=payload.trigger_payload,
                actor_user_id=access.membership.user_id,
                actor_membership_id=access.membership.id,
                idempotency_key=payload.idempotency_key,
            )
            executions = [item for item in executions if item.workflow_id == workflow.id]
        processed_items = []
        for execution in executions:
            processed = workflow_engine.process_execution(
                db,
                execution=execution,
                actor_user_id=access.membership.user_id,
                actor_membership_id=access.membership.id,
            )
            processed_items.append(processed or execution)
        executions = processed_items
    except (WorkflowValidationError, WorkflowStateError, WorkflowLimitError, ValueError) as exc:
        raise _workflow_error(exc) from exc
    return [_execution_response(db, item) for item in executions]


@router.get(
    "/workflows/{workflow_id}/executions",
    response_model=list[WorkflowExecutionResponse],
    summary="List workflow executions",
)
def read_workflow_executions(
    workflow_id: uuid.UUID,
    response: Response,
    execution_status: WorkflowExecutionStatus | None = Query(
        default=None, alias="status"
    ),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[WorkflowExecutionResponse]:
    workflow = _get_workflow_or_404(
        db, workspace_id=access.workspace.id, workflow_id=workflow_id
    )
    statement = select(WorkflowExecution).where(
        WorkflowExecution.workspace_id == access.workspace.id,
        WorkflowExecution.workflow_id == workflow.id,
    )
    count_statement = select(func.count()).select_from(WorkflowExecution).where(
        WorkflowExecution.workspace_id == access.workspace.id,
        WorkflowExecution.workflow_id == workflow.id,
    )
    if execution_status is not None:
        statement = statement.where(WorkflowExecution.status == execution_status)
        count_statement = count_statement.where(
            WorkflowExecution.status == execution_status
        )
    total = int(db.scalar(count_statement) or 0)
    items = list(
        db.scalars(
            statement.order_by(WorkflowExecution.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [_execution_response(db, item) for item in items]


@router.get(
    "/workflow-executions/{execution_id}",
    response_model=WorkflowExecutionResponse,
    summary="Get a workflow execution",
)
def read_workflow_execution(
    execution_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
    db: Session = Depends(get_db),
) -> WorkflowExecutionResponse:
    execution = _get_execution_or_404(
        db, workspace_id=access.workspace.id, execution_id=execution_id
    )
    return _execution_response(db, execution)


@router.get(
    "/workflow-executions/{execution_id}/status",
    response_model=WorkflowExecutionStatusResponse,
    summary="Get workflow execution status and progress",
)
def read_workflow_execution_status(
    execution_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
    db: Session = Depends(get_db),
) -> WorkflowExecutionStatusResponse:
    execution = _get_execution_or_404(
        db, workspace_id=access.workspace.id, execution_id=execution_id
    )
    steps = list(
        db.scalars(
            select(WorkflowStepExecution)
            .where(WorkflowStepExecution.workflow_execution_id == execution.id)
            .order_by(WorkflowStepExecution.position.asc())
        ).all()
    )
    total = len(steps)
    completed = sum(1 for step in steps if step.status.value == "completed")
    blocked_steps = [
        step
        for step in steps
        if step.status.value in {"blocked", "failed", "needs_review"}
    ]
    blocked_reason = blocked_steps[-1].reason if blocked_steps else execution.failure_reason
    return WorkflowExecutionStatusResponse(
        id=execution.id,
        workflow_id=execution.workflow_id,
        status=execution.status,
        current_step_position=execution.current_step_position,
        completed_steps=completed,
        total_steps=total,
        blocked_reason=blocked_reason,
        next_retry_at=execution.next_retry_at,
        started_at=execution.started_at,
        completed_at=execution.completed_at,
        updated_at=execution.updated_at,
    )


@router.get(
    "/workflow-executions/{execution_id}/steps",
    response_model=list[WorkflowStepExecutionResponse],
    summary="List workflow step executions",
)
def read_workflow_execution_steps(
    execution_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[WorkflowStepExecutionResponse]:
    execution = _get_execution_or_404(
        db, workspace_id=access.workspace.id, execution_id=execution_id
    )
    return list(
        db.scalars(
            select(WorkflowStepExecution)
            .where(
                WorkflowStepExecution.workflow_execution_id == execution.id,
                WorkflowStepExecution.workspace_id == access.workspace.id,
            )
            .order_by(WorkflowStepExecution.position.asc())
        ).all()
    )


@router.post(
    "/workflow-executions/{execution_id}/pause",
    response_model=WorkflowExecutionResponse,
    summary="Pause a workflow execution",
)
def pause_workflow_execution(
    execution_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_EXECUTE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowExecutionResponse:
    execution = _get_execution_or_404(
        db, workspace_id=access.workspace.id, execution_id=execution_id
    )
    try:
        updated = workflow_engine.pause_execution(
            db,
            execution=execution,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
            reason=payload.reason,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _execution_response(db, updated)


@router.post(
    "/workflow-executions/{execution_id}/resume",
    response_model=WorkflowExecutionResponse,
    summary="Resume a paused workflow execution",
)
def resume_workflow_execution(
    execution_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_EXECUTE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowExecutionResponse:
    execution = _get_execution_or_404(
        db, workspace_id=access.workspace.id, execution_id=execution_id
    )
    try:
        updated = workflow_engine.resume_execution(
            db,
            execution=execution,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _execution_response(db, updated)


@router.post(
    "/workflow-executions/{execution_id}/cancel",
    response_model=WorkflowExecutionResponse,
    summary="Cancel a workflow execution",
)
def cancel_workflow_execution(
    execution_id: uuid.UUID,
    payload: WorkflowActionRequest = WorkflowActionRequest(),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_EXECUTE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowExecutionResponse:
    execution = _get_execution_or_404(
        db, workspace_id=access.workspace.id, execution_id=execution_id
    )
    try:
        updated = workflow_engine.cancel_execution(
            db,
            execution=execution,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
            reason=payload.reason,
        )
    except WorkflowStateError as exc:
        raise _workflow_error(exc) from exc
    return _execution_response(db, updated)


@router.post(
    "/workflow-plans/propose",
    response_model=WorkflowPlanResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate an AI-assisted workflow plan proposal",
)
def propose_workflow_plan(
    payload: WorkflowPlanRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowPlanResponse:
    try:
        proposal = workflow_ai.propose_plan(
            db,
            workspace_id=access.workspace.id,
            objective=payload.objective,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except (WorkflowAIUnavailable, WorkflowValidationError, WorkflowStateError, ValueError) as exc:
        raise _workflow_error(exc) from exc
    return WorkflowPlanResponse.model_validate(proposal)


@router.get(
    "/workflow-plans",
    response_model=list[WorkflowPlanResponse],
    summary="List AI-assisted workflow plan proposals",
)
def read_workflow_plans(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[WorkflowPlanResponse]:
    return [
        WorkflowPlanResponse.model_validate(item)
        for item in workflows.list_plan_proposals(db, workspace_id=access.workspace.id)
    ]


@router.get(
    "/workflow-plans/{proposal_id}",
    response_model=WorkflowPlanResponse,
    summary="Get an AI-assisted workflow plan proposal",
)
def read_workflow_plan(
    proposal_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_READ)
    ),
    db: Session = Depends(get_db),
) -> WorkflowPlanResponse:
    proposal = workflows.get_plan_proposal(
        db, workspace_id=access.workspace.id, plan_id=proposal_id
    )
    if proposal is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workflow plan proposal not found",
        )
    return WorkflowPlanResponse.model_validate(proposal)


@router.post(
    "/workflow-plans/{proposal_id}/review",
    response_model=WorkflowPlanResponse,
    summary="Approve or reject an AI-assisted workflow plan proposal",
)
def review_workflow_plan(
    proposal_id: uuid.UUID,
    payload: WorkflowPlanReviewRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKFLOWS_APPROVE)
    ),
    db: Session = Depends(get_db),
) -> WorkflowPlanResponse:
    proposal = workflows.get_plan_proposal(
        db, workspace_id=access.workspace.id, plan_id=proposal_id
    )
    if proposal is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workflow plan proposal not found",
        )
    try:
        reviewed = workflows.review_plan_proposal(
            db,
            plan=proposal,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except (WorkflowStateError, WorkflowValidationError, ValueError) as exc:
        raise _workflow_error(exc) from exc
    return WorkflowPlanResponse.model_validate(reviewed)
