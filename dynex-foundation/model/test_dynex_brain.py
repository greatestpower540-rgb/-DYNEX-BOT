import unittest
import numpy as np

from config import DynexConfig
from dynex_brain import DynexBrain


class DynexBrainTests(unittest.TestCase):
    def setUp(self):
        self.config = DynexConfig(
            vocab_size=300, context_length=16, d_model=16,
            num_heads=4, num_layers=2, d_ff=32, seed=7
        )
        self.brain = DynexBrain(self.config)

    def test_logits_have_expected_shape(self):
        logits = self.brain([65, 66, 67])
        self.assertEqual(logits.shape, (1, 3, self.config.vocab_size))
        self.assertTrue(np.isfinite(logits).all())

    def test_batched_inputs_work(self):
        logits = self.brain([[65, 66], [67, 68]])
        self.assertEqual(logits.shape, (2, 2, self.config.vocab_size))

    def test_initialization_is_repeatable_for_same_seed(self):
        other = DynexBrain(self.config)
        np.testing.assert_array_equal(
            self.brain.token_embedding, other.token_embedding
        )

    def test_different_seeds_create_different_initial_weights(self):
        other_config = DynexConfig(
            vocab_size=300, context_length=16, d_model=16,
            num_heads=4, num_layers=2, d_ff=32, seed=8
        )
        other = DynexBrain(other_config)
        self.assertFalse(np.array_equal(
            self.brain.token_embedding, other.token_embedding
        ))

    def test_rejects_invalid_input(self):
        with self.assertRaises(ValueError):
            self.brain([999])
        with self.assertRaises(ValueError):
            self.brain(list(range(17)))


if __name__ == "__main__":
    unittest.main()
