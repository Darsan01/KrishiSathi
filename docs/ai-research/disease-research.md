# Tea disease and pest research — identifiability and dataset coverage

Tea = *Camellia sinensis*. The scanner is **screening**, not diagnosis:
one photograph cannot confirm most conditions, and the app must route
low-confidence or unknown images to expert review. No pesticide or
fertiliser dosages are generated anywhere in the system.

## Conditions investigated

| Condition | Typical visible signs | Single-photo identifiability | In open datasets? |
|---|---|---|---|
| Blister blight (fungal, *Exobasidium vexans*) | Translucent spots → blisters on young leaves/shoots, white underside | Moderate on young flush; needs shoot context, season and humidity history | **No** — missing from main open sets; major gap for humid hill tea |
| Brown blight | Brown circular lesions, dry necrotic tissue, spreading spots | Moderate; overlaps grey blight and other necroses | Yes (TeaLeafDiseaseBD separate; Mendeley 2,500 merged with grey) |
| Grey blight | Grey-centred lesions with darker margins | Moderate; hard to separate from brown blight in one image | Yes (as above) |
| Red rust / algal leaf spot (*Cephaleuros*) | Orange/rust circular patches on leaf surface | Relatively distinctive colour/texture | Yes (both datasets) |
| Red leaf spot | Reddish-brown spots across leaf | Low–moderate; symptom overlap | Yes (967-image Mendeley set) |
| Tea mosquito bug (*Helopeltis*) damage | Angular feeding punctures, necrotic spots, shoot damage | Damage pattern visible; insect itself rarely in frame; other sucking pests similar | Yes (both datasets) |
| Red spider mite damage | Bronzing, tiny specks, reduced leaf quality, webbing in severe cases | Low from one leaf photo; needs underside close-up and field context | Yes (TeaLeafDiseaseBD) |
| Anthracnose | Dark sunken lesions along margins/midrib | Low–moderate; overlap with blights | Not reliably covered |
| Healthy leaf | Even green, no lesions | Reference class | Yes |

## Dataset coverage summary

Verified open datasets (details, licences, DOIs in
`datasets/leaf-disease/README.md`): TeaLeafDiseaseBD (13,085 images,
7 classes, Bangladesh), Mendeley field set (2,500 images, 4 classes,
CC BY 4.0), Real-Life tea leaf set (967 images, 5 classes, CC BY 4.0),
plus PLoS One (2026) lightweight-model research reporting 96.80% peak
accuracy on its own 2,000-image set — their result, not transferable as
a claim for this app.

## Limitations that shape the product

- **No Nepal data yet.** Varieties, backgrounds, phones and seasons in
  Ilam/Jhapa/Panchthar differ from Bangladesh/Assam collection sites.
  Nepal-specific accuracy is unknown until a local, expert-labelled
  validation set is collected with consent (location, date, variety,
  expert verification per image; minimal personal data).
- **Blister blight gap:** a key hill-tea disease is absent from training
  data, so the model must support unknown/uncertain outcomes rather than
  forcing every image into a known class.
- Symptom overlap (blights vs nutrient stress vs sunscald) means
  confidence scores and top-3 predictions are shown, thresholds trigger
  "uncertain — retake photo / ask expert", and history records model
  version for every prediction.
- Evaluation must report per-class precision/recall/F1 and a confusion
  matrix on independent test data, plus inference time and model size;
  MobileNetV3 (baseline) vs EfficientNet (comparison) on the same split.
  Cross-dataset evaluation is desirable before any generalisation claim.

## Trained model v0.1.0-experimental (23 Dec 2026)

Frozen MobileNetV3-Small + logistic-regression head trained on
Project-AgML/tea_leaf_disease_classification (CC BY-NC 4.0, 5,867 images,
6 classes: algal_spot, brown_blight, gray_blight, healthy, helopeltis,
red_spot). Stratified split 4,107/880/880 (seed 42). Held-out test accuracy
0.958, macro F1 0.9571; weakest class gray_blight (F1 0.9085). Full report:
`services/ml-service/reports/training_mobilenet_v3_small.json`.
Honest caveats: likely augmented dataset (1,000/class) so random-split
accuracy is probably optimistic; no Nepal validation; blister blight and
other unseen diseases cannot be detected; CC BY-NC licence blocks
commercial use of this checkpoint without a differently-licensed dataset.
