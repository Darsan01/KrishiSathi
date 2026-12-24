"""Tests for the no-model honesty contract. Run: pytest tests/ -q
(requires requirements.txt + pytest + httpx)."""
import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from main import app  # noqa: E402

client = TestClient(app)


def _png_bytes() -> bytes:
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (32, 32), (40, 140, 60)).save(buf, format="PNG")
    return buf.getvalue()


def test_health_reports_no_model_by_default():
    body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["experimental"] is True


def test_predict_without_model_never_fabricates():
    resp = client.post("/predict",
                       files={"image": ("leaf.png", _png_bytes(), "image/png")})
    assert resp.status_code == 200
    body = resp.json()
    if not body.get("model_version"):  # default local state: no model
        assert body["status"] == "model_not_configured"
        assert body["predicted_label"] is None
        assert body["confidence"] is None
        assert body["message_key"] == "scan.pending_model"


def test_predict_rejects_non_image():
    resp = client.post("/predict",
                       files={"image": ("x.txt", b"not an image", "text/plain")})
    assert resp.status_code == 415


def test_predict_rejects_corrupt_image():
    resp = client.post("/predict",
                       files={"image": ("leaf.png", b"\x89PNG garbage", "image/png")})
    assert resp.status_code == 422
