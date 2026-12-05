# APK online via GitHub Actions

## Alur

```
push ke main
   → GitHub Actions build APK
   → Release otomatis + link download
   → APK di HP online ke Leffa/IDM (HF Spaces)
```

**Link download tetap:**  
https://github.com/alkareemco/LemariFit/releases/latest

## Secrets yang perlu diisi (Repo → Settings → Secrets → Actions)

| Secret | Wajib? | Fungsi |
|---|---|---|
| `HF_TOKEN` | Disarankan | Token Hugging Face gratis → kuota ZeroGPU ~5 menit/hari (tanpa token ~2 menit) |
| `VITE_API_BASE_URL` | Opsional | URL backend/PC GPU (`https://api.xxx` atau `http://IP:7861`) untuk unlimited |
| `GEMINI_API_KEY` | Opsional | Stylist critique cloud |

Tanpa `VITE_API_BASE_URL`, APK **tetap online**: memanggil Leffa/IDM langsung dari HP.

## Setelah merge ke main

1. Tunggu Actions hijau
2. Buka **Releases** → unduh `lemarifit-debug.apk`
3. Install di Android (izinkan unknown sources)
4. Mode **Generatif AI** butuh internet

## Unlimited

GitHub Actions **tidak** bisa host GPU 24 jam. Untuk generate tanpa batas: jalankan Leffa di PC GPU (`LOCAL_GPU.md`) lalu isi **AI Lokal** di app, atau set `VITE_API_BASE_URL` ke server GPU kamu lalu rebuild APK.
