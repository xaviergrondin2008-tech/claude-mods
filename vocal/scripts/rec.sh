#!/bin/sh
# Enregistre le micro en WAV 16 kHz mono (alsa-utils).
command -v arecord >/dev/null || { echo "arecord manque (paquet alsa-utils)" >&2; exit 1; }
arecord -q -f S16_LE -r 16000 -c 1 -d "$3" "$1" & p=$!
echo REC; n=0
while kill -0 $p 2>/dev/null && [ ! -e "$2" ]; do sleep 0.2; n=$((n+1)); done
kill -INT $p 2>/dev/null; wait $p 2>/dev/null
[ -s "$1" ] && echo "DONE $((n/5+1))"
