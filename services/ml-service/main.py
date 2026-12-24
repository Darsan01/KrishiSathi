"""Chiya Sathi ML service — tea leaf disease screening (experimental).

Honesty contract:
- With no trained model file configured, /predict returns
  status="model_not_configured" and NO prediction. It never invents one.
- With MODEL_PATH pointing at a real checkpoint produced by train.py,
  inference runs through PyTorch/torchvision (optional dependency).
  Trained 2026-12-23 on the CC BY-NC 4.0 tea_leaf_disease_classification
  dataset (see reports/); experimental, not Nepal-validated.
  see README.md.
- Results are screening only, never a definitive diagnosis. Low-confidence
  results are returned as status="uncertain" / requires expert review.
"""
from __future__ import annotations

import io
import json
import os
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import JSONResponse

MAX_IMAGE_BYTES = int(os.getenv("MAX_IMAGE_BYTES", str(10 * 1024 * 1024)))
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
CONFIDENCE_THRESHOLD = float(os.getenv("CONFIDENCE_THRESHOLD", "0.60"))
_DEFAULT_MODEL = Path(__file__).resolve().parent / "models" / "tea_leaf_model.pt"
MODEL_PATH = os.getenv("MODEL_PATH", "").strip() or (
    str(_DEFAULT_MODEL) if _DEFAULT_MODEL.is_file() else "")
MODEL_VERSION = os.getenv("MODEL_VERSION", "").strip() or "0.1.0-experimental"
MODEL_ARCH = os.getenv("MODEL_ARCH", "mobilenet_v3_small").strip()

app = FastAPI(title="Chiya Sathi ML Service", version="0.1.0")

_model_cache: dict = {}


def model_file() -> Path | None:
    if not MODEL_PATH:
        return None
    p = Path(MODEL_PATH)
    return p if p.is_file() else None


def _validate_image(data: bytes, content_type: str | None) -> dict:
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(415, detail={"error": "unsupported_media_type",
                                         "message_key": "scan.unsupported_image"})
    if len(data) == 0:
        raise HTTPException(422, detail={"error": "empty_image",
                                         "message_key": "scan.empty_image"})
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(413, detail={"error": "image_too_large",
                                         "max_bytes": MAX_IMAGE_BYTES,
                                         "message_key": "scan.image_too_large"})
    info = {"bytes": len(data)}
    try:
        from PIL import Image  # pillow, in requirements.txt
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
        with Image.open(io.BytesIO(data)) as img:
            if img.format not in ALLOWED_FORMATS:
                raise HTTPException(415, detail={"error": "unsupported_image_format",
                                                 "format": img.format,
                                                 "message_key": "scan.unsupported_image"})
            info.update({"format": img.format, "width": img.width, "height": img.height})
    except HTTPException:
        raise
    except ImportError:
        # Pillow unavailable: fall back to magic-byte sniffing only.
        magic_ok = data[:3] == b"\xff\xd8\xff" or data[:8] == b"\x89PNG\r\n\x1a\n" \
            or data[:4] == b"RIFF"
        if not magic_ok:
            raise HTTPException(422, detail={"error": "invalid_image",
                                             "message_key": "scan.invalid_image"})
        info["format"] = "unknown_pillow_unavailable"
    except Exception:
        raise HTTPException(422, detail={"error": "invalid_image",
                                         "message_key": "scan.invalid_image"})
    return info


