"""HTTP-level tests for consent, image validation, private storage, and deletion."""

from __future__ import annotations

from io import BytesIO
import uuid

from fastapi.testclient import TestClient
from PIL import Image

from app.services.storage import delete_expired_uploads, store_person_image
from tests.conftest import make_image_bytes


def test_health_endpoint(api_client, settings):
    response = api_client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["model_configured"] is False
    assert response.json()["model_available"] is False
    assert response.json()["upload_limits"] == {
        "max_bytes": settings.max_upload_bytes,
        "min_width": settings.min_image_width,
        "min_height": settings.min_image_height,
        "max_pixels": settings.max_image_pixels,
    }


def test_health_distinguishes_configured_model_from_loaded_model(settings, monkeypatch, tmp_path):
    import app.main as main_module

    settings.catvton_source = tmp_path / "catvton"
    monkeypatch.setattr(main_module, "get_settings", lambda: settings)

    with TestClient(main_module.app) as client:
        health = client.get("/api/health").json()
    assert health["model_configured"] is True
    assert health["model_available"] is False


def test_upload_requires_explicit_consent(api_client):
    response = api_client.post(
        "/api/uploads",
        files={"person_image": ("person.jpg", make_image_bytes(), "image/jpeg")},
    )
    assert response.status_code == 400
    assert "Consent is required" in response.json()["detail"]


def test_upload_validates_real_format_and_sanitizes_filename(api_client, settings):
    response = api_client.post(
        "/api/uploads",
        data={"consent": "true"},
        files={"person_image": ("../../private-name.png", make_image_bytes(), "image/png")},
    )
    assert response.status_code == 201
    payload = response.json()
    upload_id = str(uuid.UUID(payload["upload_id"]))
    stored_dir = settings.resolved_storage_dir / upload_id
    assert stored_dir.is_dir()
    assert {path.name for path in stored_dir.iterdir()} == {".created_at", "person.jpg"}
    assert not (settings.resolved_storage_dir / "private-name.png").exists()
    assert payload["status"] == "uploaded"


def test_upload_rejects_unsupported_content(api_client):
    gif_buffer = BytesIO()
    Image.new("RGB", (256, 256), "red").save(gif_buffer, format="GIF")
    response = api_client.post(
        "/api/uploads",
        data={"consent": "true"},
        files={"person_image": ("looks-like-jpeg.jpg", gif_buffer.getvalue(), "image/jpeg")},
    )
    assert response.status_code == 415
    assert "JPG or PNG" in response.json()["detail"]


def test_png_storage_applies_orientation_and_removes_exif(api_client, settings):
    original = Image.new("RGB", (384, 512), "green")
    metadata = Image.Exif()
    metadata[274] = 6
    metadata[315] = "Private camera owner"
    buffer = BytesIO()
    original.save(buffer, format="PNG", exif=metadata)
    response = api_client.post(
        "/api/uploads",
        data={"consent": "true"},
        files={"person_image": ("portrait.png", buffer.getvalue(), "image/png")},
    )
    assert response.status_code == 201
    path = settings.resolved_storage_dir / response.json()["upload_id"] / "person.png"
    with Image.open(path) as stored:
        assert stored.size == (512, 384)
        assert not stored.getexif()


def test_upload_rejects_corrupt_image(api_client):
    response = api_client.post(
        "/api/uploads",
        data={"consent": "true"},
        files={"person_image": ("corrupt.jpg", b"not an image", "image/jpeg")},
    )
    assert response.status_code == 415


def test_transparent_png_uses_white_background(api_client, settings):
    image = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    image.putpixel((100, 100), (10, 40, 70, 255))
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    response = api_client.post(
        "/api/uploads",
        data={"consent": "true"},
        files={"person_image": ("cutout.png", buffer.getvalue(), "image/png")},
    )
    assert response.status_code == 201
    with Image.open(settings.resolved_storage_dir / response.json()["upload_id"] / "person.png") as stored:
        assert stored.getpixel((0, 0)) == (255, 255, 255)
        assert stored.getpixel((100, 100)) == (10, 40, 70)


def test_upload_rejects_file_over_configured_size(api_client, settings):
    settings.max_upload_bytes = 1024
    response = api_client.post(
        "/api/uploads",
        data={"consent": "true"},
        files={"person_image": ("large.jpg", make_image_bytes(), "image/jpeg")},
    )
    assert response.status_code == 413


def test_upload_rejects_tiny_image(api_client):
    response = api_client.post(
        "/api/uploads",
        data={"consent": "true"},
        files={"person_image": ("tiny.jpg", make_image_bytes((32, 32)), "image/jpeg")},
    )
    assert response.status_code == 400
    assert "Minimum dimensions" in response.json()["detail"]


def test_delete_upload_removes_private_files(api_client, settings):
    created = api_client.post(
        "/api/uploads",
        data={"consent": "true"},
        files={"person_image": ("person.jpg", make_image_bytes(), "image/jpeg")},
    )
    upload_id = created.json()["upload_id"]
    stored_dir = settings.resolved_storage_dir / upload_id
    assert stored_dir.exists()

    response = api_client.delete(f"/api/uploads/{upload_id}")
    assert response.status_code == 204
    assert not stored_dir.exists()


def test_delete_does_not_accept_path_traversal(api_client):
    response = api_client.delete("/api/uploads/..%2F..%2Foutside")
    assert response.status_code == 404


def test_expired_uploads_are_removed_by_retention_cleanup(settings):
    image_id, _expires_at = store_person_image(settings, make_image_bytes(), ".jpg")
    directory = settings.resolved_storage_dir / image_id
    marker = directory / ".created_at"
    from datetime import datetime, timedelta, timezone

    marker.write_text((datetime.now(timezone.utc) - timedelta(hours=2)).isoformat(), encoding="ascii")

    assert delete_expired_uploads(settings) == 1
    assert not directory.exists()
