# Chiya Sathi ML Service (experimental)

Tea leaf disease **screening** service. Local run only — no cloud, no
app-store deployment. **No trained model is bundled**, so by default the
service honestly returns `model_not_configured` and generates no prediction.

## Run locally

```bash
cd services/ml-service
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8001
```

Endpoints:

- `GET /health` → service status, whether a model is configured.
- `GET /model-info` → architecture, confidence threshold, experimental flag.
- `POST /predict` (multipart field `image`, JPEG/PNG/WebP, max 10 MB):
  - No model configured →
    `{"status":"model_not_configured","predicted_label":null,"confidence":null,"model_version":null,"message_key":"scan.pending_model", ...}`
  - Invalid/oversized image → 415/413/422 with a `message_key` for i18n.
  - Model configured → top prediction + top-3, `status:"uncertain"` below
    the confidence threshold (default 0.60, env `CONFIDENCE_THRESHOLD`),
    always with screening-only limitations.

## Train a real model (optional, needs a dataset + ML deps)

1. Download a verified dataset — see `../../datasets/leaf-disease/README.md`.
   Check its licence yourself before use; do not commit images to git.
2. Arrange as `datasets/leaf-disease/data/<class_name>/*.jpg`.
3. Install ML deps (CPU build is fine locally):
   `pip install -r requirements-ml.txt`
4. Train baseline and comparison with the same seed/split:
   ```bash
   python train.py --data-dir ../../datasets/leaf-disease/data --arch mobilenet_v3_small --epochs 15 --seed 42
   python train.py --data-dir ../../datasets/leaf-disease/data --arch efficientnet_b0 --epochs 15 --seed 42 --output models/tea_leaf_efficientnet.pt
   ```
   Both refuse to run without a real dataset. Reports (accuracy, per-class
   and macro precision/recall/F1, confusion matrix, inference time, model
   size) are written to `reports/` from the actual run.
5. Evaluate a checkpoint on labelled data:
   `python evaluate.py --data-dir ../../datasets/leaf-disease/data --model models/tea_leaf_model.pt`
6. Serve it: `MODEL_PATH=models/tea_leaf_model.pt MODEL_VERSION=0.1.0-experimental uvicorn main:app --port 8001`

## Honest limitations

- The inference code path (PyTorch/torchvision) is **untested until a real
  trained checkpoint exists** — it is written to the checkpoint format
  `train.py` saves, but no model has been trained in this repo yet.
- Open datasets are mostly from Bangladesh/Assam, not Nepal. Performance on
  Nepal field photographs is **unknown** until validated on locally
  collected, expert-labelled images (Ilam/Jhapa/Panchthar).
- Blister blight is not covered by the main open datasets — see
  `../../docs/ai-research/disease-research.md`.
- Output is screening only, never a definitive diagnosis, and never
  includes pesticide dosages. Low-confidence results require expert review.

## Trained experimental model (23 Dec 2026)

`models/tea_leaf_model.pt` (6.0 MB) is a real trained checkpoint:
MobileNetV3-Small ImageNet backbone (frozen) + logistic-regression head,
trained with `train_features.py` on Project-AgML/tea_leaf_disease_classification
(Hugging Face mirror of Kaggle saikatdatta1994/tea-leaf-disease), **CC BY-NC 4.0**
(non-commercial use only), 5,867 images, 6 classes
(algal_spot, brown_blight, gray_blight, healthy, helopeltis, red_spot).
Stratified split seed 42: train 4,107 / val 880 / test 880.
Held-out test: **accuracy 0.958, macro F1 0.9571** — see
`reports/training_mobilenet_v3_small.json` + confusion matrix CSV.
Caveat: exactly 1,000 images in most classes suggests augmentation, so
near-duplicates may leak across the random split and inflate accuracy;
Nepal field performance is unvalidated. Screening only, uncertain below
0.60 confidence. Inference needs `requirements-ml.txt` (torch/torchvision CPU).
The service auto-loads this checkpoint if present; set `MODEL_PATH=""` is not
needed — remove/rename the file to return to model_not_configured honesty.
