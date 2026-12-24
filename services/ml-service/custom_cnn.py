"""Custom CNN trained from scratch (no pretrained weights) for agricultural
image classification. Compare against MobileNetV3 transfer baseline in
train_features.py using the same held-out split. Requires torch (ml venv)."""
from __future__ import annotations
try:
    import torch
    from torch import nn
except ImportError:  # pragma: no cover
    torch = None

if torch is not None:
    class CustomCNN(nn.Module):
        """3 conv blocks (32/64/128) + global pool + dropout + linear head.
        All parameters trained from random init on owner-licensed data."""
        def __init__(self, num_classes: int, in_channels: int = 3):
            super().__init__()
            def block(a, b):
                return nn.Sequential(nn.Conv2d(a, b, 3, padding=1), nn.BatchNorm2d(b),
                                     nn.ReLU(), nn.MaxPool2d(2))
            self.features = nn.Sequential(block(in_channels, 32), block(32, 64), block(64, 128))
            self.head = nn.Sequential(nn.AdaptiveAvgPool2d(1), nn.Flatten(),
                                      nn.Dropout(0.3), nn.Linear(128, num_classes))
        def forward(self, x):
            return self.head(self.features(x))
else:
    CustomCNN = None

ARCHITECTURE_NOTES = {
    "custom_cnn": "from scratch, all weights trained, no pretrained data",
    "mobilenetv3": "ImageNet-pretrained backbone frozen + trained head (transfer baseline)",
    "logistic_regression": "linear model on image features, interpretable baseline",
}
