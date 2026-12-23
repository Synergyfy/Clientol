from fastapi import APIRouter

from app.api import (
    business,
    business_library,
    conversations,
    delivery,
    discovery,
    health,
    intelligence,
    leads,
    mailbox_accounts,
    me,
    opportunities,
    outreach,
    people_discovery,
    predictions,
    sender_accounts,
    workflows,
    workspaces,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(me.router)
api_router.include_router(workspaces.router)
api_router.include_router(business.router)
api_router.include_router(business_library.router)
api_router.include_router(intelligence.router)
api_router.include_router(leads.router)
api_router.include_router(outreach.router)
api_router.include_router(delivery.router)
api_router.include_router(conversations.router)
api_router.include_router(sender_accounts.router)
api_router.include_router(mailbox_accounts.router)
api_router.include_router(discovery.router)
api_router.include_router(people_discovery.router)
api_router.include_router(workflows.router)
api_router.include_router(opportunities.router)
api_router.include_router(predictions.router)
