"""Vercel ASGI entrypoint adapter exposing the existing Eventra FastAPI app."""

from app.main import app

__all__ = ["app"]
