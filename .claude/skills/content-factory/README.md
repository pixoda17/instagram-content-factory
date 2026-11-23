# content-factory

Master skill. Invoke by asking for any multi-stage job (for example "build a 30-second Reel for <product>") or with
`/content-factory`. It creates one package folder per Reel under `content/`, tracks progress in `run.json`, and
stops for owner approval before anything is published.

How it works: Claude follows this playbook in the current session, loading each stage skill in turn. See
`docs/WORKFLOW.md` for the full stage list and `docs/BLUEPRINT.md` §5 for the design.
