# Generative VTON open-source (Leffa / IDM / OOT)

## Kenapa tidak “langsung di HP tanpa batas”?

Try-on fotorealistik kelas berbayar = **model diffusion** (Leffa, IDM-VTON, CatVTON).  
Itu **butuh GPU NVIDIA**. CPU HP / VM tanpa GPU tidak akan menyamai kualitas itu.

Yang bisa unlimited + realistis:

1. Install Leffa di **PC/laptop ber-GPU** (`./setup_local_gpu.sh`)
2. Jalankan proxy `server.py` di port **7861**
3. Di LemariFit (APK/web) → **AI Lokal** → isi `http://IP-PC:7861`

## Proxy (selalu jalan di mesin GPU)

```bash
pip install -r requirements.txt
# pakai Leffa lokal:
LEFFA_LOCAL_URL=http://127.0.0.1:7860 python3 server.py
# atau fallback ke HF Spaces ZeroGPU (ada kuota harian):
python3 server.py
```

Fallback otomatis: **Leffa → IDM-VTON → OOTDiffusion**.

## Install Leffa di GPU lokal

```bash
./setup_local_gpu.sh
```

Atau Docker (butuh nvidia-container-toolkit):

```bash
git clone --depth 1 https://github.com/franciszzj/Leffa.git
docker compose up --build
```

Lihat juga `/LOCAL_GPU.md` di root repo.
