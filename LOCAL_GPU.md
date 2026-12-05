# AI try-on lokal: foto dari APK → Python GPU → hasil balik APK

**Tidak punya laptop?** Pakai jalur gratis di `FREE_NO_LAPTOP.md` (HF Spaces / Colab).

Model open-source kelas try-on berbayar (Leffa, IDM-VTON, dll.) **wajib GPU**.  
HP hanya kirim foto & terima hasil — kerja berat di cloud/PC.

## Alur

```
[APK di HP]
   │  1. user pilih foto + baju
   │  2. POST foto ke http://IP-PC:7861/tryon/multi
   ▼
[PC + GPU NVIDIA]
   │  services/vton/server.py (Python)
   │  → Leffa Gradio :7860
   │  3. generate fotorealistik
   ▼
[APK di HP]
      4. terima imageUrl → tampil di Try-On
```

## Setup PC (sekali)

```bash
cd services/vton
./setup_local_gpu.sh

# Terminal 1 — engine Leffa
cd Leffa && source .venv/bin/activate && python app.py

# Terminal 2 — API untuk APK
LEFFA_LOCAL_URL=http://127.0.0.1:7860 python3 server.py
```

Cek di browser PC: `http://127.0.0.1:7861/health` harus `ok`.

## Hubungkan APK

1. Download APK: https://github.com/alkareemco/LemariFit/releases/latest  
2. Di app → **AI Lokal** → `http://192.168.x.x:7861` (IP LAN PC)  
3. **Simpan & Tes** harus hijau  
4. Generate di tab Try-On → foto dikirim ke Python → hasil balik ke APK  

Atau bake URL lewat secret Actions `VITE_API_BASE_URL` lalu rebuild.

## Model open-source

| Model | Repo | Butuh |
|---|---|---|
| **Leffa** (default) | https://github.com/franciszzj/Leffa | GPU ~8GB+ |
| **IDM-VTON** | https://github.com/yisol/IDM-VTON | GPU |
| **CatVTON** | https://github.com/Zheng-Chong/CatVTON | GPU (&lt;8GB bisa) |
| **OOTDiffusion** | https://github.com/levihsu/OOTDiffusion | GPU |

Tanpa PC GPU: APK tetap bisa online ke HF Spaces, tapi ada kuota ZeroGPU harian.
