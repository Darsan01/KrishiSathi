"""Phase-4 reference content: disease library + seasonal tea calendar.

Honesty rules: general educational guidance only, no pesticide product or
dosage recommendations, no claim that a photo label is a definitive
diagnosis. Signs/conditions are widely documented descriptions for the six
classes the experimental model can output; every entry tells the farmer when
to seek a qualified agricultural professional. Nepali/Hindi names are
translations of the English common names and need native-speaker review.
"""
from __future__ import annotations

SOURCE_NOTE = (
    "General educational guidance compiled for Chiya Sathi from standard tea "
    "pathology references (tea disease reviews and extension material). It is "
    "not a definitive diagnosis and contains no pesticide dosage. Confirm "
    "serious, unusual or spreading cases with a qualified agricultural "
    "professional or your local agriculture office."
)

DISEASES: list[dict] = [
    {
        "id": "algal_spot",
        "name": {"en": "Algal leaf spot", "ne": "शैवाल पात दाग", "hi": "शैवाल पत्ती धब्बा"},
        "scientific_name": "Cephaleuros virescens (alga)",
        "signs": [
            "Circular, slightly raised orange-red to rusty velvety spots on the upper leaf surface",
            "Spots may merge and the leaf tissue under them can turn grey-brown",
            "Often more visible on older leaves and shaded, poorly ventilated bushes",
        ],
        "conditions": [
            "Warm, humid weather and prolonged leaf wetness",
            "Dense shade, poor air movement and waterlogged or nutrient-stressed bushes",
        ],
        "prevention": [
            "Improve drainage and air movement with appropriate pruning and shade management",
            "Avoid prolonged overhead wetting of foliage where practical",
            "Maintain balanced soil fertility based on a laboratory soil test",
            "Remove heavily affected prunings from the plot instead of leaving them under bushes",
        ],
        "when_to_seek_expert": "Seek expert advice if spots spread quickly to new growth, many bushes are affected, or you are unsure whether it is algal spot or a fungal disease.",
    },
    {
        "id": "brown_blight",
        "name": {"en": "Brown blight", "ne": "खैरो ब्लाइट", "hi": "भूरा झुलसा"},
        "scientific_name": "Colletotrichum spp. (fungus)",
        "signs": [
            "Brown to dark-brown spots, often starting at leaf edges or tips",
            "Affected areas may show concentric rings and grey centres as they age",
            "Severe cases cause leaf drying, dieback of young shoots and defoliation",
        ],
        "conditions": [
            "Warm, wet weather, especially during and after the monsoon",
            "Wounds from plucking, pruning, hail or insect feeding help infection enter",
        ],
        "prevention": [
            "Pluck and prune with clean tools and avoid unnecessary wounding",
            "Improve drainage and reduce prolonged leaf wetness",
            "Remove and dispose of heavily infected leaves/shoots away from healthy bushes",
            "Keep bushes vigorous with soil-test-based nutrition",
        ],
        "when_to_seek_expert": "Seek expert advice promptly if blight spreads across plots, shoots die back, or it returns every season despite sanitation and drainage improvements.",
    },
    {
        "id": "gray_blight",
        "name": {"en": "Gray blight", "ne": "खरानी ब्लाइट", "hi": "ग्रे झुलसा"},
        "scientific_name": "Pestalotiopsis spp. (fungus)",
        "signs": [
            "Grey-brown spots with darker margins, often with tiny black fruiting dots in the centre",
            "Spots commonly start at wounds, leaf margins or tips",
            "Older infected leaves may dry out and fall",
        ],
        "conditions": [
            "Humid conditions and wet foliage",
            "Weakened, nutrient-stressed or mechanically damaged bushes",
        ],
        "prevention": [
            "Reduce wounding during plucking and field operations",
            "Sanitation: remove heavily infected material from the plot",
            "Improve air movement and drainage; correct nutrient stress after a soil test",
        ],
        "when_to_seek_expert": "Seek expert advice if many bushes show spreading grey spots with black dots, or if gray and brown blight cannot be told apart — treatment decisions differ.",
    },
    {
        "id": "healthy",
        "name": {"en": "Healthy leaf", "ne": "स्वस्थ पात", "hi": "स्वस्थ पत्ती"},
        "scientific_name": None,
        "signs": [
            "Even green colour for the cultivar and leaf age, without spots, mould or chewing damage",
            "No wilting, curling or unusual yellowing beyond normal ageing of old leaves",
        ],
        "conditions": [
            "Balanced nutrition, good drainage and regular plucking rounds",
        ],
        "prevention": [
            "Keep routine scouting: inspect a sample of bushes every plucking round",
            "Maintain drainage, shade balance and soil-test-based nutrition",
            "Record photos and notes so changes are spotted early",
        ],
        "when_to_seek_expert": "A healthy result on one photo does not guarantee the whole plot is healthy. Seek advice if you see symptoms the app does not recognise.",
    },
    {
        "id": "helopeltis",
        "name": {"en": "Helopeltis (tea mosquito bug) damage", "ne": "हेलोपेल्टिस (चिया लामखुट्टे किरा) क्षति", "hi": "हेलोपेल्टिस (चाय मच्छर कीट) क्षति"},
        "scientific_name": "Helopeltis spp. (insect pest)",
        "signs": [
            "Small dark puncture spots on young leaves and shoots where the bug feeds",
            "Spots enlarge into brown-black necrotic patches; shoots may wilt, curl and dry",
            "Damage is usually worst on tender new flush",
        ],
        "conditions": [
            "Warm, humid periods with tender flush available",
            "Bushes near alternative host plants or neglected, overgrown sections",
        ],
        "prevention": [
            "Scout tender flush frequently during warm, humid weather",
            "Keep plucking rounds regular so damaged shoots are removed early",
            "Manage weeds and overgrowth around plots; avoid broad practices that kill natural enemies",
        ],
        "when_to_seek_expert": "Seek expert advice if fresh puncture damage appears on many shoots or flush is being lost — pest management must be based on confirmed identification and local guidance.",
    },
    {
        "id": "red_spot",
        "name": {"en": "Red leaf spot", "ne": "रातो पात दाग", "hi": "लाल पत्ती धब्बा"},
        "scientific_name": "Phyllosticta / Cercospora-type fungi (reported causes vary)",
        "signs": [
            "Small reddish-brown to red spots scattered on the leaf surface",
            "Spots may have paler centres as they age; heavy infection yellows the leaf",
        ],
        "conditions": [
            "Wet, humid weather and prolonged leaf wetness",
            "Dense canopy with poor air movement",
        ],
        "prevention": [
            "Improve canopy ventilation and drainage",
            "Sanitation of heavily infected fallen leaves",
            "Maintain bush vigour with soil-test-based nutrition",
        ],
        "when_to_seek_expert": "Seek expert advice if red spots spread rapidly or you cannot distinguish them from algal spot or nutrient symptoms.",
    },
]

