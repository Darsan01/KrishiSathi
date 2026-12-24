"""Local extractive knowledge base for the assistant + learning lessons.

No LLM is connected. Answers are retrieved verbatim from the entries below
(each with a source) or the assistant honestly says it does not know.
No pesticide dosage is ever generated.
"""
from __future__ import annotations

import re

ENTRIES = [
    {
        "id": "tea-soil-ph",
        "title": "Tea soil pH",
        "keywords": ["ph", "acidic", "acid", "soil ph", "alkaline"],
        "answer": ("Tea grows best in moderately acidic soil, with a commonly cited "
                   "reference range of pH 4.5-5.5. Measure pH with a laboratory soil "
                   "test before amending soil, because a single sensor reading can drift."),
        "source": "Frontiers in Agronomy systematic review (2026); FAO EcoCrop tea profile",
    },
    {
        "id": "drainage",
        "title": "Drainage for tea",
        "keywords": ["drainage", "waterlog", "waterlogged", "standing water", "drain"],
        "answer": ("Tea needs well-drained soil. Poor drainage and waterlogging limit "
                   "roots and favour disease, so check field drainage channels before "
                   "heavy rainfall and avoid planting in spots where water stands."),
        "source": "Tea suitability references: well-drained loamy/clay-loam soils favourable",
    },
    {
        "id": "blight-signs",
        "title": "Leaf blight signs",
        "keywords": ["blight", "brown spot", "grey spot", "gray spot", "leaf spot", "spots on leaves"],
        "answer": ("Brown or grey blight typically shows as brown/grey patches on leaves "
                   "that can spread in wet weather. A photo scan here is only a screening "
                   "aid, not a confirmed diagnosis. For spreading symptoms, contact a "
                   "qualified agricultural expert with clear photos and field history."),
        "source": "TeaLeafDiseaseBD dataset paper (BMC Research Notes, 2026), doi:10.1186/s13104-026-08164-z",
    },
    {
        "id": "pesticide-safety",
        "title": "Pesticide safety",
        "keywords": ["pesticide", "dosage", "dose", "spray", "chemical", "fungicide", "insecticide"],
        "answer": ("I cannot calculate or recommend a pesticide dosage. Dosage depends on "
                   "the confirmed disease, product label, local regulations and safety "
                   "equipment. Please ask a qualified agricultural expert or follow the "
                   "registered product label exactly."),
        "source": "Chiya Sathi safety policy: no pesticide dosage generation",
    },
    {
        "id": "sensor-simulated",
        "title": "Sensor and simulated data",
        "keywords": ["sensor", "simulated", "simulator", "esp32", "moisture reading", "calibration"],
        "answer": ("Sensor readings labelled simulated come from the development simulator, "
                   "not a physical ESP32 in your field. Real capacitive moisture sensors "
                   "need dry/wet calibration in your own soil, and old readings are shown "
                   "as last-known or offline rather than current measurements."),
        "source": "Chiya Sathi IoT documentation (docs/iot/)",
    },
    {
        "id": "lab-test",
        "title": "Laboratory soil test",
        "keywords": ["lab", "laboratory", "soil test", "npk", "nutrient", "fertilizer", "fertiliser", "manure"],
        "answer": ("A laboratory soil test is the reliable way to confirm pH and nutrient "
                   "levels before fertiliser or manure decisions. Record the lab source, "
                   "sampling date and plot in the soil sample so suitability scores stay "
                   "traceable."),
        "source": "Chiya Sathi soil-suitability research notes (docs/ai-research/)",
    },
    {
        "id": "weather-limits",
        "title": "Weather limits",
        "keywords": ["weather", "rain forecast", "rainfall forecast", "forecast", "temperature tomorrow"],
        "answer": ("Weather in this app only shows real provider data when an OpenWeather "
                   "API key is configured; otherwise it honestly says not configured. "
                   "Even with a forecast, check local conditions before field work, "
                   "because hill weather in Ilam/Panchthar can change quickly."),
        "source": "Chiya Sathi weather provider abstraction (never fabricated)",
    },
    {
        "id": "tea-rainfall-temperature",
        "title": "Tea rainfall and temperature",
        "keywords": ["rainfall", "temperature", "climate", "altitude", "elevation", "suitable for tea"],
        "answer": ("Commonly cited tea reference ranges are annual rainfall around "
                   "1200-2500 mm and mean temperature around 18-25 C, with Nepal orthodox "
                   "tea often grown at higher elevations. Use the soil suitability tool "
                   "with your measured plot data instead of climate alone."),
        "source": "Frontiers in Agronomy (2026); FAO EcoCrop; Nepal orthodox tea altitude references",
    },
]

