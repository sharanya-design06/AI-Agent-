from fastapi import APIRouter

from app.api import admin, assistant, auth, chat, counsellor, features, health, me, privacy, voice

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(me.router)
api_router.include_router(admin.router)
api_router.include_router(chat.router)
api_router.include_router(features.mood_router)
api_router.include_router(features.journal_router)
api_router.include_router(features.exercise_router)
api_router.include_router(features.coping_router)
api_router.include_router(features.sharing_router)
api_router.include_router(counsellor.router)
api_router.include_router(assistant.router)
api_router.include_router(voice.router)
api_router.include_router(privacy.consents_router)
api_router.include_router(privacy.memory_router)
api_router.include_router(privacy.trusted_router)
