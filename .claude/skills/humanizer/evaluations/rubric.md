# humanizer evaluation rubric

An output passes when:
1. It validates against `output.schema.json` (deterministic).
2. Every case's `must` items are present and no `must_not` item occurs (reviewed by the evaluator).
3. Quality bar:
- Fewer edits is fine when copy is already natural
- No new claims
- Voice matches file

Shared rubrics that apply: none beyond the shared rules.
