# reel-analyzer evaluation rubric

An output passes when:
1. It validates against `output.schema.json` (deterministic).
2. Every case's `must` items are present and no `must_not` item occurs (reviewed by the evaluator).
3. Quality bar:
- Timestamps for hook and beats
- Every field labelled
- Patterns are structural, not verbatim

Shared rubrics that apply: none beyond the shared rules.
