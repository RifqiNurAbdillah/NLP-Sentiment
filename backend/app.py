"""Backend klasifikasi sentimen tweet/komentar berbahasa Indonesia.

Model diunduh dari Hugging Face Hub RNAGASS/testing dan disimpan di cache
Hugging Face di luar folder proyek. Tidak membutuhkan folder model lokal.

Jalankan dari folder proyek:
    python -m uvicorn backend.app:app --port 8000
"""
from __future__ import annotations

import html as html_lib
import json
import os
import re
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent            # .../nlp-demo/backend
HF_MODEL_REPO = os.getenv("HF_MODEL_REPO", "RNAGASS/testing")
# Pin versi yang telah diperiksa agar perubahan main tidak mengganti model diam-diam.
HF_MODEL_REVISION = os.getenv("HF_MODEL_REVISION", "3ce990bf9d145ca42293accf1aa2b7bea8f6e2c1")
FRONTEND_DIR = BASE_DIR.parent / "frontend"
METRICS_FILE = BASE_DIR / "data" / "metrics.json"

MAX_LENGTH = int(os.getenv("MAX_LENGTH", "128"))
ID2LABEL = {0: "negative", 1: "neutral", 2: "positive"}

MODEL_SPECS: dict[str, dict[str, Any]] = {
    "indobert-p1": {
        "name": "IndoBERT p1",
        "base": "indobenchmark/indobert-base-p1",
        "subfolder": "model_indobert_p1_terbaik",
    },
    "nusabert": {
        "name": "NusaBERT",
        "base": "LazarusNLP/NusaBERT-base",
        "subfolder": "model_nusabert_terbaik",
    },
}


# ---------------------------------------------------------------------------
# Preprocessing — harus sama persis dengan cleaning_tweet_indobert_p1 di train.ipynb
# ---------------------------------------------------------------------------
def cleaning_tweet(teks: str) -> str:
    """Bersihkan teks komentar menjadi bentuk yang dipakai saat training."""
    if not isinstance(teks, str):
        return ""
    teks = html_lib.unescape(teks)
    teks = re.sub(r"\bRT\b\s*:?", " ", teks, flags=re.IGNORECASE)
    teks = re.sub(r"https?://\S+|www\.\S+", " ", teks)
    teks = re.sub(r"@\w+", " ", teks)
    teks = re.sub(r"\S+@\S+", " ", teks)
    teks = re.sub(r"<[^>]+>", " ", teks)
    teks = re.sub(r"#(\w+)", r"\1", teks)
    teks = teks.lower()
    teks = re.sub(r"[^a-z0-9\s!?.,'-]", " ", teks)
    teks = re.sub(r"([!?.,])\1{2,}", r"\1\1", teks)
    teks = re.sub(r"(.)\1{2,}", r"\1\1", teks)
    teks = re.sub(r"\s+", " ", teks)
    return teks.strip()


