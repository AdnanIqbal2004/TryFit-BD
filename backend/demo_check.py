"""Exercise the real CatVTON engine through FastAPI in an interactive GPU session."""

import argparse
from io import BytesIO
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from fastapi.testclient import TestClient
from PIL import Image

SOURCE_REVISION = "24a6952918a8c6168b89ae32ad61e7e447e3987b"
EXAMPLES = Path("resource/demo/example")


def sample_bytes(source: Path, folder: Path, index: int = 0) -> bytes:
    from huggingface_hub import hf_hub_download

    paths = sorted(
        path for path in (source / folder).iterdir()
        if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
    )
    path = hf_hub_download(
        repo_id="zhengchong/CatVTON",
        repo_type="space",
        revision=SOURCE_REVISION,
        filename=paths[index].relative_to(source).as_posix(),
    )
    with Image.open(path) as image, BytesIO() as buffer:
        image.convert("RGB").save(buffer, format="JPEG", quality=95)
        return buffer.getvalue()


def run_case(client: TestClient, source: Path, poses: str, garment_index: int, output: Path) -> None:
    person = sample_bytes(source, EXAMPLES / "person" / poses)
    garment = sample_bytes(source, EXAMPLES / "condition" / "upper", garment_index)
    run_upload(client, ("person.jpg", person), ("garment.jpg", garment), output)


def run_upload(client: TestClient, person: tuple, garment: tuple, output: Path) -> None:
    created = client.post(
        "/api/jobs",
        data={"consent": "true", "category": "upper"},
        files={
            "person_image": person,
            "garment_image": garment,
        },
    )
    created.raise_for_status()
    endpoint = "/api/jobs/" + created.json()["job_id"]

    try:
        deadline = monotonic() + 600
        while monotonic() < deadline:
            response = client.get(endpoint)
            response.raise_for_status()
            job = response.json()
            if job["status"] == "failed":
                raise RuntimeError(job["error_message"])
            if job["status"] == "done":
                result = client.get(endpoint + "/result")
                result.raise_for_status()
                if result.headers["content-type"] != "image/png":
                    raise RuntimeError("Expected a PNG result.")
                with Image.open(BytesIO(result.content)) as image:
                    image.verify()
                output.write_bytes(result.content)
                print(f"{output}: API generation passed ({job['processing_seconds']:.1f}s)")
                break
            sleep(1)
        else:
            raise TimeoutError("CatVTON job exceeded 10 minutes.")
    finally:
        client.delete(endpoint).raise_for_status()

    if client.get(endpoint + "/result").status_code != 404:
        raise RuntimeError("Deleted result is still accessible.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_dir", type=Path, help="Pinned CatVTON Space source checkout")
    parser.add_argument("output_dir", type=Path, help="Directory for permitted demo sample results")
    inputs = parser.add_mutually_exclusive_group()
    inputs.add_argument("--two-samples", action="store_true")
    inputs.add_argument("--photos", nargs=2, type=Path, metavar=("PERSON", "GARMENT"),
                        help="Use two local JPG or PNG images you have permission to process")
    args = parser.parse_args()
    if args.photos:
        for photo in args.photos:
            if not photo.is_file():
                parser.error(f"Image file does not exist: {photo}")
    source = args.source_dir.resolve()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    os.environ["TRYFIT_CATVTON_SOURCE"] = str(source)
    with TemporaryDirectory(prefix="tryfit-demo-") as storage:
        os.environ["TRYFIT_STORAGE_DIR"] = storage
        os.environ["TRYFIT_DATABASE_URL"] = f"sqlite:///{(Path(storage) / 'demo.db').as_posix()}"
        from app.core.security import hash_password, new_token
        from app.main import app

        with TestClient(app, base_url="https://testserver") as client:
            store = app.state.saas_store
            credentials = {"email": "colab-demo@example.test", "password": new_token()}
            user, _ = store.create_account(
                full_name="TryFit Colab Demo",
                business_name="Personal fitting room",
                email=credentials["email"],
                password_hash=hash_password(credentials["password"]),
                kind="customer",
            )
            store.mark_email_verified(user["id"])
            client.post("/api/auth/login", json=credentials).raise_for_status()
            if args.photos:
                person_path, garment_path = args.photos
                output = args.output_dir / "tryfit_custom_preview.png"
                if output.resolve() in {path.resolve() for path in args.photos}:
                    parser.error("Choose an output directory separate from your input photos.")
                with person_path.open("rb") as person, garment_path.open("rb") as garment:
                    run_upload(client, (person_path.name, person), (garment_path.name, garment), output)
                return
            run_case(client, source, "men", 0, args.output_dir / "tryfit_api_preview.png")
            if args.two_samples:
                run_case(client, source, "women", 1, args.output_dir / "tryfit_api_preview_2.png")


if __name__ == "__main__":
    main()
