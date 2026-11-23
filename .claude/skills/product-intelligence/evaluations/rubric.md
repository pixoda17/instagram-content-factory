# product-intelligence evaluation rubric

An output passes when:
1. It validates against `output.schema.json` (deterministic).
2. Every case's `must` items are present and no `must_not` item occurs (reviewed by the evaluator).
3. Quality bar:
- Every fact has ID + source + status
- No marketing language inside facts

Shared rubrics that apply: none beyond the shared rules.
