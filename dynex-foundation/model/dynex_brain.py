"""DYNEX's first decoder-only Transformer, initialized from random weights.

This is an educational, small-scale reference implementation using NumPy.
It does not load pretrained weights, contact an external model API, or claim
to be trained. Training and a production inference runtime are later steps.
"""
from __future__ import annotations

import math
import numpy as np

try:
    from .config import DynexConfig
except ImportError:  # also allow running this file directly from its folder
    from config import DynexConfig


def _softmax(values: np.ndarray, axis: int = -1) -> np.ndarray:
    shifted = values - np.max(values, axis=axis, keepdims=True)
    exp_values = np.exp(shifted)
    return exp_values / np.sum(exp_values, axis=axis, keepdims=True)


class Linear:
    def __init__(self, rng: np.random.Generator, in_dim: int, out_dim: int):
        scale = math.sqrt(2.0 / (in_dim + out_dim))
        self.weight = rng.normal(0.0, scale, (in_dim, out_dim)).astype(np.float32)
        self.bias = np.zeros((out_dim,), dtype=np.float32)

    def __call__(self, x: np.ndarray) -> np.ndarray:
        return x @ self.weight + self.bias


class LayerNorm:
    def __init__(self, width: int, epsilon: float = 1e-5):
        self.gamma = np.ones((width,), dtype=np.float32)
        self.beta = np.zeros((width,), dtype=np.float32)
        self.epsilon = epsilon

    def __call__(self, x: np.ndarray) -> np.ndarray:
        mean = np.mean(x, axis=-1, keepdims=True)
        variance = np.mean((x - mean) ** 2, axis=-1, keepdims=True)
        normalized = (x - mean) / np.sqrt(variance + self.epsilon)
        return normalized * self.gamma + self.beta


class CausalSelfAttention:
    def __init__(self, config: DynexConfig, rng: np.random.Generator):
        self.width = config.d_model
        self.heads = config.num_heads
        self.head_width = self.width // self.heads
        self.query = Linear(rng, self.width, self.width)
        self.key = Linear(rng, self.width, self.width)
        self.value = Linear(rng, self.width, self.width)
        self.output = Linear(rng, self.width, self.width)

    def __call__(self, x: np.ndarray) -> np.ndarray:
        batch, length, width = x.shape
        q = self.query(x).reshape(batch, length, self.heads, self.head_width).transpose(0, 2, 1, 3)
        k = self.key(x).reshape(batch, length, self.heads, self.head_width).transpose(0, 2, 1, 3)
        v = self.value(x).reshape(batch, length, self.heads, self.head_width).transpose(0, 2, 1, 3)

        scores = (q @ k.transpose(0, 1, 3, 2)) / math.sqrt(self.head_width)
        # A token may attend to itself and earlier tokens, never future tokens.
        future_mask = np.triu(np.ones((length, length), dtype=bool), k=1)
        scores = np.where(future_mask[None, None, :, :], -1e9, scores)
        weights = _softmax(scores, axis=-1)
        attended = weights @ v
        attended = attended.transpose(0, 2, 1, 3).reshape(batch, length, width)
        return self.output(attended)


class FeedForward:
    def __init__(self, config: DynexConfig, rng: np.random.Generator):
        self.up = Linear(rng, config.d_model, config.d_ff)
        self.down = Linear(rng, config.d_ff, config.d_model)

    def __call__(self, x: np.ndarray) -> np.ndarray:
        hidden = self.up(x)
        # GELU approximation.
        gelu = 0.5 * hidden * (1.0 + np.tanh(
            math.sqrt(2.0 / math.pi) * (hidden + 0.044715 * hidden ** 3)
        ))
        return self.down(gelu)


class TransformerBlock:
    def __init__(self, config: DynexConfig, rng: np.random.Generator):
        self.norm_attention = LayerNorm(config.d_model)
        self.attention = CausalSelfAttention(config, rng)
        self.norm_feedforward = LayerNorm(config.d_model)
        self.feedforward = FeedForward(config, rng)

    def __call__(self, x: np.ndarray) -> np.ndarray:
        x = x + self.attention(self.norm_attention(x))
        x = x + self.feedforward(self.norm_feedforward(x))
        return x


class DynexBrain:
    """Decoder-only language-model architecture with fresh random parameters."""

    def __init__(self, config: DynexConfig | None = None):
        self.config = config or DynexConfig()
        rng = np.random.default_rng(self.config.seed)
        scale = 0.02
        self.token_embedding = rng.normal(
            0.0, scale, (self.config.vocab_size, self.config.d_model)
        ).astype(np.float32)
        self.position_embedding = rng.normal(
            0.0, scale, (self.config.context_length, self.config.d_model)
        ).astype(np.float32)
        self.blocks = [
            TransformerBlock(self.config, rng)
            for _ in range(self.config.num_layers)
        ]
        self.final_norm = LayerNorm(self.config.d_model)
        self.language_head = Linear(rng, self.config.d_model, self.config.vocab_size)

    def __call__(self, token_ids: np.ndarray | list[int]) -> np.ndarray:
        ids = np.asarray(token_ids, dtype=np.int64)
        if ids.ndim == 1:
            ids = ids[None, :]
        if ids.ndim != 2:
            raise ValueError("token_ids must be a 1D or 2D array")
        if ids.shape[1] == 0:
            raise ValueError("input sequence cannot be empty")
        if ids.shape[1] > self.config.context_length:
            raise ValueError("input exceeds configured context_length")
        if np.any(ids < 0) or np.any(ids >= self.config.vocab_size):
            raise ValueError("token id is outside the configured vocabulary")

        positions = np.arange(ids.shape[1])
        x = self.token_embedding[ids] + self.position_embedding[positions][None, :, :]
        for block in self.blocks:
            x = block(x)
        return self.language_head(self.final_norm(x))

    def parameter_count(self) -> int:
        """Count all trainable scalar parameters in this reference model."""
        total = self.token_embedding.size + self.position_embedding.size
        for block in self.blocks:
            total += block.attention.query.weight.size + block.attention.query.bias.size
            total += block.attention.key.weight.size + block.attention.key.bias.size
            total += block.attention.value.weight.size + block.attention.value.bias.size
            total += block.attention.output.weight.size + block.attention.output.bias.size
            total += block.feedforward.up.weight.size + block.feedforward.up.bias.size
            total += block.feedforward.down.weight.size + block.feedforward.down.bias.size
            total += 4 * (self.config.d_model * 2)  # two LayerNorm gamma/beta pairs
        total += 2 * self.config.d_model  # final LayerNorm
        total += self.language_head.weight.size + self.language_head.bias.size
        return int(total)
