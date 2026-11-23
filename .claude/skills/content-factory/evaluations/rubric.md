# content-factory evaluation rubric

An output passes when:
1. It validates against `output.schema.json` (deterministic).
2. Every case's `must` items are present and no `must_not` item occurs (reviewed by the evaluator).
3. Quality bar:
- Stage order respected; required stages never skipped
- Every stage output validated before the next stage
- Approval never recorded without the owner's words

Shared rubrics that apply: none beyond the shared rules.
