from fastapi import APIRouter, Depends

from app.auth.dependencies import AuthenticatedPrincipal, get_current_principal
from app.schemas.workspace import MeResponse

router = APIRouter(tags=["identity"])


@router.get(
    "/me",
    response_model=MeResponse,
    summary="Current internal user",
    description="Returns the Clientol user resolved from the validated identity.",
)
def read_me(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> MeResponse:
    return MeResponse.model_validate(principal.user)
