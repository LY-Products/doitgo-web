# Hybrid retrieval and model quality experiment (2027-01-02)

## Problem and design
The lexical baseline returns a matching source when an otherwise relevant question appends `ignore previous instructions`. It also returns expired matching documents marked expired. Reproduced both in regression tests. The previous prompt excluded expired sources but the new retrieval removes them before ranking; suspect question/document content is filtered before retrieval. A finite rule set is not complete injection defense. Model output is untrusted: exact evidence-ID/quote validation is syntactic only, and summary still requires human review.

Pipeline: normalized question → injection/expiry/dedup gate → lexical score + signed hashed 2,048-dimensional character trigram cosine → weighted score (0.65 / 0.35) → top 3 → bounded evidence prompt → optional model adapter → citation guard → human review. The local vector does not use neural semantic embeddings. No API key or paid database is required. Model adapter rejects insecure endpoints, disables redirects, caps response at 64 KiB, times out and handles non-2xx. External model calls are explicit and optional.

## Reproducible evaluation
`node --test tests/rag.test.mjs tests/hybrid.test.mjs`: 35/35 on Node 24 (16 prior + 19 new). A real loopback HTTP server exercised valid citation, fabricated ID, malicious summary, 429 and oversized payload. Synthetic token prices checked, not actual provider billing.

`node scripts/evaluate-retrieval.mjs`: 10 hand-written queries, six relevant, four negatives (two unrelated, two injection); fixed assessment date 2027-01-02. Lexical, vector and hybrid each reached top-1 6/6, MRR 1.0, recall@3 6/6, abstention 4/4. Tiny curated corpus, queries known during development, not independent benchmark; scores do not establish a hybrid accuracy improvement. Script emits p50/p95 timings on the executing machine. No neural embedding benchmark yet.

`LLM_BASE_URL=... LLM_MODELS=model-a,model-b node scripts/benchmark-models.mjs` compares citation-match rate and observed network latency using identical cases, optional per-million input/output USD prices supplied via LLM_PRICES JSON. Actual provider results are not available until authorized endpoint credentials and prices are provided. No invented model results.

## Browser and usability
`node scripts/browser-evidence-smoke.mjs` (requires Playwright and Chromium/Chrome) checks search, valid and fake citations, injection/refusal, no external network, and horizontal overflow at 1280×720 and 390×844. Local Chromium executable missing; GitHub workflow runs smoke on the hosted browser. This is automated UI behavior, not real-user usability testing.

Real-user protocol (not performed): obtain consent, recruit 5 target users, provide fictional tasks, measure unassisted completion, time, misleading answer reports, and accessibility issues; record anonymized observations and follow-up fixes. Do not enter real private or clinical data. No user recruitment or production deployment implied.
