# DYNEX Brain — first architecture

This folder contains DYNEX's first small decoder-only Transformer reference implementation.

## Architecture

- Token embeddings and learned position embeddings
- Causal multi-head self-attention
- Feed-forward layers with a GELU approximation
- Residual connections and LayerNorm
- Language-model output head that returns next-token logits

All parameters are initialized from a seeded random number generator. There is no pretrained checkpoint, imported model, or external inference API.

## Run the architecture tests

Install NumPy in a Python environment, then from this folder run:

```bash
python -m unittest -v
```

## Important limitations

This is an untrained architecture prototype. Its output logits are random and it cannot yet provide useful answers. It has no optimizer, loss function, training loop, learned knowledge, or production serving API yet. Do not expose it as a useful public chatbot.

The small default configuration is for software development and shape tests only. It is not a claim of high intelligence. Meaningful language ability requires a carefully governed training corpus, a training pipeline, substantial accelerator compute, and evaluation.

The tokenizer and model vocabulary sizes must match when connecting them.
