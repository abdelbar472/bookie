FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app

COPY catalogue/requirements.txt catalogue/requirements.txt
RUN pip install --no-cache-dir -r catalogue/requirements.txt

COPY proto/ proto/
COPY catalogue/ catalogue/

EXPOSE 8001 50057

CMD ["uvicorn", "catalogue.main:app", "--host", "0.0.0.0", "--port", "8001"]
