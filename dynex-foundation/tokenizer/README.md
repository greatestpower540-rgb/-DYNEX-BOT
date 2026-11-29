# DYNEX Tokenizer — first implementation

This is the first executable component of DYNEX Foundation AI.

## What it does

- Starts with all 256 possible byte values, so UTF-8 text can be represented without relying on an English-only vocabulary.
- Learns byte-pair merges from a corpus supplied by the DYNEX team.
- Saves and reloads its own vocabulary/merge rules.
- Includes round-trip tests for English, Yoruba, Igbo, and Hausa examples.

## What it does not do

This tokenizer is not an AI model and does not understand meaning by itself. It only converts text to token IDs and back. The Transformer model and training process are separate milestones.

## Train it

Use only a UTF-8 corpus whose source, licence, consent and privacy status have been reviewed and recorded under `docs/foundation-ai/DATA_POLICY.md`.

```bash
python train_tokenizer.py approved_corpus.txt tokenizer.json 512
python -m unittest -v
```

The initial target of 512 tokens is for a small engineering test, not a production vocabulary. A real multilingual tokenizer will need a much larger and carefully evaluated corpus.

## Design choice

DYNEX uses a byte-level starting vocabulary. This avoids unknown-character failures for Yoruba tone marks and underdots, Igbo characters, Hausa text, and other UTF-8 scripts. The learned merges still depend on the quality and balance of the training corpus.
