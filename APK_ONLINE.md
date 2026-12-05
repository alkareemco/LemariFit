# APK online (gratis, tanpa laptop)

## Paling realistis tanpa laptop

```
Download APK  →  Generatif AI  →  foto ke Hugging Face (Leffa/IDM)  →  hasil di APK
```

1. Unduh: https://github.com/alkareemco/LemariFit/releases/latest  
2. Secret repo `HF_TOKEN` (akun HF gratis) → rebuild APK  
3. Generate dengan internet  

Detail + batas kuota + opsi Colab: **`FREE_NO_LAPTOP.md`**

## Alur lengkap (kalau punya GPU / Colab)

```
APK  →  kirim foto  →  Python GPU (PC / Colab)  →  imageUrl balik ke APK
```

- PC NVIDIA: `LOCAL_GPU.md`  
- Colab gratis dari HP: `services/vton/LemariFit_Free_Colab.ipynb` → tempel URL di **AI Lokal**

## Secrets Actions

| Secret | Wajib? | Fungsi |
|---|---|---|
| `HF_TOKEN` | Disarankan | Kuota ZeroGPU lebih besar |
| `VITE_API_BASE_URL` | Opsional | Bake URL Colab/PC ke APK |
| `GEMINI_API_KEY` | Opsional | Stylist cloud |

GitHub Actions **hanya** build & upload APK — bukan server GPU.
