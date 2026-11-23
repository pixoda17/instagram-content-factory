# agent-reach evaluation rubric

An output passes when:
1. It validates against `output.schema.json` (deterministic).
2. Every case's `must` items are present and no `must_not` item occurs (reviewed by the evaluator).
3. Quality bar:
- Every non-interpretation finding has a source
- Opportunities cite evidence ids
- No invented numbers

Shared rubrics that apply: none beyond the shared rules.
