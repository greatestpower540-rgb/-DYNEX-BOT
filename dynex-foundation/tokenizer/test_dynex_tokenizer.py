import tempfile
import unittest
from pathlib import Path

from dynex_tokenizer import DynexTokenizer, train_bpe


class DynexTokenizerTests(unittest.TestCase):
    def test_utf8_round_trip_for_multiple_languages(self):
        samples = [
            "Hello, DYNEX!",
            "Ẹ káàbọ̀ sí DYNEX.",
            "Ndewo, kedu?",
            "Sannu, ya kake?",
        ]
        tokenizer = train_bpe(samples, target_vocab_size=300)
        for sample in samples:
            self.assertEqual(tokenizer.decode(tokenizer.encode(sample)), sample)

    def test_save_and_load_preserves_encoding(self):
        tokenizer = train_bpe(["DYNEX learns from approved data.", "DYNEX learns."], 300)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "tokenizer.json"
            tokenizer.save(path)
            restored = DynexTokenizer.load(path)
            self.assertEqual(restored.encode("DYNEX learns."), tokenizer.encode("DYNEX learns."))
            self.assertEqual(restored.decode(restored.encode("DYNEX learns.")), "DYNEX learns.")

    def test_rejects_vocab_smaller_than_byte_base(self):
        with self.assertRaises(ValueError):
            train_bpe(["hello"], 200)


if __name__ == "__main__":
    unittest.main()