def _load_model(path: Path):
    """Load a checkpoint saved by train.py. Optional torch dependency.

    Checkpoint format: {"state_dict": ..., "architecture": str,
    "labels": [str, ...], "model_version": str}. A bare state_dict is
    also accepted, using MODEL_ARCH and labels from LABELS_PATH JSON.
    """

    if "model" in _model_cache:
        return _model_cache["model"], _model_cache["labels"], _model_cache["version"]
    try:
        import torch
        from torchvision import models as tv_models
    except ImportError as exc:
        raise HTTPException(503, detail={"error": "ml_dependencies_not_installed",
                                         "message": "Install requirements-ml.txt to run inference.",
                                         "message_key": "scan.model_unavailable"}) from exc
    checkpoint = torch.load(path, map_location="cpu", weights_only=False)
    if isinstance(checkpoint, dict) and "state_dict" in checkpoint:
        state_dict = checkpoint["state_dict"]
        arch = checkpoint.get("architecture", MODEL_ARCH)
        labels = checkpoint.get("labels") or []
        version = checkpoint.get("model_version") or MODEL_VERSION
    else:
        state_dict, arch, labels, version = checkpoint, MODEL_ARCH, [], MODEL_VERSION
    if not labels:
        labels_path = os.getenv("LABELS_PATH", "").strip()
        if labels_path and Path(labels_path).is_file():
            labels = json.loads(Path(labels_path).read_text())
    if not labels:
        raise HTTPException(503, detail={"error": "model_labels_missing",
                                         "message_key": "scan.model_unavailable"})
    builders = {
        "mobilenet_v3_small": tv_models.mobilenet_v3_small,
        "efficientnet_b0": tv_models.efficientnet_b0,
    }
    if arch not in builders:
        raise HTTPException(503, detail={"error": "unsupported_architecture",
                                         "architecture": arch,
                                         "message_key": "scan.model_unavailable"})
    model = builders[arch](weights=None, num_classes=len(labels))
    model.load_state_dict(state_dict)
    model.eval()
    _model_cache.update({"model": model, "labels": labels, "version": version})
    return model, labels, version


def _run_inference(path: Path, data: bytes) -> dict:
    import torch
    from PIL import Image
    from torchvision import transforms

    model, labels, version = _load_model(path)
    img = Image.open(io.BytesIO(data)).convert("RGB")
    tfm = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406],
                             std=[0.229, 0.224, 0.225]),
    ])
    with torch.no_grad():
        probs = torch.softmax(model(tfm(img).unsqueeze(0)), dim=1)[0]
    confidence, idx = float(probs.max()), int(probs.argmax())
    top = sorted(
        ({"label": labels[i], "confidence": round(float(probs[i]), 4)}
         for i in range(len(labels))),
        key=lambda x: -x["confidence"])[:3]
    uncertain = confidence < CONFIDENCE_THRESHOLD
    return {
        "status": "uncertain" if uncertain else "completed",
        "predicted_label": labels[idx],
        "confidence": round(confidence, 4),
        "model_version": version,
        "message_key": "scan.uncertain_result" if uncertain else "scan.result",
        "top_predictions": top,
        "experimental": True,
        "limitations": [
            "AI screening only — not a definitive diagnosis.",
            "Confirm serious, unusual or spreading cases with a qualified agricultural professional.",
            "Model performance on Nepal field photographs must be validated separately.",
        ],
    }


@app.get("/health")
def health() -> dict:
    mf = model_file()
    return {"status": "ok", "service": "chiya-sathi-ml",
            "model_configured": mf is not None,
            "model_version": MODEL_VERSION if mf else None,
            "experimental": True}


@app.get("/model-info")
def model_info() -> dict:
    mf = model_file()
    return {"model_configured": mf is not None,
            "model_path_set": bool(MODEL_PATH),
            "model_version": MODEL_VERSION if mf else None,
            "architecture": MODEL_ARCH,
            "confidence_threshold": CONFIDENCE_THRESHOLD,
            "experimental": True,
            "note": "No prediction is generated until a trained, evaluated model file is configured."}


@app.post("/predict")
async def predict(image: UploadFile = File(...)) -> JSONResponse:
    data = await image.read()
    info = _validate_image(data, image.content_type)
    mf = model_file()
    if mf is None:
        return JSONResponse({
            "status": "model_not_configured",
            "predicted_label": None,
            "confidence": None,
            "model_version": None,
            "message_key": "scan.pending_model",
            "experimental": True,
            "image": info,
            "limitations": [
                "Image received and validated, but no trained AI model is connected yet.",
                "No prediction was generated. This is not a diagnosis.",
            ],
        })
    result = _run_inference(mf, data)
    result["image"] = info
    return JSONResponse(result)
