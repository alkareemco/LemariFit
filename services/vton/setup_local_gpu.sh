#!/usr/bin/env bash
# Install open-source Leffa (CVPR 2025) for LOCAL photorealistic try-on on NVIDIA GPU.
# This is the same quality class as paid virtual try-on — it needs a GPU.
#
# Requirements: NVIDIA GPU (~8GB+ VRAM recommended), Python 3.10, CUDA toolkit.
# After install, point LemariFit (web/APK) at: http://<PC-IP>:7861
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

if ! command -v nvidia-smi >/dev/null 2>&1; then
  echo ""
  echo "❌ Tidak ada NVIDIA GPU di mesin ini."
  echo "   Model Leffa/IDM-VTON/CatVTON BUTUH GPU supaya hasilnya fotorealistik."
  echo "   Opsi:"
  echo "   1) Jalankan script ini di PC/laptop Windows/Linux yang punya GPU NVIDIA"
  echo "   2) Atau sewa GPU murah (RunPod / Vast.ai / Google Colab)"
  echo "   3) Lalu isi URL server itu di LemariFit → Settings → Server AI Lokal"
  echo ""
  exit 1
fi

echo "==> GPU terdeteksi:"
nvidia-smi --query-gpu=name,memory.total --format=csv,noheader || true

if [[ ! -d Leffa ]]; then
  echo "==> Clone Leffa (open-source, CVPR 2025)..."
  git clone --depth 1 https://github.com/franciszzj/Leffa.git
fi

cd Leffa

if [[ ! -d .venv ]]; then
  echo "==> Buat virtualenv Python..."
  python3 -m venv .venv
fi
# shellcheck disable=SC1091
source .venv/bin/activate
pip install -U pip wheel
pip install -r requirements.txt

echo ""
echo "==> Download model weights (pertama kali bisa besar, beberapa GB)..."
python - <<'PY'
from huggingface_hub import snapshot_download
import os
os.makedirs("ckpts", exist_ok=True)
print("Downloading franciszzj/Leffa …")
snapshot_download(repo_id="franciszzj/Leffa", local_dir="ckpts", local_dir_use_symlinks=False)
print("Done.")
PY

echo ""
echo "✅ Leffa terpasang."
echo ""
echo "Jalankan Gradio Leffa (port 7860):"
echo "  cd $ROOT/Leffa && source .venv/bin/activate && python app.py"
echo ""
echo "Di terminal lain, jalankan proxy LemariFit (port 7861):"
echo "  cd $ROOT && LEFFA_LOCAL_URL=http://127.0.0.1:7860 python3 server.py"
echo ""
echo "Lalu di LemariFit (web/APK) Settings → Server AI Lokal:"
echo "  http://<IP-PC-kamu>:7861"
echo "  (HP & PC harus satu WiFi; izinkan firewall port 7861)"
echo ""
