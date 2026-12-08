FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app

COPY core/requirements.txt core/requirements.txt
RUN pip install --no-cache-dir -r core/requirements.txt

COPY proto/ proto/
COPY core/ core/

RUN mkdir -p /app/core/data

EXPOSE 8000

CMD ["uvicorn", "core.main:app", "--host", "0.0.0.0", "--port", "8000"]
