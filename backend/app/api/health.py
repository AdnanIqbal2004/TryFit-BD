"""Basic application liveness endpoint."""

from fastapi import APIRouter, Request

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
def health(request: Request) -> dict:
    engine = request.app.state.tryon_engine
    settings = request.app.state.settings
    model_available = bool(getattr(engine, "model_available", False))
    return {
        "status": "ok",
        "model_configured": settings.catvton_source is not None or model_available,
        "model_available": model_available,
        "model_name": str(getattr(engine, "model_name", "unselected")),
        "device": str(getattr(engine, "runtime", getattr(engine, "device", "unconfigured"))),
        "message": "",
        "upload_limits": {
            "max_bytes": settings.max_upload_bytes,
            "min_width": settings.min_image_width,
            "min_height": settings.min_image_height,
            "max_pixels": settings.max_image_pixels,
        },
    }