DISEASE_BY_ID = {d["id"]: d for d in DISEASES}

# Seasonal guidance for Nepal tea areas (general guidance only; timing varies
# by altitude/district — verify locally with an expert/extension worker).
SEASONAL: dict[int, dict] = {
    1: {"season": "winter", "title": {"en": "Winter rest and pruning review", "ne": "जाडो विश्राम र छाँटकाँट समीक्षा", "hi": "सर्दी विश्राम और छंटाई समीक्षा"},
        "tasks": ["Review bush health and plan pruning for your altitude", "Repair drains, paths and fences before spring growth", "Take soil samples for laboratory testing while fields are quiet"]},
    2: {"season": "late_winter", "title": {"en": "Late winter preparation", "ne": "जाडो अन्त्यको तयारी", "hi": "सर्दी के अंत की तैयारी"},
        "tasks": ["Complete planned pruning where locally advised", "Check irrigation sources ahead of the dry spring", "Service tools and sensor equipment"]},
    3: {"season": "spring", "title": {"en": "Spring flush begins", "ne": "वसन्तको नयाँ पालुवा सुरु", "hi": "वसंत की नई कोंपल शुरू"},
        "tasks": ["Start regular plucking rounds as flush appears", "Scout young shoots for helopeltis puncture damage", "Mulch where locally practised to conserve soil moisture"]},
    4: {"season": "spring", "title": {"en": "Spring flush and dry-season care", "ne": "वसन्त पालुवा र सुख्खा मौसम हेरचाह", "hi": "वसंत कोंपल और शुष्क मौसम देखभाल"},
        "tasks": ["Keep plucking intervals regular for quality", "Watch soil moisture during dry spells; irrigate only where water and local guidance allow", "Record first-flush dates and yields per plot"]},
    5: {"season": "pre_monsoon", "title": {"en": "Pre-monsoon preparation", "ne": "मनसुनअघिको तयारी", "hi": "मानसून से पहले की तैयारी"},
        "tasks": ["Clear and repair drainage channels before heavy rain", "Check shade trees and remove dangerous branches", "Scout for blight spots as humidity rises"]},
    6: {"season": "monsoon", "title": {"en": "Monsoon growth and disease watch", "ne": "मनसुन वृद्धि र रोग निगरानी", "hi": "मानसून वृद्धि और रोग निगरानी"},
        "tasks": ["Inspect leaves weekly for brown/gray blight during wet weather", "Keep drains flowing; avoid waterlogging around bushes", "Pluck carefully to reduce wounding in wet conditions"]},
    7: {"season": "monsoon", "title": {"en": "Peak monsoon management", "ne": "मनसुनको चरम व्यवस्थापन", "hi": "मानसून का चरम प्रबंधन"},
        "tasks": ["Continue disease scouting; photograph and record spreading symptoms", "Remove heavily infected material from plots", "Check sensor readings after storms and recalibrate if needed"]},
    8: {"season": "monsoon", "title": {"en": "Late monsoon care", "ne": "मनसुन अन्त्यतिरको हेरचाह", "hi": "मानसून के अंत की देखभाल"},
        "tasks": ["Maintain drainage as soils stay saturated", "Watch for algal spot in shaded, poorly ventilated sections", "Plan autumn soil sampling"]},
    9: {"season": "post_monsoon", "title": {"en": "Post-monsoon recovery", "ne": "मनसुनपछिको सुधार", "hi": "मानसून के बाद सुधार"},
        "tasks": ["Assess monsoon damage plot by plot", "Take soil samples for laboratory analysis", "Review which plots had disease and note them for next season"]},
    10: {"season": "autumn", "title": {"en": "Autumn flush", "ne": "शरद ऋतुको पालुवा", "hi": "शरद ऋतु की कोंपल"},
        "tasks": ["Pluck autumn flush on regular rounds", "Apply manure/compost only at rates advised from your soil test", "Record yields to compare plots and seasons"]},
    11: {"season": "autumn", "title": {"en": "Late autumn and winter planning", "ne": "शरद अन्त्य र जाडो योजना", "hi": "शरद अंत और सर्दी योजना"},
        "tasks": ["Plan pruning and winter work by altitude", "Review the year's disease and yield records", "Order supplies and repair equipment"]},
    12: {"season": "winter", "title": {"en": "Winter maintenance", "ne": "जाडो मर्मतसम्भार", "hi": "सर्दी रखरखाव"},
        "tasks": ["Carry out locally advised winter pruning", "Maintain drains and plot boundaries", "Update farm records and next year's plan"]},
}

SEASONAL_NOTE = (
    "General seasonal guidance for Nepal tea areas. Timing varies by altitude "
    "and district — verify tasks and timing locally with an agricultural "
    "expert or extension worker before acting."
)
