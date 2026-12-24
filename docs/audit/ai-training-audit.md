# AI training audit
Existing: train.py/train_features.py, MobileNetV3+logistic head, held-out accuracy 0.958 macro F1 0.957, CC BY-NC non-commercial data, augmented-dataset caveat, no Nepal validation.
Missing: dataset registry/versioning/validation, labelling, task registry, custom CNN from scratch, async training jobs, experiment tracking, evaluation comparison, model registry/approval/deployment/rollback, model cards, licence governance.
GPU availability unknown in this environment; CPU training is the verified path. Large/private datasets must not be committed to Git.
