from fastapi import APIRouter

from app.api import business, health, intelligence, leads, me, workspaces

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(me.router)
api_router.include_router(workspaces.router)
api_router.include_router(business.router)
api_router.include_router(intelligence.router)
api_router.include_router(leads.router)
