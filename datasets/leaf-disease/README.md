# Tea leaf disease datasets — verified open sources

**Do not commit dataset images to git.** Download locally into
`datasets/leaf-disease/data/<class_name>/` (git-ignored), check the licence
yourself at download time, and record what you actually downloaded, when,
and under which licence in your experiment notes.

## Verified datasets

### 1. TeaLeafDiseaseBD (largest, closest class match)
- 13,085 high-resolution smartphone images from 11 tea gardens in Sylhet,
  Sreemangal and Habiganj, Bangladesh.
- 7 classes: Healthy, Brown Blight, Gray Blight, Red Spider (mite),
  Helopeltis (tea mosquito bug), Algal Leaf Spot, Red Rust.
- Labels provided in consultation with agricultural experts and tea
  garden managers; class-wise folders plus metadata files.
- Citation: Munna, Islam, Bari et al., "TeaLeafDiseaseBD: a high-resolution
  annotated smartphone image dataset of healthy and diseased tea leaves
  from Bangladesh", *BMC Research Notes* (2026),
  doi:10.1186/s13104-026-08164-z —
  https://link.springer.com/article/10.1186/s13104-026-08164-z
- Licence: check the repository record at download time; cite the paper.

### 2. Mendeley field dataset (CC BY 4.0)
- 2,500 field-acquired tea-leaf photographs, Chunarughat, Habiganj,
  Bangladesh (Apr–Jun 2025), natural field backgrounds, multiple phones.
- 4 classes: Blight (Brown + Gray combined, 555), Red Rust (620),
  Helopeltis damage (675), Healthy Leaf (650).
- Openly available on Mendeley Data under **CC BY 4.0**,
  doi:10.17632/3x42rbj8yv.1 — https://data.mendeley.com/datasets/3x42rbj8yv/1
- Note: Brown and Gray blight are merged into one class here, so a model
  trained only on this cannot separate them.

### 3. Real-Life Dataset of Tea Plant Leaf Disease Classification
- 967 images, 5 categories: Algal Leaf Spot, Brown Blight, Grey Blight,
  Healthy, Red Leaf Spot. Published under CC BY 4.0.
- https://data.mendeley.com/datasets/rrff4vb35m/2
- Small; useful as a supplement, watch class imbalance and duplicates if
  combined with other sets.

### 4. Assam tea leaf dataset (investigate before use)
- https://data.mendeley.com/datasets/94fzcdz8gz — verify availability,
  licence, labels and collection conditions before any use.

### Related modelling research
- Chowdhury et al., "A curated dataset and lightweight deep learning
  framework for tea leaf disease classification", *PLoS One* 21(5):
  e0349210 (2026) — EfficientNetV2-Small + MobileNetV3-Small hybrid on
  2,000 field images (Blight, Red Rust, Helopeltis, Healthy); authors
  report 96.80% peak accuracy **on their dataset**. That number is their
  result, not ours, and does not transfer automatically to Nepal photos.
  https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0349210

## Download and layout

1. Open the dataset page, read and accept its licence, download the archive.
2. Arrange images by class with snake_case folder names matching the model
   labels, e.g.:
   ```
   datasets/leaf-disease/data/
     brown_blight/  grey_blight/  algal_leaf_spot/  red_rust/
     red_spider_mite/  tea_mosquito_bug/  healthy/
   ```
3. Record: dataset name, version/DOI, licence, download date, image count
   per class, any images removed and why.
4. Train/evaluate with `services/ml-service/train.py` and `evaluate.py`
   (stratified split before augmentation; reports in `reports/`).

## Known gaps and limitations — read before claiming anything

- **Nepal validation gap:** all datasets above are from Bangladesh/Assam.
  Tea varieties, lighting, phones and backgrounds in Ilam/Jhapa/Panchthar
  differ. Accuracy on Nepal field photographs is unknown until a locally
  collected, expert-labelled validation set exists (plan: collaborate with
  the National Tea and Coffee Development Board, NARC, Agriculture and
  Forestry University, local estates/farmers; record location, date,
  variety and expert verification per image, with consent).
- **Blister blight is missing** from these datasets, although it is a major
  tea disease in humid hill conditions. Anthracnose likewise unsupported.
  The app must not claim to detect classes the model never saw; unknown /
  low-confidence handling and expert review cover this gap.
- Combining datasets is not automatically valid: class definitions differ
  (e.g. merged Blight), duplicates may exist across sets, and collection
  conditions vary. Check duplicates and keep source provenance per image.
- Class imbalance must be reported per class (precision/recall/F1), not
  hidden behind overall accuracy.

## Download record (23 Dec 2026)

- Mendeley 10.17632/3x42rbj8yv.1: single archive 3,557,826,095 bytes — over
  the 500 MB cap, not downloaded.
- Mendeley 10.17632/rrff4vb35m.2 (CC BY 4.0 verified via public API):
  "Tea Compressed Dataset.zip" 47,666,799 bytes, but the file-download
  endpoint returned Cloudflare 403 from this environment.
- Downloaded instead: Hugging Face `Project-AgML/tea_leaf_disease_classification`
  parquet (31,879,641 bytes, sha256
  ad72b6e9a2abfb9f157000e3c377162b2a7525e5788d1f57fde066ce627975ba),
  licence **CC BY-NC 4.0**, 5,867 images / 6 classes, stored under
  `downloads/` — **exclude `downloads/` (parquet + extracted images +
  features cache) from any ZIP/commit**; only the trained 6 MB checkpoint
  and reports ship.