LESSONS = [
    {
        "id": "tea-soil-basics",
        "title": "Tea soil basics",
        "summary": "Why acidic, well-drained soil matters for tea and how to record a soil sample.",
        "category": "soil",
        "minutes": 6,
        "body": ("Tea prefers moderately acidic soil (reference pH 4.5-5.5), good drainage "
                 "and enough soil depth for roots. Take samples from several spots in one "
                 "plot, mix them, and send them to a laboratory. Record pH, organic matter, "
                 "texture, drainage, depth, elevation, rainfall and temperature in Chiya "
                 "Sathi so the suitability score can explain favourable and limiting factors."),
    },
    {
        "id": "drainage-checks",
        "title": "Drainage checks before monsoon",
        "summary": "Simple field checks for waterlogging risk.",
        "category": "field",
        "minutes": 4,
        "body": ("Walk the plot after rain and note where water stands. Clear blocked "
                 "drainage channels, check slope direction, and photograph problem spots "
                 "with dates. Poor drainage limits tea roots and favours disease, so fix "
                 "drainage before adding fertiliser."),
    },
    {
        "id": "leaf-inspection",
        "title": "Inspecting tea leaves",
        "summary": "How to look for blight and pest signs and take useful photos.",
        "category": "plant-health",
        "minutes": 5,
        "body": ("Inspect upper and lower leaf surfaces in daylight. Look for brown/grey "
                 "patches, red spots, webbing or insect damage, and note whether symptoms "
                 "are spreading. Photograph one leaf close-up and the whole bush. A scan is "
                 "screening only; spreading problems need a qualified expert."),
    },
    {
        "id": "sensor-calibration",
        "title": "Sensor calibration basics",
        "summary": "Dry/wet calibration for capacitive soil-moisture sensors.",
        "category": "iot",
        "minutes": 7,
        "body": ("Capacitive moisture sensors read differently in every soil. Record the "
                 "raw value in dry soil and in saturated soil from the same plot, store "
                 "those calibration constants in the firmware config, and re-check after "
                 "moving the sensor. Simulated readings are for development only and are "
                 "always labelled simulated."),
    },
    {
        "id": "record-keeping",
        "title": "Farm record keeping",
        "summary": "Tasks, soil tests and harvest notes that make advice traceable.",
        "category": "management",
        "minutes": 4,
        "body": ("Record each soil test with its source and date, keep tasks with due dates, "
                 "and note weather or disease observations per plot. Good records let an "
                 "expert see what changed instead of guessing, and they make suitability "
                 "and recommendation history auditable."),
    },
]


