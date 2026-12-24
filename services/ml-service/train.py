"""Train a tea leaf classifier (transfer learning) — local run only.

Refuses to run without a real dataset arranged as
<data-dir>/<class_name>/*.jpg|png|webp (see datasets/leaf-disease/README.md).
Nothing here fabricates data or metrics: reports are written only from an
actual training + held-out test evaluation run.

Example:
  pip install -r requirements.txt -r requirements-ml.txt
  python train.py --data-dir ../../datasets/leaf-disease/data \
      --arch mobilenet_v3_small --epochs 15 --seed 42
Compare with: --arch efficientnet_b0 (same split/seed for a fair comparison)
"""
from __future__ import annotations

import argparse
import json
import random
import time
from pathlib import Path

from common import (class_counts, classification_metrics, discover_dataset,
                    stratified_split, write_reports)

HERE = Path(__file__).resolve().parent


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data-dir", required=True,
                   help="Dataset root with one folder per class")
    p.add_argument("--arch", default="mobilenet_v3_small",
                   choices=["mobilenet_v3_small", "efficientnet_b0"],
                   help="Baseline MobileNetV3 vs comparison EfficientNet")
    p.add_argument("--epochs", type=int, default=15)
    p.add_argument("--batch-size", type=int, default=32)
    p.add_argument("--learning-rate", type=float, default=1e-3)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--output", default=str(HERE / "models" / "tea_leaf_model.pt"))
    p.add_argument("--reports-dir", default=str(HERE / "reports"))
    p.add_argument("--model-version", default="0.1.0-experimental")
    p.add_argument("--freeze-backbone", action="store_true",
                   help="Train only the classifier head (fast on CPU)")
    p.add_argument("--image-size", type=int, default=224)
    p.add_argument("--dataset-source", default="",
                   help="Dataset name/DOI/licence recorded in the report")
    return p.parse_args()


def main() -> None:
    args = parse_args()
    classes = discover_dataset(Path(args.data_dir))  # exits clearly if absent
    labels = sorted(classes)
    print("Dataset:", json.dumps(class_counts(classes)))
    train_items, val_items, test_items = stratified_split(classes, seed=args.seed)
    print(f"Split (seed={args.seed}): train={len(train_items)} "
          f"val={len(val_items)} test={len(test_items)}")
    if not train_items or not test_items:
        raise SystemExit("ERROR: not enough images per class for train/test split.")

    try:
        import torch
        from PIL import Image
        from torch import nn
        from torch.utils.data import DataLoader, Dataset
        from torchvision import models, transforms
    except ImportError as exc:
        raise SystemExit(
            "ERROR: PyTorch/torchvision/Pillow not installed. "
            "Run: pip install -r requirements.txt -r requirements-ml.txt "
            "(CPU wheel is fine locally).") from exc

    random.seed(args.seed)
    torch.manual_seed(args.seed)

    # Augmentation only on train, after the split (no leakage). Mild changes
    # only — symptoms must stay recognisable.
    train_tfm = transforms.Compose([
        transforms.Resize((args.image_size, args.image_size)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomRotation(15),
        transforms.ColorJitter(brightness=0.15, contrast=0.15),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    eval_tfm = transforms.Compose([
        transforms.Resize((args.image_size, args.image_size)), transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    class LeafDataset(Dataset):
        def __init__(self, items, tfm):
            self.items, self.tfm = items, tfm
        def __len__(self):
            return len(self.items)
        def __getitem__(self, i):
            path, label = self.items[i]
            img = Image.open(path).convert("RGB")
            return self.tfm(img), labels.index(label)

    device = "cuda" if torch.cuda.is_available() else "cpu"
    builders = {"mobilenet_v3_small": (models.mobilenet_v3_small,
                                       models.MobileNet_V3_Small_Weights.DEFAULT),
                "efficientnet_b0": (models.efficientnet_b0,
                                    models.EfficientNet_B0_Weights.DEFAULT)}
    builder, weights = builders[args.arch]
    model = builder(weights=weights)
    # Replace the 1000-class ImageNet head with our label count.
    if args.arch == "mobilenet_v3_small":
        in_features = model.classifier[3].in_features
        model.classifier[3] = nn.Linear(in_features, len(labels))
    else:
        in_features = model.classifier[1].in_features
        model.classifier[1] = nn.Linear(in_features, len(labels))
    model = model.to(device)
    if args.freeze_backbone:
        for name, param in model.named_parameters():
            param.requires_grad = name.startswith("classifier")
        print("Backbone frozen; training classifier head only.")
    trainable = [p for p in model.parameters() if p.requires_grad]
    optimiser = torch.optim.AdamW(trainable, lr=args.learning_rate)
    criterion = nn.CrossEntropyLoss()
    train_loader = DataLoader(LeafDataset(train_items, train_tfm),
                              batch_size=args.batch_size, shuffle=True)
    test_loader = DataLoader(LeafDataset(test_items, eval_tfm),
                             batch_size=args.batch_size)

    started = time.time()
    for epoch in range(1, args.epochs + 1):
        model.train()
        running = 0.0
        for x, y in train_loader:
            x, y = x.to(device), y.to(device)
            optimiser.zero_grad()
            loss = criterion(model(x), y)
            loss.backward()
            optimiser.step()
            running += loss.item() * len(x)
        print(f"epoch {epoch}/{args.epochs} train_loss={running/len(train_items):.4f}")

    # Independent held-out test evaluation.
    model.eval()
    y_true, y_pred = [], []
    inference_started = time.time()
    with torch.no_grad():
        for x, y in test_loader:
            preds = model(x.to(device)).argmax(dim=1).cpu().tolist()
            y_pred += [labels[i] for i in preds]
            y_true += [labels[i] for i in y.tolist()]
    inference_s = time.time() - inference_started
    metrics = classification_metrics(y_true, y_pred, labels)
    metrics.update({
        "architecture": args.arch, "model_version": args.model_version,
        "seed": args.seed, "epochs": args.epochs,
        "dataset_counts": class_counts(classes),
        "split": {"train": len(train_items), "val": len(val_items),
                  "test": len(test_items)},
        "training_seconds": round(time.time() - started, 1),
        "test_inference_seconds": round(inference_s, 3),
        "device": device, "freeze_backbone": args.freeze_backbone,
        "image_size": args.image_size, "dataset_source": args.dataset_source,
        "limitations": [
            "Experimental model. Not validated on Nepal field photographs "
            "unless the training data was collected in Nepal.",
            "Screening only — not a definitive diagnosis.",
        ],
    })
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"state_dict": model.state_dict(), "architecture": args.arch,
                "labels": labels, "model_version": args.model_version}, output)
    metrics["model_size_bytes"] = output.stat().st_size
    json_path, csv_path = write_reports(
        metrics, Path(args.reports_dir), f"training_{args.arch}")
    print(f"Saved model: {output} ({metrics['model_size_bytes']} bytes)")
    print(f"Test accuracy={metrics['accuracy']} macro F1={metrics['macro_average'].get('f1')}")
    print(f"Reports: {json_path}, {csv_path}")


if __name__ == "__main__":
    main()
