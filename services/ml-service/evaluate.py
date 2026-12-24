"""Evaluate a trained checkpoint on a labelled folder dataset.

Refuses to run without BOTH a real model file and a real dataset.
Writes reports/evaluation.json + confusion matrix CSV from the actual run.

Example:
  python evaluate.py --data-dir ../../datasets/leaf-disease/data \
      --model models/tea_leaf_model.pt
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

from common import classification_metrics, discover_dataset, write_reports

HERE = Path(__file__).resolve().parent


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data-dir", required=True)
    p.add_argument("--model", required=True, help="Checkpoint from train.py")
    p.add_argument("--reports-dir", default=str(HERE / "reports"))
    p.add_argument("--batch-size", type=int, default=32)
    return p.parse_args()


def main() -> None:
    args = parse_args()
    model_path = Path(args.model)
    if not model_path.is_file():
        raise SystemExit(
            f"ERROR: model file not found: {model_path}. "
            "Train one first with train.py — evaluation without a real "
            "model would fabricate results.")
    classes = discover_dataset(Path(args.data_dir))
    try:
        import torch
        from PIL import Image
        from torch.utils.data import DataLoader, Dataset
        from torchvision import models, transforms
    except ImportError as exc:
        raise SystemExit(
            "ERROR: PyTorch/torchvision/Pillow not installed. "
            "Run: pip install -r requirements.txt -r requirements-ml.txt") from exc

    checkpoint = torch.load(model_path, map_location="cpu", weights_only=False)
    if not (isinstance(checkpoint, dict) and "state_dict" in checkpoint):
        raise SystemExit("ERROR: checkpoint must contain state_dict/labels "
                         "(format saved by train.py).")
    labels = checkpoint["labels"]
    arch = checkpoint.get("architecture", "mobilenet_v3_small")
    builders = {"mobilenet_v3_small": models.mobilenet_v3_small,
                "efficientnet_b0": models.efficientnet_b0}
    if arch not in builders:
        raise SystemExit(f"ERROR: unsupported architecture {arch!r}")
    items = [(p, label) for label in sorted(classes) if label in labels
             for p in classes[label]]
    unknown = sorted(set(classes) - set(labels))
    if unknown:
        print(f"WARNING: dataset classes not in model labels, skipped: {unknown}")
    if not items:
        raise SystemExit("ERROR: no dataset images match the model labels.")

    tfm = transforms.Compose([
        transforms.Resize((224, 224)), transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    class LeafDataset(Dataset):
        def __len__(self):
            return len(items)
        def __getitem__(self, i):
            path, label = items[i]
            return tfm(Image.open(path).convert("RGB")), labels.index(label)

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = builders[arch](weights=None, num_classes=len(labels)).to(device)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    loader = DataLoader(LeafDataset(), batch_size=args.batch_size)
    y_true, y_pred = [], []
    started = time.time()
    with torch.no_grad():
        for x, y in loader:
            y_pred += [labels[i] for i in
                       model(x.to(device)).argmax(dim=1).cpu().tolist()]
            y_true += [labels[i] for i in y.tolist()]
    metrics = classification_metrics(y_true, y_pred, labels)
    metrics.update({"architecture": arch,
                    "model_version": checkpoint.get("model_version"),
                    "model_file": str(model_path),
                    "inference_seconds": round(time.time() - started, 3),
                    "device": device,
                    "note": "Metrics from this executed evaluation run only."})
    json_path, csv_path = write_reports(metrics, Path(args.reports_dir), "evaluation")
    print(f"Accuracy={metrics['accuracy']} macro F1={metrics['macro_average'].get('f1')} "
          f"on {metrics['samples']} images")
    print(f"Reports: {json_path}, {csv_path}")


if __name__ == "__main__":
    main()