# Phase 3: Nepali/Hindi translations of every knowledge answer.
# Citations (title/source) stay unchanged; native-speaker review still advised.
ANSWERS_NE = {
    "tea-soil-ph": "चिया मध्यम अम्लीय माटोमा सबैभन्दा राम्रो बढ्छ, सामान्यतया उद्धृत सन्दर्भ दायरा pH 4.5-5.5 हो। माटो सुधार गर्नुअघि प्रयोगशाला परीक्षणबाट pH नाप्नुहोस्, किनकि एउटै सेन्सर पठन बिग्रन सक्छ।",
    "drainage": "चियालाई राम्रो निकास भएको माटो चाहिन्छ। खराब निकास र पानी जम्ने अवस्थाले जरालाई सीमित गर्छ र रोगलाई बढावा दिन्छ, त्यसैले भारी वर्षाअघि खेतका निकास नालीहरू जाँच्नुहोस् र पानी जम्ने ठाउँमा नरोप्नुहोस्।",
    "blight-signs": "खैरो वा खरानी ब्लाइट सामान्यतया पातहरूमा खैरो/खरानी दागका रूपमा देखिन्छ र ओसिलो मौसममा फैलिन सक्छ। यहाँको फोटो स्क्यान केवल प्रारम्भिक जाँच हो, पुष्टि भएको निदान होइन। फैलिरहेको लक्षणका लागि स्पष्ट फोटो र खेतको इतिहाससहित योग्य कृषि विज्ञलाई सम्पर्क गर्नुहोस्।",
    "pesticide-safety": "म कीटनाशकको मात्रा गणना वा सिफारिस गर्न सक्दिनँ। मात्रा पुष्टि भएको रोग, उत्पादनको लेबल, स्थानीय नियम र सुरक्षा उपकरणमा निर्भर गर्छ। कृपया योग्य कृषि विज्ञलाई सोध्नुहोस् वा दर्ता भएको उत्पादनको लेबल ठीकसँग पालना गर्नुहोस्।",
    "sensor-simulated": "सिमुलेटेड भनेर चिन्ह लगाइएका सेन्सर पठनहरू विकास सिमुलेटरबाट आउँछन्, तपाईंको खेतको वास्तविक ESP32 बाट होइन। वास्तविक क्यापासिटिभ आर्द्रता सेन्सरलाई आफ्नै माटोमा सुख्खा/ओसिलो क्यालिब्रेसन चाहिन्छ, र पुराना पठनहरू हालको नापका रूपमा नभई अन्तिम ज्ञात वा अफलाइन भनेर देखाइन्छ।",
    "lab-test": "मल वा गोबरमलको निर्णयअघि pH र पोषक तत्वको स्तर पुष्टि गर्ने भरपर्दो तरिका प्रयोगशाला माटो परीक्षण हो। उपयुक्तता स्कोर ट्रेस गर्न सकिने रहोस् भनेर माटो नमूनामा प्रयोगशालाको स्रोत, नमूना मिति र प्लट रेकर्ड गर्नुहोस्।",
    "weather-limits": "यस एपमा मौसमले वास्तविक प्रदायक डेटा मात्र देखाउँछ जब OpenWeather API कुञ्जी कन्फिगर गरिएको हुन्छ; नत्र यसले इमानदारीपूर्वक कन्फिगर नभएको बताउँछ। पूर्वानुमान भए पनि खेतको कामअघि स्थानीय अवस्था जाँच्नुहोस्, किनकि इलाम/पाँचथरको पहाडी मौसम छिटो बदलिन सक्छ।",
    "tea-rainfall-temperature": "चियाका लागि सामान्यतया उद्धृत सन्दर्भ दायराहरू वार्षिक वर्षा करिब 1200-2500 mm र औसत तापक्रम करिब 18-25 °C हुन्, नेपालको अर्थोडक्स चिया प्रायः अग्लो उचाइमा खेती गरिन्छ। मौसम मात्रको सट्टा आफ्नो नापिएको प्लट डेटासहित माटो उपयुक्तता उपकरण प्रयोग गर्नुहोस्।",
    "_insufficient": "त्यसको जवाफ दिन मसँग अहिले प्रमाणित स्थानीय ज्ञान छैन। कृपया कृषि विज्ञलाई सोध्नुहोस्, वा चियाको माटो pH, निकास, पात ब्लाइटका लक्षण, सेन्सर, प्रयोगशाला परीक्षण वा मौसम सीमाबारे सोध्नुहोस्।",
}
ANSWERS_HI = {
    "tea-soil-ph": "चाय मध्यम अम्लीय मिट्टी में सबसे अच्छी बढ़ती है, सामान्यतः उद्धृत संदर्भ सीमा pH 4.5-5.5 है। मिट्टी सुधारने से पहले प्रयोगशाला परीक्षण से pH मापें, क्योंकि एक ही सेंसर रीडिंग भटक सकती है।",
    "drainage": "चाय को अच्छी जल-निकासी वाली मिट्टी चाहिए। खराब निकासी और जलभराव जड़ों को सीमित करते हैं और रोग को बढ़ावा देते हैं, इसलिए भारी वर्षा से पहले खेत की निकासी नालियाँ जाँचें और जहाँ पानी खड़ा होता है वहाँ न लगाएँ।",
    "blight-signs": "भूरा या धूसर ब्लाइट आमतौर पर पत्तियों पर भूरे/धूसर धब्बों के रूप में दिखता है और नम मौसम में फैल सकता है। यहाँ का फोटो स्कैन केवल प्रारंभिक जाँच है, पुष्ट निदान नहीं। फैलते लक्षणों के लिए स्पष्ट फोटो और खेत के इतिहास के साथ योग्य कृषि विशेषज्ञ से संपर्क करें।",
    "pesticide-safety": "मैं कीटनाशक की मात्रा की गणना या सिफारिश नहीं कर सकता। मात्रा पुष्ट रोग, उत्पाद लेबल, स्थानीय नियमों और सुरक्षा उपकरण पर निर्भर करती है। कृपया योग्य कृषि विशेषज्ञ से पूछें या पंजीकृत उत्पाद लेबल का ठीक से पालन करें।",
    "sensor-simulated": "सिमुलेटेड चिह्नित सेंसर रीडिंग विकास सिमुलेटर से आती हैं, आपके खेत के असली ESP32 से नहीं। असली कैपेसिटिव नमी सेंसर को अपनी ही मिट्टी में सूखा/गीला कैलिब्रेशन चाहिए, और पुरानी रीडिंग वर्तमान माप के रूप में नहीं बल्कि अंतिम ज्ञात या ऑफ़लाइन दिखाई जाती हैं।",
    "lab-test": "उर्वरक या खाद के निर्णय से पहले pH और पोषक तत्व स्तर की पुष्टि का विश्वसनीय तरीका प्रयोगशाला मिट्टी परीक्षण है। उपयुक्तता स्कोर ट्रेस करने योग्य रहे इसलिए मिट्टी नमूने में प्रयोगशाला स्रोत, नमूना तिथि और प्लॉट दर्ज करें।",
    "weather-limits": "इस ऐप में मौसम केवल तभी असली प्रदाता डेटा दिखाता है जब OpenWeather API कुंजी कॉन्फ़िगर हो; अन्यथा यह ईमानदारी से कॉन्फ़िगर नहीं बताया जाता है। पूर्वानुमान होने पर भी खेत के काम से पहले स्थानीय स्थिति जाँचें, क्योंकि इलाम/पाँचथर का पहाड़ी मौसम जल्दी बदल सकता है।",
    "tea-rainfall-temperature": "चाय के लिए सामान्यतः उद्धृत संदर्भ सीमाएँ वार्षिक वर्षा लगभग 1200-2500 mm और औसत तापमान लगभग 18-25 °C हैं, नेपाल की ऑर्थोडॉक्स चाय अक्सर अधिक ऊँचाई पर उगाई जाती है। केवल जलवायु के बजाय अपने मापे गए प्लॉट डेटा के साथ मिट्टी उपयुक्तता उपकरण का उपयोग करें।",
    "_insufficient": "उसका उत्तर देने के लिए मेरे पास अभी सत्यापित स्थानीय ज्ञान नहीं है। कृपया कृषि विशेषज्ञ से पूछें, या चाय मिट्टी pH, निकासी, पत्ती ब्लाइट लक्षण, सेंसर, प्रयोगशाला परीक्षण या मौसम सीमाओं के बारे में पूछें।",
}
_TRANSLATIONS = {"ne": ANSWERS_NE, "hi": ANSWERS_HI}
# A few Devanagari keywords so Nepali/Hindi questions also retrieve entries.
_EXTRA_KEYWORDS = {
    "tea-soil-ph": ["माटो", "मिट्टी", "अम्लीय"],
    "drainage": ["निकास", "जलभराव", "पानी जम्ने"],
    "blight-signs": ["ब्लाइट", "दाग", "धब्बे"],
    "pesticide-safety": ["कीटनाशक", "विषादी", "मात्रा"],
    "sensor-simulated": ["सेन्सर", "सेंसर", "सिमुलेटेड"],
    "lab-test": ["प्रयोगशाला", "परीक्षण"],
    "weather-limits": ["मौसम", "पूर्वानुमान"],
    "tea-rainfall-temperature": ["वर्षा", "तापक्रम", "तापमान"],
}
for _e in ENTRIES:
    _e["keywords"] = _e["keywords"] + _EXTRA_KEYWORDS.get(_e["id"], [])


