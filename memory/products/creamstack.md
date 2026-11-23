---
product: creamstack
code: CS
updated: 2026-11-23
sources:
  - "WEB: https://www.creamstack.io/ (rendered in browser, accessed 2026-11-23)"
  - "VSL: D:/project/creamstackvsl/creamstackvsl/src (owner's Creamstack VSL landing-page source, files dated 2026-08-19)"
---
# Creamstack

Fact line format (parsed by `tools/check-memory.mjs` and `tools/validate.mjs`):
`- **F-CS-NNN** · <field> · <verified|needs_evidence|rejected|superseded> · <statement> — source: <source>`

Only `verified` facts may be cited as claims in hooks, scripts, captions or replies (`shared/rules/claims-policy.md`).
"Verified" means the statement is on the brand's own website or the owner's own materials. It does **not** mean
the performance was independently tested.

## Verified facts

- **F-CS-001** · name · verified · Product name is "Creamstack"; site title "All-in-one Outreach Platform" — source: WEB title
- **F-CS-002** · description · verified · An all-in-one tool to find leads, research, personalize and automate LinkedIn and email outreach, with one unified inbox — source: WEB hero section
- **F-CS-003** · feature · verified · Four ways to find and enrich prospects: LinkedIn Search, Domain Enrichment, Past Engagers, People Prompt Search (filters for seniority, industry, location) — source: WEB "4 Ways to Find & Enrich Prospects"
- **F-CS-004** · feature · verified · Lead enrichment returns name, designation, company, email, phone, website and LinkedIn — source: VSL pages/Video.jsx:379-380
- **F-CS-005** · feature · verified · Enrichment can start from a LinkedIn profile, Prompt Search, a website, or a LinkedIn post URL — source: VSL pages/Video.jsx:432-433
- **F-CS-006** · feature · verified · Finds and enriches prospects using multiple data providers plus AI signals — source: WEB workflow step 1
- **F-CS-007** · feature · verified · Multi-channel drip sequences across LinkedIn and email with conditions (e.g. LinkedIn connect, wait 2 days if accepted, then a personalized email) — source: WEB "LinkedIn + Email Automation"
- **F-CS-008** · feature · verified · AI personalization writes 1:1 icebreakers based on a prospect's recent posts, company funding and tech stack — source: WEB "AI Personalization"
- **F-CS-009** · feature · verified · Unified inbox for LinkedIn and multi-domain email replies — source: WEB "Unified Smart Inbox"
- **F-CS-010** · feature · verified · Analytics: buyer-intent scoring, prospect pipelines, open/reply/booking rate tracking — source: WEB "Live Analytics"
- **F-CS-011** · feature · verified · Sender safety features: warmup, sender rotation and smart throttling — source: WEB "Built for Scale & Safety"
- **F-CS-012** · feature · verified · Custom message templates with variables (name, company) or AI-assisted writing; campaign steps can be added, removed and rearranged — source: VSL FAQ (components)
- **F-CS-013** · feature · verified · Lead enrichment works without connecting a LinkedIn account; LinkedIn connection is needed only for LinkedIn outreach automation — source: VSL FAQ
- **F-CS-014** · price · verified · 5-day trial: ₹500, 150 enrichment credits, all features included — source: VSL pages (trial plan)
- **F-CS-015** · price · verified · Full subscription: ₹8,000 + GST, 2,000 credits per month — source: VSL pages (full_subscription plan)
- **F-CS-016** · other · verified · Credits are charged only for lead enrichment; outreach activity does not use credits — source: VSL FAQ
- **F-CS-017** · other · verified · Unused subscription credits expire with the cycle; separately purchased credits are valid for 30 days — source: VSL FAQ
- **F-CS-018** · other · verified · 3-day grace period after the 5-day trial — source: VSL FAQ
- **F-CS-019** · other · verified · Sign-up at app.creamstack.io/signup; the site mentions getting an invite code — source: WEB header and "Platform access" section
- **F-CS-020** · audience · verified · The site addresses outbound/outreach professionals and teams — source: WEB "Trusted by outbound professionals"

## Claims that need evidence (do not use in content yet)

- **F-CS-021** · claim_evidence · needs_evidence · "95%+ verified accuracy" / "95%+ Verified Emails guaranteed" — source: WEB stats section
- **F-CS-022** · claim_evidence · needs_evidence · "42.8% avg reply rate", "4-8X average reply rate increase", "4.2x higher reply" — source: WEB feature cards and stats
- **F-CS-023** · claim_evidence · needs_evidence · "99.2% deliverability" — source: WEB "Live Analytics"
- **F-CS-024** · claim_evidence · needs_evidence · "3X+ faster lead research" — source: WEB stats section
- **F-CS-025** · claim_evidence · needs_evidence · "200+ teams/businesses" and "4.9/5" rating (rating source not stated) — source: WEB hero and stats
- **F-CS-026** · claim_evidence · needs_evidence · "GDPR Compliant" — source: WEB "Built for Scale & Safety"
- **F-CS-027** · claim_evidence · needs_evidence · Finds decision-makers' **direct** phone numbers (not just a company line), with stated coverage and accuracy. Needed for Reel ideas 1 and 2. Only a generic "phone" field is documented (F-CS-004) — source: owner-chat:2026-11-23 (content ideas)
- **F-CS-028** · claim_evidence · needs_evidence · Number of data sources: the site says both "20+ data providers" and "5+ verified data sources" (conflict) — source: WEB workflow step 1 and footer CTA
- **F-CS-029** · claim_evidence · needs_evidence · Personalization uses the "GPT-4o" model — source: WEB "AI Personalization" label
- **F-CS-030** · claim_evidence · needs_evidence · Customer testimonials (four named people on the site). Usable only with confirmation they are real and that we may quote them — source: WEB testimonials

## Assets

- Images: none supplied to this project yet. Local VSL images exist (`creamstackvsl/public/12.png`, `33.png`, contents unknown).
- Videos: none supplied yet. `D:/project/creamstackvsl.zip` (~854 MB) may contain the VSL video. Not opened.
- Needed: screen recordings of the app with **demo data**, logo files, brand colours and fonts.

## Restrictions

- Never show a real person's phone number, email, LinkedIn profile or comment on screen unless it is demo
  data or the person consented. Blur otherwise. (Proposed 2026-11-23, owner to confirm.)
- Do not use any `needs_evidence` number (F-CS-021 to F-CS-029) until the owner supplies evidence.

## Open questions

1. Does Creamstack return decision-makers' **direct/mobile** numbers? If so, from which input (LinkedIn profile? post URL?), and what share of lookups typically return one (F-CS-027)?
2. Are the ₹500 trial and ₹8,000 + GST plan still current (VSL source is from August 2026)?
3. Can we show the "Past Engagers" / post-URL enrichment flow in a screen recording with demo data?
4. Is there evidence for the site's numbers (F-CS-021 to F-CS-026), and which source count is correct (F-CS-028)?
5. Is "invite code" access still required to sign up?
