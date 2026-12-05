# APK download + foto diproses Python GPU + hasil balik ke APK

Ini skema yang kamu mau:

```
1) GitHub Actions  →  build APK  →  Releases (download)
2) HP (APK)        →  kirim foto + baju  →  Python GPU (PC)
3) Python GPU      →  hasil try-on       →  balik ke APK (ditampilkan)
```

GitHub Actions **hanya** bikin & upload APK.  
GPU **tidak** jalan di Actions — harus di PC NVIDIA (atau RunPod/Colab) yang kamu hidupkan.

## Link download APK (setelah merge ke main)

https://github.com/alkareemco/LemariFit/releases/latest

## Cara pakai (putaran foto → Python → APK)

### A. Di PC ber-GPU (sekali setup)

```bash
cd services/vton
./setup_local_gpu.sh
# terminal 1 — model Leffa
cd Leffa && source .venv/bin/activate && python app.py
# terminal 2 — API yang APK panggil
LEFFA_LOCAL_URL=http://127.0.0.1:7860 python3 server.py
```

Server Python mendengar di **port 7861**. Pastikan HP & PC satu WiFi.

### B. Di APK

1. Install APK dari Releases  
2. Buka **AI Lokal** → isi `http://IP-PC-KAMU:7861` → **Simpan & Tes**  
3. Mode **Generatif AI** → pilih foto + outfit → Generate  

Alur di dalam app:

1. APK mengirim foto tubuh + foto baju ke `POST /tryon/multi`  
2. `services/vton/server.py` (Python) jalanin Leffa di GPU  
3. Server balas `imageUrl` (JPEG base64)  
4. APK tampilkan hasilnya di layar Try-On  

Tanpa URL AI Lokal, APK jatuh ke Hugging Face Spaces (ada kuota harian).

## Secrets Actions (opsional)

| Secret | Fungsi |
|---|---|
| `HF_TOKEN` | Kuota ZeroGPU lebih besar kalau tanpa PC GPU |
| `VITE_API_BASE_URL` | Bake URL server GPU ke APK (tanpa isi manual di app) |
| `GEMINI_API_KEY` | Stylist cloud (opsional) |

Detail setup GPU: `LOCAL_GPU.md`.
