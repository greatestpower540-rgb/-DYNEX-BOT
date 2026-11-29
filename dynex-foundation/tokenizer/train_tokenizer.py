"""Train a DYNEX tokenizer from a reviewed UTF-8 text file.

Usage:
  python train_tokenizer.py path/to/approved_corpus.txt tokenizer.json 512

The corpus is local input. This script does not download data or call an AI API.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from dynex_tokenizer import train_bpe


def main() -> None:
    parser = argparse.ArgumentParser(description="Train the DYNEX byte-level BPE tokenizer")
    parser.add_argument("corpus", type=Path, help="Reviewed UTF-8 text corpus")
    parser.add_argument("output", type=Path, help="Where to save tokenizer.json")
    parser.add_argument("vocab_size", nargs="?", type=int, default=512)
    args = parser.parse_args()

    if not args.corpus.is_file():
        parser.error(f"Corpus file not found: {args.corpus}")

    with args.corpus.open("r", encoding="utf-8") as source:
        tokenizer = train_bpe(source, target_vocab_size=args.vocab_size)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    tokenizer.save(args.output)
    print(f"Saved DYNEX tokenizer: {tokenizer.vocab_size} tokens -> {args.output}")


if __name__ == "__main__":
    main()
