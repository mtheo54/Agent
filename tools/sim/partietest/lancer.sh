#!/bin/bash
# Essai complet de la partie test d'OMNIS sous Linux, avec son vrai code et son vrai cerveau local :
#   faux TikTok (vraies vidéos fabriquées) -> vraie veille (Chromium sans son, Whisper) -> étude, skill tree, chantier
#   (3 versions écrites par le cerveau local, testées) -> rapport.
# Usage : tools/sim/partietest/lancer.sh dossier_de_travail [modèle : 4b|2b|9b]
# Prérequis : ffmpeg, espeak-ng, cmake, g++ 13+, Python avec playwright (Chromium), faster-whisper, numpy, pillow.
set -euo pipefail
W=$(realpath -m "${1:?dossier de travail}"); T=${2:-4b}
R=$(cd "$(dirname "$0")/../../.." && pwd)
mkdir -p "$W"
# 1) llama.cpp (le moteur du cerveau local d'OMNIS) et le modèle
[ -d "$W/llama.cpp" ] || git clone -q --depth 1 https://github.com/ggml-org/llama.cpp "$W/llama.cpp"
B=$W/llama.cpp/build
[ -f "$B/src/libllama.a" ] || { cmake -S "$W/llama.cpp" -B "$B" -DCMAKE_BUILD_TYPE=Release -DLLAMA_CURL=OFF -DBUILD_SHARED_LIBS=OFF -DLLAMA_BUILD_TESTS=OFF \
  -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_SERVER=OFF >/dev/null && cmake --build "$B" -j"$(nproc)" --target llama mtmd >/dev/null; }
case $T in 2b) M=Qwen3.5-2B ;; 9b) M=Qwen3.5-9B ;; *) M=Qwen3.5-4B ;; esac
[ -f "$W/$M-Q4_K_M.gguf" ] || curl -sL --retry 4 -o "$W/$M-Q4_K_M.gguf" "https://huggingface.co/unsloth/$M-GGUF/resolve/main/$M-Q4_K_M.gguf"
# 2) le banc (le journal d'OMNIS utilise Windows : un remplaçant minimal pour Linux)
mkdir -p "$W/shim/core"
cat > "$W/shim/core/Log.hpp" <<'H'
#pragma once
#include <cstdio>
#include <format>
#include <string>
#include <string_view>
namespace companion::log {
inline void Raw(std::string_view t) { std::fwrite(t.data(), 1, t.size(), stderr); }
template <class... A> void Info(std::format_string<A...> f, A&&... a) { std::fprintf(stderr, "[omnis] %s\n", std::format(f, std::forward<A>(a)...).c_str()); }
inline std::string Narrow(std::wstring_view w) { std::string s; for (wchar_t c : w) s += c < 128 ? static_cast<char>(c) : '?'; return s; }
inline void SetCurrentThreadName(const wchar_t*) noexcept {}
}
inline void OutputDebugStringA(const char*) {}
H
JSON=${JSON_INCLUDE:-$W/json/single_include}
[ -d "$JSON" ] || git clone -q --depth 1 https://github.com/nlohmann/json "$W/json"
I="-I $W/shim -I $R/src -I $JSON -I $W/llama.cpp/include -I $W/llama.cpp/ggml/include -I $W/llama.cpp/tools/mtmd"
g++ -std=c++20 -O2 -DCOMPANION_WITH_LLAMA=1 -DCOMPANION_WITH_MTMD=1 -c $I "$R/src/core/LocalBrain.cpp" -o "$W/LocalBrain.o"
g++ -std=c++20 -O2 -fopenmp $I "$R/tools/sim/partietest.cpp" "$W/LocalBrain.o" "$B/tools/mtmd/libmtmd.a" "$B/src/libllama.a" "$B/ggml/src/libggml.a" \
  "$B/ggml/src/libggml-cpu.a" "$B/ggml/src/libggml-base.a" "$B/vendor/wuffs/libvendor-wuffs.a" "$B/vendor/hash/libvendor-hash.a" -lpthread -ldl -o "$W/partietest"
# 3) le faux TikTok, puis la vraie veille dessus (sans son pour toi, Whisper pour lui)
python3 "$R/tools/sim/partietest/faux_tiktok.py" "$W/site" 8765 > "$W/site.log" 2>&1 & SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
for _ in $(seq 120); do grep -q "prêt" "$W/site.log" 2>/dev/null && break; sleep 1; done
rm -rf "$W/pont"
python3 "$R/tools/veille/omnis_veille.py" --heures 1 --pont "$W/pont" --requetes "fl studio" --sans-fil --par-tour 20 --max-videos 20 --headless \
  --base http://127.0.0.1:8765 --pauses 0 --whisper small --regard-max 25 | tee "$W/veille.log"
# 4) OMNIS étudie, apprend, teste
"$W/partietest" "$R/assets" "$W/pont" "$W/$M-Q4_K_M.gguf" "$W/site/verite.json" "$W/rapport.md" "$(nproc)" 2> "$W/omnis.log"
echo "Rapport : $W/rapport.md"
