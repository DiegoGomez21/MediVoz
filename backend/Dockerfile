FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MEDIVOZ_DATABASE_URL=sqlite:////data/medivoz.db \
    MEDIVOZ_BACKUP_DIR=/data/backups

# "Today" is the day of the person: in UTC, evening doses in Colombia would fall on the next day.
ENV TZ=America/Bogota

WORKDIR /app
# ffmpeg turns the phone's recordings into wav before transcribing (stt._as_wav).
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg tzdata && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
RUN useradd --system --uid 1000 medivoz && mkdir /data && chown medivoz /data
USER medivoz
VOLUME /data

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
