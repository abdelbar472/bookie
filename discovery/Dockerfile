FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    HF_HOME=/app/.cache/huggingface \
    HF_HUB_DISABLE_XET=1 \
    XDG_CACHE_HOME=/app/.cache

WORKDIR /app

COPY discovery/requirements.txt discovery/requirements.txt
RUN pip install --no-cache-dir -r discovery/requirements.txt

COPY proto/ proto/
COPY discovery/ discovery/

RUN mkdir -p /app/.cache

EXPOSE 8002 50056

CMD ["uvicorn", "discovery.main:app", "--host", "0.0.0.0", "--port", "8002"]
