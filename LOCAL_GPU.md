# AI try-on lokal sehebat berbayar — pakai open-source Leffa

Ya, di internet **ada** AI open-source yang kualitasnya kelas virtual try-on berbayar:

| Model | Repo | Butuh |
|---|---|---|
| **Leffa** (CVPR 2025) | https://github.com/franciszzj/Leffa | GPU NVIDIA ~8GB+ |
| **IDM-VTON** | https://github.com/yisol/IDM-VTON | GPU |
| **CatVTON** | https://github.com/Zheng-Chong/CatVTON | GPU (&lt;8GB bisa) |
| **OOTDiffusion** | https://github.com/levihsu/OOTDiffusion | GPU |

Yang **tidak ada**: model sekelas itu yang jalan **cepat + fotorealistik di CPU HP saja** tanpa GPU. Diffusion try-on butuh VRAM.

## Skema yang benar untuk APK “generate terus tanpa batas”

```
[HP / APK LemariFit]  ──WiFi──►  [PC kamu + GPU NVIDIA]
                                  ├─ Leffa Gradio :7860
                                  └─ Proxy LemariFit :7861
```

1. Di **PC ber-GPU**, jalankan:
   ```bash
   cd services/vton
   ./setup_local_gpu.sh
   # terminal 1
   cd Leffa && source .venv/bin/activate && python app.py
   # terminal 2
   LEFFA_LOCAL_URL=http://127.0.0.1:7860 python3 server.py
   ```
2. Di **LemariFit** (web atau APK) buka **Settings → Server AI Lokal**, isi:
   `http://192.168.x.x:7861` (IP LAN PC kamu)
3. Mode **Generatif AI** → generate **tanpa kuota ZeroGPU**, sebanyak yang GPU kamu kuat.

Tanpa GPU sendiri, generate realistis lewat Hugging Face ZeroGPU tetap ada batas harian (~2–5 menit GPU).

## Cloud Agent / GitHub Actions

VM build & HP biasanya **tidak punya NVIDIA**. Di situ yang “local unlimited” hanya mode overlay cepat — bukan Leffa. Untuk kualitas Leffa, wajib mesin GPU (rumah / Colab / RunPod).
