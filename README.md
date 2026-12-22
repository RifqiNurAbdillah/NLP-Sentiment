# Analisis Sentimen 100 Hari Prabowo

Dashboard HTML/CSS/JS + FastAPI. Versi ini **tidak menyertakan bobot model**
dan tidak bergantung pada folder model di PC pembuat. Frontend, preprocessing,
format prediksi, serta metrik evaluasi tersimpan dipertahankan dari versi asli.

## Sumber model

Repo publik: https://huggingface.co/RNAGASS/testing

- IndoBERT p1: `model_indobert_p1_terbaik`
- NusaBERT: `model_nusabert_terbaik`
- Revision dipin: `3ce990bf9d145ca42293accf1aa2b7bea8f6e2c1`

Backend mengambil config, tokenizer, dan `model.safetensors` dari Hub pada
startup pertama. Bobot disimpan di cache standar Hugging Face (di luar repo),
bukan ke folder proyek. Startup berikutnya memakai cache; akses jaringan
mungkin tetap diperlukan untuk pemeriksaan metadata. Total unduhan bobot hampir
1 GB. Cache hilang pada host ephemeral berarti model perlu diunduh lagi.
`training_args.bin` tidak diperlukan untuk inference dan tidak dimuat.
Tidak ada fallback prediksi keyword. Jika unduhan/loading gagal, lihat error
pada `/health`; `/predict` model tersebut mengembalikan HTTP 503.

Repo saat ini publik, jadi token tidak dibutuhkan. Jika kelak privat, simpan
`HF_TOKEN` pada secret hosting; jangan masukkan token ke kode atau frontend.

## Struktur

```
backend/app.py                FastAPI + pemuatan dari Hub
backend/data/metrics.json     metrik evaluasi yang sudah ada
backend/requirements.txt      dependensi runtime
frontend/                     dashboard asli (judul terbaru)
tests/                        unit + integrasi unduhan nyata
requirements-dev.txt          dependensi pengujian
.env.example                  contoh konfigurasi, tidak dimuat otomatis
.gitignore                    mencegah bobot/cache/secret ikut Git
run.bat                       peluncur Windows
```

Dataset mentah dan notebook tidak disertakan; inference/dashboard tidak
membutuhkannya. `metrics.json` tetap hasil evaluasi yang dibawa dari proyek asli,
bukan dihitung ulang setiap startup atau diklaim sebagai evaluasi baru.

## Menjalankan lokal

Gunakan Python 3.14 (diuji dengan 3.14.11) dan buat virtual environment:

```bash
python -m venv .venv
```

Windows Command Prompt:

```bat
.venv\Scripts\activate
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Linux:

```bash
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Buka http://127.0.0.1:8000/ setelah startup selesai. Di Windows, `run.bat`
memakai `.venv` jika tersedia, atau `python` dari PATH. Jika port 8000 masih
dipakai proyek asli, hentikan proyek itu atau gunakan `--port 8001`.

## Konfigurasi opsional

Set sebagai environment variable sistem/hosting; `.env.example` hanya referensi:

- `HF_MODEL_REPO`: default `RNAGASS/testing`.
- `HF_MODEL_REVISION`: default commit di atas. Set commit lain hanya setelah
  memverifikasi struktur, label, dan kesesuaian metrik. `main` mengikuti update.
- `HF_HOME`: lokasi cache writable di luar source; sebaiknya persistent volume.
- `HF_TOKEN`: hanya jika perlu akses repo privat.
- `MAX_LENGTH`: default `128`, sesuai versi asli.

## Deploy

Aplikasi ini tetap **FastAPI + HTML**, bukan aplikasi Streamlit dan belum
berisi konfigurasi pemisahan frontend Vercel. Cocok dijalankan sebagai satu
web service pada VPS/container yang mendukung dependensi Python/PyTorch.
Build: `python -m pip install -r backend/requirements.txt`.
Start (Linux; set PORT dari penyedia hosting):

```bash
python -m uvicorn backend.app:app --host 0.0.0.0 --port "${PORT:-8000}"
```

Butuh akses keluar ke Hugging Face, ruang cache untuk kedua model, waktu startup
untuk unduhan, dan RAM untuk kedua model + framework. File GitHub kecil **bukan**
berarti kebutuhan RAM runtime kecil. Untuk awal, pilih host dengan RAM sekitar
4 GB lalu ukur pemakaian aktual. Gunakan satu worker dahulu agar model tidak
terduplikasi per worker. Lindungi API publik dengan pembatasan akses/rate limit
sebelum dipakai ramai. Belum dilakukan deploy ke layanan eksternal.

## API

- `GET /health`: kesiapan kedua model, repo, revision, dan subfolder.
- `GET /api/metrics`: metrik dashboard yang tersimpan.
- `POST /predict`: JSON `{"text":"teks tweet", "model":"indobert-p1"}`.
  Pilihan model: `indobert-p1` atau `nusabert`. Teks hanya mention/URL -> 422.
- `GET /`: dashboard beserta aset statis.

## Pengujian

```bash
python -m pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
python tests/integration_hub.py
```

Tes integrasi terakhir benar-benar mengambil model dari Hub/cache lalu
menjalankan inference, validasi input, endpoint metrik, serta aset frontend.
Tidak melatih ulang model dan tidak mengubah kalibrasi skor.