# ---------------------------------------------------------------------------
# Model registry
# ---------------------------------------------------------------------------
class SentimentModel:
    """Wrapper model dari Hub, memakai cache standar huggingface_hub."""

    def __init__(self, key: str, name: str, base: str, subfolder: str) -> None:
        self.key = key
        self.name = name
        self.base = base
        self.repo_id = HF_MODEL_REPO
        self.revision = HF_MODEL_REVISION
        self.subfolder = subfolder
        self.status = "not_loaded"          # not_loaded | ready | error
        self.error: str | None = None
        self.tokenizer = None
        self.model = None
        self.labels: list[str] = ["negative", "neutral", "positive"]
        self.device = "cpu"
        self._lock = threading.Lock()

    def load(self) -> None:
        try:
            import torch
            from transformers import AutoModelForSequenceClassification, AutoTokenizer

            # Repo publik: tidak memerlukan token. Repo privat: set HF_TOKEN di host.
            # Tidak memakai local_dir sehingga bobot tidak masuk folder source/GitHub.
            options = {
                "subfolder": self.subfolder,
                "revision": self.revision,
                "trust_remote_code": False,
            }
            self.tokenizer = AutoTokenizer.from_pretrained(self.repo_id, **options)
            self.model = AutoModelForSequenceClassification.from_pretrained(
                self.repo_id, use_safetensors=True, **options
            )
            self.model.eval()

            id2label = getattr(self.model.config, "id2label", None) or {}
            self.labels = [
                str(id2label.get(i, ID2LABEL[i])) for i in range(max(len(id2label), 3))
            ]

            self.device = "cuda" if torch.cuda.is_available() else "cpu"
            self.model.to(self.device)

            # warmup supaya prediksi pertama tidak menghitung biaya inisialisasi
            self._infer("warmup model")
            self.status = "ready"
            self.error = None
        except Exception as exc:  # noqa: BLE001
            self.model = None
            self.tokenizer = None
            self.status = "error"
            self.error = f"{type(exc).__name__}: {exc}"[:400]

    def _infer(self, clean_text: str) -> dict[str, Any]:
        import torch

        enc = self.tokenizer(
            clean_text,
            truncation=True,
            max_length=MAX_LENGTH,
            padding=False,
            return_tensors="pt",
        )
        enc = {k: v.to(self.device) for k, v in enc.items()}
        with torch.no_grad():
            logits = self.model(**enc).logits[0]
            probs_t = torch.softmax(logits.float(), dim=-1).cpu().tolist()

        probs = [
            {"label": self.labels[i] if i < len(self.labels) else ID2LABEL[i], "score": float(p)}
            for i, p in enumerate(probs_t)
        ]
        probs.sort(key=lambda x: x["score"], reverse=True)
        return {"label": probs[0]["label"], "score": probs[0]["score"], "probs": probs}

    def predict(self, text: str) -> dict[str, Any]:
        if self.status != "ready" or self.model is None or self.tokenizer is None:
            raise RuntimeError(self.error or f"model {self.key} belum siap")

        clean_text = cleaning_tweet(text)
        if not clean_text:
            raise ValueError("Teks kosong setelah preprocessing (hanya mention/URL/simbol).")

        token_count = len(self.tokenizer(clean_text, truncation=False)["input_ids"])
        with self._lock:
            out = self._infer(clean_text)

        return {
            "label": out["label"],
            "score": round(out["score"], 4),
            "probs": [{"label": p["label"], "score": round(p["score"], 4)} for p in out["probs"]],
            "clean_text": clean_text,
            "tokens": token_count,
            "truncated": token_count > MAX_LENGTH,
            "model": self.key,
            "model_name": self.name,
        }

    def info(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "name": self.name,
            "base": self.base,
            "repo_id": self.repo_id,
            "revision": self.revision,
            "subfolder": self.subfolder,
            "status": self.status,
            "labels": self.labels,
            "device": self.device,
            "max_length": MAX_LENGTH,
            "error": self.error,
        }


registry: dict[str, SentimentModel] = {
    key: SentimentModel(key, spec["name"], spec["base"], spec["subfolder"])
    for key, spec in MODEL_SPECS.items()
}

metrics_cache: dict[str, Any] | None = None


def load_metrics() -> dict[str, Any] | None:
    global metrics_cache
    if metrics_cache is None and METRICS_FILE.exists():
        metrics_cache = json.loads(METRICS_FILE.read_text(encoding="utf-8"))
    return metrics_cache


@asynccontextmanager
async def lifespan(_: FastAPI):
    for model in registry.values():
        model.load()
    load_metrics()
    yield


app = FastAPI(title="Klasifikasi Sentimen API", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Skema & endpoint
# ---------------------------------------------------------------------------
ModelKey = Literal["indobert-p1", "nusabert"]


class PredictIn(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    model: ModelKey = "indobert-p1"


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok" if any(m.status == "ready" for m in registry.values()) else "degraded",
        "models": [m.info() for m in registry.values()],
    }


@app.get("/api/metrics")
def api_metrics() -> JSONResponse:
    data = load_metrics()
    if data is None:
        raise HTTPException(status_code=404, detail="metrics.json belum dibuat")
    return JSONResponse(data)


@app.post("/predict")
def predict(body: PredictIn) -> JSONResponse:
    model = registry[body.model]
    if model.status != "ready":
        raise HTTPException(
            status_code=503,
            detail=f"Model {model.name} tidak tersedia: {model.error or model.status}",
        )

    start = time.perf_counter()
    try:
        result = model.predict(body.text)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    payload = {
        **result,
        "latency_ms": round((time.perf_counter() - start) * 1000, 1),
    }
    return JSONResponse(payload)


# Frontend statis disajikan di "/" (dipasang paling akhir agar API tetap prioritas).
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
