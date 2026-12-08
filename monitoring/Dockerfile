FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app
COPY monitoring/exporter.py exporter.py

EXPOSE 9115
CMD ["python", "exporter.py"]
