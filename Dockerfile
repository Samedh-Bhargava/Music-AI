FROM python:3.11-slim-bookworm

ARG AUDIVERIS_SHA256=2a825e39ceeecaa6679ec8720ca2d74544532fed85f26656f258ce22f78b3e51
ARG PIP_VERSION=26.2.2

# Cloud hosts set PORT. The server reads PORT and binds 0.0.0.0 on that port.
# It refuses a public bind unless SONORA_REQUIRE_AUTH=true (or the explicit
# local-only override in docker-compose.yml), so the image cannot expose an
# unauthenticated analysis server by accident.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    AUDIVERIS_BIN=audiveris \
    HOME=/home/sonora \
    PORT=8000 \
    SONORA_JOB_TEMP_DIR=/tmp/sonora-jobs \
    SONORA_ENABLE_YTDLP=false

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl ffmpeg fontconfig fonts-dejavu-core libsndfile1 tesseract-ocr tesseract-ocr-eng \
        # Audiveris runs on the JVM; --no-install-recommends would otherwise skip
        # the JRE it needs, silently breaking score recognition in the container.
        # Fontconfig and one font family are also required: without them the JVM
        # throws "Fontconfig head is null" before Audiveris can read the sheet.
        && apt-get install -y --no-install-recommends default-jre-headless \
        && fc-cache -f \
    && curl --fail --location --silent --show-error --retry 5 --retry-all-errors --retry-delay 2 \
       https://github.com/Audiveris/audiveris/releases/download/5.7.0/Audiveris-5.7.0-ubuntu22.04-x86_64.deb \
       --output /tmp/audiveris.deb \
    && echo "${AUDIVERIS_SHA256}  /tmp/audiveris.deb" | sha256sum -c - \
    && mkdir -p /etc/xdg/menus /usr/share/applications /usr/share/desktop-directories \
    && apt-get install -y --no-install-recommends /tmp/audiveris.deb \
    && rm -f /tmp/audiveris.deb \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server/requirements.txt /app/server/requirements.txt
RUN python -m pip install "pip==${PIP_VERSION}" \
    && python -m pip install -r /app/server/requirements.txt

COPY index.html /app/index.html
COPY landing.html /app/landing.html
COPY manifest.webmanifest /app/manifest.webmanifest
COPY sw.js /app/sw.js
COPY static /app/static
COPY server /app/server
RUN useradd --create-home --home-dir /home/sonora --shell /usr/sbin/nologin sonora \
    && mkdir -p /tmp/sonora-jobs \
    && chown -R sonora:sonora /app /home/sonora /tmp/sonora-jobs

USER sonora
ENV AUDIVERIS_BIN=/opt/audiveris/bin/Audiveris
ENV TESSDATA_PREFIX=/usr/share/tesseract-ocr/5/tessdata
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '8000') + '/api/health', timeout=5)"
# Start through the server module, not bare uvicorn, so PORT/HOST reading and
# the public-bind authentication guard both apply inside the container.
CMD ["python", "-m", "server.main"]
