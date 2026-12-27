# SKD CPNS 2026 — Static Data Host

Host data statis (28 shard JSON, 175 gambar WebP Figural & fallback Deret, `manifest.json`, Radar TKP v3, dan dokumen panduan) untuk aplikasi latihan **SKD CPNS 2026** (TWK · TIU · TKP) berbasis lookup deterministik tanpa ML.

## Struktur
- `index.html` — UI mandiri tanpa build step (kompatibel same-origin & cross-origin Google AI Studio).
- `_headers` — Konfigurasi CORS (`Access-Control-Allow-Origin: *`) & cache Cloudflare Pages / Netlify.
- `data/` — `manifest.json` (12.745 total soal / 12.736 unik), 28 shard JSON, `radar_tkp_v3_cheatsheet.json`, `radar_tkp_v3_web.json`, `radar_tkp_v3.js`, `KITAB_CARA_PINTAS_SKD2026.md`, `peta_belajar_skd2026.md`.
- `assets/vlm/` — 175 file WebP untuk soal Figural dan fallback Deret.
- `vlm_asset_map.json` — Pemetaan aset VLM ke path relatif `assets/vlm/*.webp`.

## Deploy ke Cloudflare Pages (Gratis & Unlimited Bandwidth)
- **Production branch:** `main`
- **Framework preset:** `None`
- **Build command:** *(kosong)*
- **Build output directory:** `/`

Setelah aktif, gunakan base URL `https://<nama-proyek>.pages.dev` di aplikasi Google AI Studio (lewat panel **Sumber Data** atau query `?dataBase=https://<nama-proyek>.pages.dev`).

## Verifikasi CORS
```bash
curl -I https://<nama-proyek>.pages.dev/data/manifest.json
```
Pastikan muncul header `access-control-allow-origin: *`.
