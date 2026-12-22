"""Real Hub download + inference + HTTP regression checks. Run from project root.

    python -m tests.integration_hub  (or python tests/integration_hub.py)
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from backend.app import app


def main():
    with TestClient(app) as client:
        health = client.get("/health")
        print("HEALTH", health.status_code, health.text, flush=True)
        assert health.status_code == 200
        assert len(health.json()["models"]) == 2
        assert all(m["status"] == "ready" for m in health.json()["models"])
        assert all(m["repo_id"] == "RNAGASS/testing" for m in health.json()["models"])
        for model in ("indobert-p1", "nusabert"):
            response = client.post("/predict", json={
                "text": "Pelayanannya bagus sekali, saya sangat puas!", "model": model,
            })
            print("PREDICT", model, response.status_code, response.text, flush=True)
            assert response.status_code == 200
            body = response.json()
            assert body["model"] == model
            assert len(body["probs"]) == 3
            assert abs(sum(p["score"] for p in body["probs"]) - 1) < 0.001
            assert body["clean_text"] == "pelayanannya bagus sekali, saya sangat puas!"
            assert body["tokens"] == 10
            assert client.post("/predict", json={"text": "@patrick", "model": model}).status_code == 422
        assert client.post("/predict", json={"text": "uji", "model": "invalid"}).status_code == 422
        assert client.get("/api/metrics").status_code == 200
        html = client.get("/")
        assert html.status_code == 200
        assert "Analisis Sentimen 100 Hari Prabowo" in html.text
        for asset in ("/app.js", "/styles.css"):
            assert client.get(asset).status_code == 200
    print("PASS: real Hub models, predictions, validation, metrics, frontend and assets", flush=True)


if __name__ == "__main__":
    main()
