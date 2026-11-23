# video-qa evaluation rubric

An output passes when:
1. It validates against `output.schema.json` (deterministic).
2. Every case's `must` items are present and no `must_not` item occurs (reviewed by the evaluator).
3. Quality bar:
- Every check has a method
- No unmeasured passes

Shared rubrics that apply: [video QA thresholds](../../../../shared/rubrics/video-qa-thresholds.md).
