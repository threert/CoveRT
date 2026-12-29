#!/bin/bash
# Regenerate the scene from a native capture. Only the final card and the
# finished stereo mix come from the reference movie in this repository.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
shots="${RESULTS:-out/film-native}"
ref="$root/web/tour.mp4"
node film/verify.mjs "$shots/film-native.csv"
cd "$shots"
test -f verified.json
work="$(mktemp -d .compose.XXXXXXXX)"
trap 'rm -rf "$work"' EXIT
codec=(-vf 'scale=1920:1080:in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+lanczos,format=yuv420p'
    -c:v libx264 -threads 6 -crf 14.5 -maxrate 27M -bufsize 32M -profile:v high -level:v 4.2 -preset slow
    -g 120 -keyint_min 10 -x264-params 'aq-mode=3:aq-strength=0.85:ref=4:rc-lookahead=50'
    -bsf:v h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=13:matrix_coefficients=1
    -force_key_frames 0,3,6,10.5,18,21,24 -pix_fmt yuv420p -color_primaries bt709 -color_trc iec61966-2-1
    -colorspace bt709 -color_range tv -video_track_timescale 15360 -an)
probe() {
    ffprobe -v error -select_streams v -show_entries stream=extradata -show_data -of csv "$1"
}

count_frames() {
    ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$1"
}
check_track() {
    ffmpeg -v error -xerror -ss "$2" -i "$1" -map "0:$3:0" -f hash -hash sha256 -
}
# The original edit has an IDR exactly at 27 seconds. Keep all 180 frames.
ffmpeg -v error -xerror -ss 27 -i "$ref" -map 0:v:0 -an -c:v copy -video_track_timescale 15360 "$work/outro.mp4"
test "$(count_frames "$work/outro.mp4")" = 180
swiftc -O "$root/film/Titles.swift" -o "$work/titles"
"$work/titles" verified.json | ffmpeg -hide_banner -loglevel error -xerror -f rawvideo -pixel_format rgba \
    -video_size 1920x1080 -framerate 60 -i pipe:0 "${codec[@]}" "$work/body.mp4"
test "$(count_frames "$work/body.mp4")" = 1620
diff -u <(probe "$work/outro.mp4") <(probe "$work/body.mp4")
cat > "$work/cut.ffconcat" <<'CUT'
ffconcat version 1.0
file 'body.mp4'
duration 27
file 'outro.mp4'
duration 3
CUT
final="$work/CoveRT-replay.mp4"
ffmpeg -hide_banner -loglevel error -xerror -f concat -i "$work/cut.ffconcat" -i "$ref" \
    -map 0:v:0 -map 1:a:0 -map_metadata 1 -map_chapters -1 -c copy -tag:v avc1 \
    -metadata:s:v:0 language=eng -video_track_timescale 15360 -movflags +faststart "$final"
test "$(count_frames "$final")" = 1800
test "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$final")" = 30.000000
test "$(check_track "$final" 27 v)" = "$(check_track "$ref" 27 v)"
test "$(check_track "$final" 0 a)" = "$(check_track "$ref" 0 a)"
mv "$final" CoveRT-replay.mp4
echo "Verified $PWD/CoveRT-replay.mp4 · 1,620 new frames, 180 outro frames and matching audio."
