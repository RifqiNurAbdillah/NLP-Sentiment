"""Unit tests for Hub loading; integration_hub.py exercises real downloads."""
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from backend import app as module


class HubSourceTests(unittest.TestCase):
    def test_both_models_use_verified_hub_subfolders(self):
        expected = {
            "indobert-p1": "model_indobert_p1_terbaik",
            "nusabert": "model_nusabert_terbaik",
        }
        for key, subfolder in expected.items():
            with self.subTest(model=key):
                self.assertEqual(module.MODEL_SPECS[key].get("subfolder"), subfolder)
                self.assertEqual(module.registry[key].repo_id, "RNAGASS/testing")
                self.assertEqual(len(module.registry[key].revision), 40)

    def test_loader_passes_repo_revision_and_subfolder_to_transformers(self):
        import transformers
        for key, spec in module.MODEL_SPECS.items():
            with self.subTest(model=key):
                model = module.SentimentModel(key, spec["name"], spec["base"], spec["subfolder"])
                with patch.object(transformers.AutoTokenizer, "from_pretrained") as tokenizer, patch.object(
                    transformers.AutoModelForSequenceClassification, "from_pretrained"
                ) as classifier, patch.object(model, "_infer"):
                    classifier.return_value.config.id2label = module.ID2LABEL
                    model.load()
                    self.assertEqual(model.status, "ready", model.error)
                    tokenizer.assert_called_once_with(
                        "RNAGASS/testing", subfolder=spec["subfolder"],
                        revision=module.HF_MODEL_REVISION, trust_remote_code=False,
                    )
                    classifier.assert_called_once_with(
                        "RNAGASS/testing", subfolder=spec["subfolder"],
                        revision=module.HF_MODEL_REVISION, trust_remote_code=False,
                        use_safetensors=True,
                    )

    def test_download_failure_does_not_return_fake_predictions(self):
        import transformers
        model = module.SentimentModel("indobert-p1", "IndoBERT p1", "base", "missing")
        with patch.object(transformers.AutoTokenizer, "from_pretrained", side_effect=OSError("download failed")):
            model.load()
        self.assertEqual(model.status, "error")
        self.assertIn("download failed", model.error)
        with self.assertRaises(RuntimeError):
            model.predict("teks uji")


if __name__ == "__main__":
    unittest.main()
