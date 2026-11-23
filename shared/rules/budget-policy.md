# Budget policy (₹0)

Source of truth: `config/factory.config.json` → `budget.limit_inr` (currently **0**).

## Allowed at ₹0
- The owner's existing Claude subscription, inside Claude Code (including its built-in web search/fetch).
- Local, free and open-source tools (Node, FFmpeg, whisper.cpp, Piper, Python libraries already installed).
- Owner-supplied images, videos, audio, documents and exports.
- Free official platform access the owner has set up themselves (e.g. a Meta developer app), only after
  approval, and only for permitted, free API calls.

## Never at ₹0
- Purchasing anything, subscriptions, trials that need a payment method, API credits.
- Creating accounts on the owner's behalf.
- Calling paid APIs (AI video/image generation, paid TTS, paid scraping, paid hosting).
- Silent fallbacks from a free tool to a paid one.

## When something would need money or a new account
Stop that step. Tell the owner what is needed, what it would cost (if known, labelled `estimated` with a
source), and what the free alternative is. Continue with the free path. Only the owner can change the
budget, in chat, and the change is recorded in `docs/CHANGELOG.md` and the config.
