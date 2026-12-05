#!/usr/bin/env bash
# Optional: install open-source Leffa locally when you have an NVIDIA GPU.
# On this Cloud Agent VM there is no GPU — the app uses the free HF ZeroGPU
# Space (franciszzj/Leffa) through services/vton/server.py instead.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

if ! command -v nvidia-smi >/dev/null 2>&1; then
  echo "No NVIDIA GPU detected. Keep using the ZeroGPU Space proxy:"
  echo "  python3 server.py"
  exit 0
fi

if [[ ! -d Leffa ]]; then
  git clone --depth 1 https://github.com/franciszzj/Leffa.git
fi

cd Leffa
python3 -m venv .venv
source .venv/bin/activate
pip install -U pip
pip install -r requirements.txt
echo "Start local Gradio, then point the proxy at it:"
echo "  python app.py"
echo "  LEFFA_LOCAL_URL=http://127.0.0.1:7860 python ../server.py"
