"""DYNEX's own byte-level BPE tokenizer.

This implementation starts from the 256 UTF-8 byte values. It does not load
or reuse another model's vocabulary or weights. Train it only on data whose
licences and provenance have been reviewed.
"""
from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
from typing import Iterable

BASE_VOCAB_SIZE = 256


def _merge_pair(tokens: list[int], pair: tuple[int, int], new_id: int) -> list[int]:
    out: list[int] = []
    i = 0
    while i < len(tokens):
        if i + 1 < len(tokens) and (tokens[i], tokens[i + 1]) == pair:
            out.append(new_id)
            i += 2
        else:
            out.append(tokens[i])
            i += 1
    return out


class DynexTokenizer:
    """Byte-level BPE tokenizer with a vocabulary trained by DYNEX."""

    def __init__(self, merges: list[tuple[int, int]] | None = None):
        self.merges = list(merges or [])
        self.ranks = {pair: rank for rank, pair in enumerate(self.merges)}
        self.token_bytes: list[bytes] = [bytes([i]) for i in range(BASE_VOCAB_SIZE)]
        for left, right in self.merges:
            if left >= len(self.token_bytes) or right >= len(self.token_bytes):
                raise ValueError("Merge refers to a token that does not exist yet")
            self.token_bytes.append(self.token_bytes[left] + self.token_bytes[right])

    @property
    def vocab_size(self) -> int:
        return len(self.token_bytes)

    def encode(self, text: str) -> list[int]:
        tokens = list(text.encode("utf-8"))
        while len(tokens) > 1:
            candidates = [
                (self.ranks[(tokens[i], tokens[i + 1])], i,
                 (tokens[i], tokens[i + 1]))
                for i in range(len(tokens) - 1)
                if (tokens[i], tokens[i + 1]) in self.ranks
            ]
            if not candidates:
                break
            _, _, pair = min(candidates)
            tokens = _merge_pair(tokens, pair, BASE_VOCAB_SIZE + self.ranks[pair])
        return tokens

    def decode(self, token_ids: Iterable[int]) -> str:
        raw = b"".join(self.token_bytes[token_id] for token_id in token_ids)
        return raw.decode("utf-8", errors="replace")

    def save(self, path: str | Path) -> None:
        payload = {
            "format": "dynex-byte-bpe-v1",
            "base_vocab_size": BASE_VOCAB_SIZE,
            "merges": [[left, right] for left, right in self.merges],
        }
        Path(path).write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, path: str | Path) -> "DynexTokenizer":
        payload = json.loads(Path(path).read_text(encoding="utf-8"))
        if payload.get("format") != "dynex-byte-bpe-v1":
            raise ValueError("Unsupported tokenizer format")
        if payload.get("base_vocab_size") != BASE_VOCAB_SIZE:
            raise ValueError("Unexpected base vocabulary")
        return cls([tuple(pair) for pair in payload["merges"]])


def train_bpe(texts: Iterable[str], target_vocab_size: int = 512) -> DynexTokenizer:
    """Learn pair merges from supplied text; no pretrained vocabulary is used."""
    if target_vocab_size < BASE_VOCAB_SIZE:
        raise ValueError("target_vocab_size must be at least 256")

    sequences = [list(text.encode("utf-8")) for text in texts if text]
    merges: list[tuple[int, int]] = []
    next_id = BASE_VOCAB_SIZE

    while next_id < target_vocab_size:
        pair_counts: Counter[tuple[int, int]] = Counter()
        for sequence in sequences:
            pair_counts.update(zip(sequence, sequence[1:]))
        if not pair_counts:
            break

        # Deterministic tie-break: highest frequency, then lowest token IDs.
        best_pair, frequency = min(
            pair_counts.items(), key=lambda item: (-item[1], item[0])
        )
        if frequency < 2:
            break

        merges.append(best_pair)
        sequences = [_merge_pair(seq, best_pair, next_id) for seq in sequences]
        next_id += 1

    return DynexTokenizer(merges)
