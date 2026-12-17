#!/usr/bin/env bash
# Bundle his recordings into the APK.
#
# Put the files he sent in one folder, named as the line list says (01_greeting.mp3,
# 02_ack.wav, ...), then: tools/import-voice.sh /path/to/folder
# Each one is converted to a mono mp3 in res/raw as lNN_name.mp3, which is the name
# Voice.java looks up at runtime.
set -euo pipefail

src="${1:?usage: import-voice.sh <folder with the recordings>}"
here="$(cd "$(dirname "$0")/.." && pwd)"
out="$here/app/src/main/res/raw"
mkdir -p "$out"

shopt -s nullglob nocaseglob
count=0
for f in "$src"/*.{wav,mp3,m4a,ogg,opus,aac,flac,amr}; do
  base="$(basename "$f")"
  base="${base%.*}"
  name="l$(echo "$base" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9_\n' '_')"
  ffmpeg -hide_banner -loglevel error -y -i "$f" \
    -ac 1 -ar 44100 -codec:a libmp3lame -q:a 4 \
    -af "highpass=f=70,silenceremove=start_periods=1:start_silence=0.08:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_silence=0.08:start_threshold=-50dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=11" \
    "$out/$name.mp3"
  printf '%-28s -> %s (%s)\n' "$base" "res/raw/$name.mp3" "$(du -h "$out/$name.mp3" | cut -f1)"
  count=$((count + 1))
done
echo "$count line(s) imported into $out"