def answer_question(question: str, locale: str = "en") -> dict:
    q = " " + re.sub(r"[^a-z0-9\u0900-\u097f ]", " ", question.lower()) + " "
    scored = []
    for entry in ENTRIES:
        score = sum(2 if " " in kw and kw in q else 1
                    for kw in entry["keywords"] if kw in q)
        if score:
            scored.append((score, entry))
    if not scored:
        return {
            "status": "insufficient_knowledge",
            "answer": _TRANSLATIONS.get(locale, {}).get(
                "_insufficient",
                "I do not have verified local knowledge to answer that yet. "
                "Please ask an agricultural expert, or ask about tea soil pH, "
                "drainage, leaf blight signs, sensors, lab tests or weather limits."),
            "citations": [],
            "confidence": 0.0,
            "message_key": "assistant.insufficient_knowledge",
        }
    scored.sort(key=lambda x: x[0], reverse=True)
    top = [e for s, e in scored if s == scored[0][0]][:2]
    return {
        "status": "ok",
        "answer": " ".join(_TRANSLATIONS.get(locale, {}).get(e["id"], e["answer"]) for e in top),
        "citations": [{"title": e["title"], "source": e["source"]} for e in top],
        "confidence": min(0.9, 0.5 + 0.15 * scored[0][0]),
        "message_key": "assistant.answer",
    }
