# ML inference service — experimental; without a trained model it must report
# model_not_configured rather than inventing predictions.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY services/ml-service/requirements.txt ./requirements.txt
COPY services/ml-service/requirements-ml.txt ./requirements-ml.txt
# CPU-only torch (the trained model is MobileNetV3-Small; no GPU needed).
RUN pip install --no-cache-dir -r requirements.txt \
 && pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir numpy pillow

COPY services/ml-service/ ./
RUN useradd --create-home appuser && chown -R appuser /app
USER appuser

EXPOSE 8001
HEALTHCHECK --interval=10s --timeout=5s --retries=5 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8001/health', timeout=3)"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001"]
