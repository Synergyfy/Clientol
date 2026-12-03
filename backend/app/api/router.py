from fastapi import APIRouter

from app.api import business, health, me, workspaces

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(me.router)
api_router.include_router(workspaces.router)
api_router.include_router(business.router)
