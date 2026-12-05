# Tanpa laptop — cara gratis paling realistis

Tidak ada AI try-on fotorealistik **gratis + unlimited 24 jam** tanpa GPU.  
Yang paling realistis kalau kamu **hanya punya HP**:

## Opsi 1 (disarankan): APK → Hugging Face Spaces

```
APK di HP  →  kirim foto  →  Leffa/IDM di HF (GPU gratis)  →  hasil balik ke APK
```

1. Merge/push ke `main` → unduh APK:  
   https://github.com/alkareemco/LemariFit/releases/latest  
2. Buat akun **Hugging Face gratis** → Settings → Access Tokens → buat token  
3. Di repo GitHub → **Settings → Secrets → Actions** → tambah secret `HF_TOKEN`  
4. Jalankan ulang workflow **Build LemariFit Android APK** (atau push kecil ke `main`)  
5. Install APK baru → mode **Generatif AI** → generate (internet wajib)

**Batas realistis:** ZeroGPU gratis ~**2–5 menit GPU / hari** (lebih enak kalau ada `HF_TOKEN`).  
Habis kuota → tunggu reset harian, atau pakai Opsi 2.

Tidak perlu isi **AI Lokal**. APK sudah memanggil Spaces sendiri.

## Opsi 2: Google Colab gratis (GPU pinjam, dari browser HP)

Kalau kuota HF habis / mau sesi GPU sendiri sebentar:

1. Buka notebook: `services/vton/LemariFit_Free_Colab.ipynb` di Google Colab (Chrome HP)  
2. Runtime → **GPU** → jalankan semua cell  
3. Salin URL `https://….trycloudflare.com` yang muncul  
4. Di APK → **AI Lokal** → tempel URL itu → **Simpan & Tes**  
5. Generate → foto dikirim ke Colab → hasil balik ke APK  

**Batas:** Colab free bisa putus, antre GPU, dan tidak 24 jam. Tab Colab harus tetap terbuka.

## Yang tidak realistis gratis

| Harapan | Kenyataan |
|---|---|
| Unlimited di HP saja | Diffusi try-on butuh GPU cloud/PC |
| GitHub Actions jadi server GPU | Actions cuma build APK, tidak host GPU |
| Kualitas berbayar tanpa batas gratis | Perlu GPU milik sendiri / sewa |

## Ringkas

- **Tanpa laptop, harian:** Opsi 1 (APK + `HF_TOKEN`)  
- **Tambahan sesi GPU gratis:** Opsi 2 (Colab)  
- **Unlimited:** baru perlu PC/sewa GPU (`LOCAL_GPU.md`)
