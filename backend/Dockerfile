FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV TESSERACT_CMD=/usr/bin/tesseract
ENV ARGOS_CHUNK_TYPE=DEFAULT
ENV ARGOS_DEVICE_TYPE=cpu
ENV OMP_NUM_THREADS=1

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    tesseract-ocr libgomp1 && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

RUN pip install --no-cache-dir torch \
    --index-url https://download.pytorch.org/whl/cpu

RUN pip install --no-cache-dir -r requirements.txt

RUN python -c "from argostranslate import package; package.update_package_index(); model = next(p for p in package.get_available_packages() if p.from_code == 'ms' and p.to_code == 'en'); package.install_from_path(model.download())"

COPY main.py .
COPY routers ./routers
COPY services ./services
COPY ocr ./ocr
COPY tessdata ./tessdata

EXPOSE 10000

CMD ["sh", "-c", "exec python -m uvicorn main:app --host 0.0.0.0 --port ${PORT:-10000}"]
