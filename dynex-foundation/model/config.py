"""Small, explicit configuration for the first DYNEX decoder model."""
from dataclasses import dataclass


@dataclass(frozen=True)
class DynexConfig:
    vocab_size: int = 512
    context_length: int = 128
    d_model: int = 64
    num_heads: int = 4
    num_layers: int = 2
    d_ff: int = 256
    seed: int = 20261129

    def __post_init__(self):
        if self.vocab_size < 256:
            raise ValueError("vocab_size must cover the 256 byte tokens")
        if self.context_length < 1:
            raise ValueError("context_length must be positive")
        if self.d_model < 1 or self.num_heads < 1:
            raise ValueError("model dimensions must be positive")
        if self.d_model % self.num_heads:
            raise ValueError("d_model must be divisible by num_heads")
        if self.num_layers < 1 or self.d_ff < 1:
            raise ValueError("num_layers and d_ff must be positive")
