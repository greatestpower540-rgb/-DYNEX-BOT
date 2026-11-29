# DYNEX Foundation AI — Own-Model Blueprint

**Status:** Architecture plan; no model has been trained yet.  
**Starting constraint:** Android phone only, zero cash budget.  
**Non-negotiable requirement:** DYNEX must learn its own model weights from random initialization. Do not call Gemini, OpenAI, or another hosted model to generate user replies. Do not download or fine-tune pretrained model weights as the DYNEX brain.

## 1. Mission

Build DYNEX as a capable, multilingual assistant that understands context, reasons through tasks, writes and explains code, and recalls user-approved information. The long-term target is a strong general-purpose foundation model. That target requires substantial lawful training data, accelerator time, evaluation, safety work, and ongoing operating resources; it cannot honestly be promised on a phone or at unlimited scale for free.

## 2. Product principles

- **Own weights:** initialise DYNEX model parameters randomly and train them using our training pipeline.
- **Own tokenizer:** train a tokenizer from the permitted DYNEX corpus; version it with every model checkpoint.
- **Data rights:** use original, public-domain, or appropriately licensed data. Track source, licence, language, and processing provenance. Exclude private conversations and personal data unless there is explicit, informed permission and a lawful basis.
- **Language coverage:** English, Yoruba, Igbo, and Hausa from the start of data planning. Measure each language separately; do not claim fluency until evaluations support it.
- **Memory is separate:** store user-approved memories in a separate per-user memory service. The model does not silently absorb private chat history into its weights.
- **Privacy and control:** users can inspect, edit, export, and delete their memories. Enforce strict tenant isolation and retention controls.
- **Honest capability claims:** publish model size, training data summary, evaluation results, limitations, and known weaknesses for each release.

## 3. System architecture

```
DYNEX Android app / developer clients
                 |
          DYNEX API gateway
       (auth, quotas, validation)
                 |
        DYNEX orchestration layer
          /                 \
  DYNEX inference        DYNEX memory
  own trained weights    user-scoped store
          \                 /
            response composer
                 |
          API response / app
```

### Components

1. **Tokenizer:** a DYNEX-owned vocabulary and encode/decode implementation. Train and version it using the curated multilingual corpus.
2. **Model:** decoder-only Transformer language model, initially a small research-scale configuration. Parameters start from random initialisation. Training objective: next-token prediction, followed by carefully designed instruction training using DYNEX-created or properly licensed examples.
3. **Training pipeline:** data ingestion, deduplication, filtering, tokenisation, train/validation/test split, checkpointing, reproducible configuration, and loss/evaluation tracking.
4. **Inference service:** loads only approved DYNEX checkpoints. It must fail closed if no trained DYNEX checkpoint is available; it must never silently fall back to a third-party model.
5. **Memory service:** explicit user-scoped facts and preferences, retrieval with provenance, user controls, and deletion. Memory is not a substitute for model training.
6. **API gateway:** versioned endpoints, authentication, rate limits, request-size limits, abuse controls, and usage accounting. Initial API access can be free, but inference still consumes compute.
7. **Evaluation and safety:** multilingual tests, factuality checks, refusal/safety tests, prompt-injection tests, privacy tests, and regression tests before release.

## 4. Training stages

### Stage 0 — Design and data governance
- Finalise the architecture and a model card template.
- Create a data register with source, licence, language, quality, and permitted uses.
- Define train/validation/test splits before training to prevent leakage.
- Build a small, high-quality seed corpus from original and clearly licensed material.

### Stage 1 — Tiny from-scratch proof of learning
- Implement tokenizer training and a minimal Transformer training loop.
- Randomly initialise all weights.
- Train a tiny model on a small permitted corpus.
- Verify that training loss falls and that held-out evaluation improves over a random baseline.
- Label this as an engineering prototype, not a ChatGPT-level assistant.

### Stage 2 — Multilingual pretraining
- Expand lawful data coverage for English, Yoruba, Igbo, and Hausa.
- Balance language sampling and evaluate each language independently.
- Scale model parameters, tokens, and training compute only when measured results justify it.
- Save reproducible checkpoints and training metadata.

### Stage 3 — Instruction and reasoning improvement
- Create curated instruction, explanation, reasoning, and coding examples.
- Train on examples with clear provenance and quality checks.
- Evaluate for correctness, calibration, robustness, and language performance.
- Do not train on synthetic answers from another AI provider if the requirement is fully independent model training.

### Stage 4 — Memory and API integration
- Connect the approved DYNEX checkpoint to the DYNEX API.
- Add opt-in memory capture, retrieval, edit/delete controls, and tenant-isolation tests.
- Preserve the existing Android chat UI and features; integrate only after the API contract and model interface are stable.

### Stage 5 — Scale and release
- Benchmark inference latency, throughput, reliability, and cost.
- Use dedicated accelerator infrastructure only when available and funded or legitimately granted.
- Release model versions with evaluation reports, known limitations, and rollback support.

## 5. First prototype acceptance tests

- Model weights are created from random initialisation; no pretrained checkpoint is loaded.
- Tokenizer is trained by the DYNEX pipeline and has a reproducible vocabulary file.
- Training is deterministic enough to reproduce within documented hardware limits.
- Training loss decreases on training data and validation loss beats the random baseline.
- Held-out text completion tests show measurable learning rather than memorisation alone.
- Language evaluation reports separate results for English, Yoruba, Igbo, and Hausa.
- Inference service identifies its exact DYNEX checkpoint and refuses to use an external provider.
- Memory tests prove that user A cannot retrieve user B's records.
- A memory deletion request removes the stored record and associated indexes according to the retention policy.

## 6. Zero-budget operating reality

An Android phone is suitable for planning, editing code, reviewing experiments, and managing GitHub. It is not suitable for training a strong foundation model. A tiny proof-of-concept may be possible with constrained CPU or temporary free compute, but free compute is limited, may expire, and is not a reliable public inference server.

No paid GPU, subscription, domain, or deployment is required for the initial design and code work. Do not start paid resources or create billable infrastructure without explicit approval. Do not promise unlimited free public inference.

## 7. Immediate next engineering tasks

1. Build a standalone `dynex-foundation/` workspace without changing the existing mobile app or current Worker.
2. Add a data policy, dataset manifest format, and small original seed corpus.
3. Implement a DYNEX tokenizer training script.
4. Implement a minimal randomly initialised Transformer and training/evaluation scripts.
5. Add tests proving no pretrained weights or external inference APIs are used.
6. Document how to run the smallest experiment from a computer when one becomes available; keep Android-based repository editing possible.

## 8. Release naming

- **DYNEX-0:** tokenizer and tiny from-scratch learning experiment.
- **DYNEX-1:** first evaluated multilingual base model.
- **DYNEX-2:** instruction-tuned assistant with separately managed memory.
- **DYNEX API v1:** public developer interface backed only by an approved DYNEX checkpoint.

These are planned milestones, not claims that the models already exist.
