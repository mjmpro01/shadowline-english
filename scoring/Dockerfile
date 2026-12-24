FROM python:3.12-slim

# ffmpeg decodes what MediaRecorder sends; libsndfile backs soundfile.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY shadowline ./shadowline
RUN useradd -u 10001 -m worker
USER worker

# Fetch the Whisper weights at build time rather than on the first job: the
# alternative is every fresh replica downloading hundreds of megabytes while an
# admin watches the studio wait for words.
ARG WHISPER_MODEL=small.en
ENV WHISPER_MODEL=${WHISPER_MODEL} \
    HF_HOME=/home/worker/.cache/huggingface
RUN python -c "from faster_whisper import WhisperModel; WhisperModel('${WHISPER_MODEL}', device='cpu', compute_type='int8')"
# The voice that reads the word bank's example sentences: Piper's "Kristin",
# trained on LibriVox recordings (public domain). About 60 MB; fetched at build
# time like the Whisper weights.
ARG TTS_VOICE_NAME=en_US-kristin-medium
ARG TTS_VOICE_URL=https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/kristin/medium
ENV TTS_VOICE=/home/worker/piper/${TTS_VOICE_NAME}.onnx
RUN mkdir -p /home/worker/piper \
 && python -c "import urllib.request as u, sys; [u.urlretrieve(f'${TTS_VOICE_URL}/${TTS_VOICE_NAME}.{x}', f'/home/worker/piper/${TTS_VOICE_NAME}.{x}') for x in ('onnx', 'onnx.json')]"
# The second person of the question bank's listening scripts: "Joe", a US
# English voice released into the public domain (CC0).
ARG TTS_VOICE_B_NAME=en_US-joe-medium
ARG TTS_VOICE_B_URL=https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/joe/medium
ENV TTS_VOICE_B=/home/worker/piper/${TTS_VOICE_B_NAME}.onnx
RUN python -c "import urllib.request as u, sys; [u.urlretrieve(f'${TTS_VOICE_B_URL}/${TTS_VOICE_B_NAME}.{x}', f'/home/worker/piper/${TTS_VOICE_B_NAME}.{x}') for x in ('onnx', 'onnx.json')]"
# Which code this image is, for the console's System page. Last, so a new
# commit does not throw away the Whisper layer above it.
ARG SHADOWLINE_VERSION=
ENV SHADOWLINE_VERSION=${SHADOWLINE_VERSION}
ENTRYPOINT ["python", "-m", "shadowline.worker"]
