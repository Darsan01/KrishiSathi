"""Train classifier head on frozen MobileNetV3-Small features (CPU-feasible).

Stratified split BEFORE any augmentation (none used here, so no leakage).
Features = pooled backbone -> classifier[0] Linear -> Hardswish (1024-d),
extracted once per image; a multinomial logistic regression is fitted on
train features, selected/checked on val, and evaluated once on the held-out
test split. The LR weights are written into classifier[3] of a full
MobileNetV3-Small checkpoint so main.py inference works unchanged.
Reports contain only real measured metrics.
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from sklearn.linear_model import LogisticRegression
from torch import nn
from torchvision import models, transforms

from common import (class_counts, classification_metrics, discover_dataset,
                    stratified_split, write_reports)

HERE = Path(__file__).resolve().parent


def parse_args():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data-dir", required=True)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--image-size", type=int, default=224)
    p.add_argument("--batch-size", type=int, default=64)
    p.add_argument("--output", default=str(HERE / "models" / "tea_leaf_model.pt"))
    p.add_argument("--reports-dir", default=str(HERE / "reports"))
    p.add_argument("--model-version", default="0.1.0-experimental")
    p.add_argument("--dataset-source", default="")
    return p.parse_args()


def main() -> None:
    args = parse_args()
    classes = discover_dataset(Path(args.data_dir))
    labels = sorted(classes)
    print("Dataset:", json.dumps(class_counts(classes)), flush=True)
    train_items, val_items, test_items = stratified_split(classes, seed=args.seed)
    print(f"Split seed={args.seed}: train={len(train_items)} val={len(val_items)} "
          f"test={len(test_items)}", flush=True)

    torch.manual_seed(args.seed)
    torch.set_num_threads(4)
    model = models.mobilenet_v3_small(
        weights=models.MobileNet_V3_Small_Weights.DEFAULT)
    model.eval()
    tfm = transforms.Compose([
        transforms.Resize((args.image_size, args.image_size)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    def features(items):
        feats, ys = [], []
        started = time.time()
        with torch.no_grad():
            for i in range(0, len(items), args.batch_size):
                batch = items[i:i + args.batch_size]
                x = torch.stack([tfm(Image.open(p).convert("RGB"))
                                 for p, _ in batch])
                pooled = model.avgpool(model.features(x)).flatten(1)
                feats.append(model.classifier[1](model.classifier[0](pooled)).numpy())
                ys += [labels.index(label) for _, label in batch]
                if (i // args.batch_size) % 20 == 0:
                    print(f"  features {i}/{len(items)} "
                          f"({time.time() - started:.0f}s)", flush=True)
        return np.vstack(feats), np.array(ys)

    started = time.time()
    cache = Path(args.data_dir).parent / "features_cache.npz"
    if cache.is_file():
        z = np.load(cache)
        x_train, y_train = z["x_train"], z["y_train"]
        x_val, y_val = z["x_val"], z["y_val"]
        x_test, y_test = z["x_test"], z["y_test"]
        print(f"Loaded cached features {cache}", flush=True)
    else:
        x_train, y_train = features(train_items)
        x_val, y_val = features(val_items)
        x_test, y_test = features(test_items)
        np.savez_compressed(cache, x_train=x_train, y_train=y_train,
                            x_val=x_val, y_val=y_val,
                            x_test=x_test, y_test=y_test)
    print(f"Feature extraction: {time.time() - started:.0f}s", flush=True)

    clf = LogisticRegression(max_iter=1000, C=1.0)
    clf.fit(x_train, y_train)
    val_pred = clf.predict(x_val)
    val_metrics = classification_metrics(
        [labels[i] for i in y_val], [labels[i] for i in val_pred], labels)
    print(f"Val accuracy={val_metrics['accuracy']}", flush=True)

    inference_started = time.time()
    test_pred = clf.predict(x_test)
    inference_s = time.time() - inference_started
    metrics = classification_metrics(
        [labels[i] for i in y_test], [labels[i] for i in test_pred], labels)
    metrics.update({
        "architecture": "mobilenet_v3_small (frozen ImageNet backbone + "
                        "logistic-regression head)",
        "model_version": args.model_version, "seed": args.seed,
        "image_size": args.image_size, "dataset_source": args.dataset_source,
        "dataset_counts": class_counts(classes),
        "split": {"train": len(train_items), "val": len(val_items),
                  "test": len(test_items)},
        "validation_accuracy": val_metrics["accuracy"],
        "training_seconds": round(time.time() - started, 1),
        "test_inference_seconds": round(inference_s, 3),
        "device": "cpu",
        "limitations": [
            "Experimental screening model; not validated on Nepal field "
            "photographs.",
            "Screening only - not a definitive diagnosis; low-confidence "
            "results require expert review.",
            "Classes are limited to the training dataset labels; diseases "
            "outside it (e.g. blister blight) cannot be detected.",
        ],
    })

    # Write LR weights into a full MobileNetV3-Small checkpoint.
    in_features = model.classifier[3].in_features
    model.classifier[3] = nn.Linear(in_features, len(labels))
    with torch.no_grad():
        # clf.classes_ is sorted label indices 0..n-1 (all classes present).
        order = list(clf.classes_)
        weight = np.zeros((len(labels), in_features), dtype=np.float32)
        bias = np.zeros(len(labels), dtype=np.float32)
        for row, cls_idx in enumerate(order):
            weight[cls_idx] = clf.coef_[row]
            bias[cls_idx] = clf.intercept_[row]
        model.classifier[3].weight.copy_(torch.from_numpy(weight))
        model.classifier[3].bias.copy_(torch.from_numpy(bias))
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"state_dict": model.state_dict(),
                "architecture": "mobilenet_v3_small", "labels": labels,
                "model_version": args.model_version}, output)
    metrics["model_size_bytes"] = output.stat().st_size
    json_path, csv_path = write_reports(
        metrics, Path(args.reports_dir), "training_mobilenet_v3_small")
    print(f"Saved model: {output} ({metrics['model_size_bytes']} bytes)")
    print(f"TEST accuracy={metrics['accuracy']} "
          f"macro F1={metrics['macro_average'].get('f1')}")
    print(f"Reports: {json_path}, {csv_path}")


if __name__ == "__main__":
    main()
