# Claims policy

A **claim** is any statement about the product, its results, comparisons, price, availability, health,
safety, environmental impact, endorsements or customer outcomes.

## Rules

1. Every product claim in a script, on-screen text, caption, cover or reply must cite a fact ID from
   `memory/products/<product>.md` with status `verified` (for example `F-PRD-007`).
2. Claims without a verified fact are `unsupported`, and the stage is **blocked** until they are removed,
   rewritten as non-claims, or the owner supplies evidence.
3. Flag and block:
   - false or changed specifications (numbers must match the fact exactly, including units);
   - superlatives without evidence ("best", "No. 1", "fastest", "guaranteed");
   - medical, health, financial or legal outcomes, unless a verified fact explicitly supports the exact wording;
   - comparisons with named competitors without verified evidence;
   - fake urgency or scarcity ("only 3 left") unless verified;
   - testimonials or reviews that the owner has not supplied;
   - prices or offers not in product memory with a valid date.
4. Restrictions listed in the product file (for example "do not mention X") are always enforced.
5. Opinion and subjective framing is allowed when clearly subjective ("I love how light it feels") and
   not a disguised factual claim.
6. When unsure, mark `needs_evidence` and ask the owner, rather than guessing.
