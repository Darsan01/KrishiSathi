"""Shared helpers for train.py / evaluate.py. No torch import at module level
so the guards can run (and fail clearly) on a machine without ML deps."""
from __future__ import annotations

import csv
import json
import random
from collections import defaultdict
from pathlib import Path

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
DEFAULT_LABELS = ["algal_leaf_spot", "brown_blight", "grey_blight",
                  "healthy", "red_leaf_spot", "red_rust",
                  "red_spider_mite", "tea_mosquito_bug"]


def discover_dataset(data_dir: Path) -> dict[str, list[Path]]:
    """Expected layout: data_dir/<class_name>/*.jpg|png|webp"""
    if not data_dir.is_dir():
        raise SystemExit(
            f"ERROR: dataset directory not found: {data_dir}\n"
            "Download a verified dataset first (see datasets/leaf-disease/README.md) "
            "and arrange it as <data-dir>/<class_name>/<image files>. "
            "Refusing to train/evaluate without real data.")
    classes: dict[str, list[Path]] = {}
    for child in sorted(p for p in data_dir.iterdir() if p.is_dir()):
        images = sorted(p for p in child.rglob("*")
                        if p.suffix.lower() in IMAGE_EXTENSIONS)
        if images:
            classes[child.name] = images
    if len(classes) < 2:
        raise SystemExit(
            f"ERROR: need at least 2 class folders with images in {data_dir}, "
            f"found {len(classes)}. See datasets/leaf-disease/README.md for layout.")
    return classes


def stratified_split(classes: dict[str, list[Path]], seed: int = 42,
                     val_frac: float = 0.15, test_frac: float = 0.15):
    """Split per class BEFORE any augmentation, so augmented copies of one
    photo can never leak across train/val/test. Deterministic for a seed."""
    rng = random.Random(seed)
    train, val, test = [], [], []
    for label, images in sorted(classes.items()):
        shuffled = images[:]
        rng.shuffle(shuffled)
        n = len(shuffled)
        n_test = max(1, round(n * test_frac)) if n >= 3 else 0
        n_val = max(1, round(n * val_frac)) if n - n_test >= 3 else 0
        test += [(p, label) for p in shuffled[:n_test]]
        val += [(p, label) for p in shuffled[n_test:n_test + n_val]]
        train += [(p, label) for p in shuffled[n_test + n_val:]]
    rng.shuffle(train); rng.shuffle(val); rng.shuffle(test)
    return train, val, test


def classification_metrics(y_true: list[str], y_pred: list[str],
                           labels: list[str]) -> dict:
    """Accuracy, per-class + macro precision/recall/F1, confusion matrix.
    Pure Python so it runs without scikit-learn; values are identical."""
    total = len(y_true)
    correct = sum(1 for t, p in zip(y_true, y_pred) if t == p)
    confusion = {t: {p: 0 for p in labels} for t in labels}
    for t, p in zip(y_true, y_pred):
        if t in confusion and p in confusion[t]:
            confusion[t][p] += 1
    per_class = {}
    for label in labels:
        tp = confusion[label][label]
        fp = sum(confusion[other][label] for other in labels if other != label)
        fn = sum(confusion[label][other] for other in labels if other != label)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        per_class[label] = {"precision": round(precision, 4),
                            "recall": round(recall, 4),
                            "f1": round(f1, 4),
                            "support": tp + fn}
    macro = {k: round(sum(per_class[l][k] for l in labels) / len(labels), 4)
             for k in ("precision", "recall", "f1")} if labels else {}
    return {"accuracy": round(correct / total, 4) if total else 0.0,
            "samples": total, "per_class": per_class,
            "macro_average": macro, "confusion_matrix": confusion,
            "labels": labels}


def write_reports(metrics: dict, reports_dir: Path, stem: str) -> tuple[Path, Path]:
    reports_dir.mkdir(parents=True, exist_ok=True)
    json_path = reports_dir / f"{stem}.json"
    json_path.write_text(json.dumps(metrics, indent=2))
    csv_path = reports_dir / f"{stem}_confusion_matrix.csv"
    labels = metrics["labels"]
    with csv_path.open("w", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(["true\\predicted", *labels])
        for true_label in labels:
            writer.writerow([true_label,
                             *[metrics["confusion_matrix"][true_label][p]
                               for p in labels]])
    return json_path, csv_path


def class_counts(classes: dict[str, list[Path]]) -> dict[str, int]:
    return {label: len(images) for label, images in sorted(classes.items())}
