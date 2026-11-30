# @creamstack.io — Instagram profile audit and upgrade plan (2026-11-24)

Data source: the owner's connected Instagram connector (Instagram Graph API), **read-only calls only** (list accounts,
profile info, media list, account insights). Nothing was changed, posted, liked, followed or messaged.
Labels: **verified** = returned by the API · **observed** = seen by me (profile picture) · **missing** = not
returned · **recommendation** = my proposal (ai_interpretation), not a promise of results.

## 1. Current profile and statistics (verified)

| Field | Value |
|---|---|
| Username | @creamstack.io |
| Display name | Creamstack |
| Account type | Business |
| Followers / following | 0 / 0 |
| Posts and Reels | 0 (media list empty) |
| Reach, views, profile visits (this month) | 0, 0, 0 |
| Accounts engaged, content interactions | 0, 0 |
| Website link taps | 0 |
| Follows/unfollows, follower demographics | **missing** (Instagram returns nothing for an account without activity) |
| Bio text, website link, category, contact buttons | **missing** — the connector does not return these fields |
| Highlights, pinned posts, Reel covers | none exist yet (0 media); highlights are not exposed by the API |

**Bottom line:** the account is a clean, unused Business profile. There is no performance data to analyse yet, so
this is a **launch audit**: what to set up before and during the first posts. Baselines start with post 1.

## 2. Audit

| Area | Finding | Status |
|---|---|---|
| Handle | `creamstack.io` matches the domain — easy to find and trust. Display name "Creamstack" is searchable. | ✅ good |
| Account type | Business: Insights and the Graph API work (needed for the factory's analytics loop). | ✅ good |
| Profile picture (observed) | 3D-rendered version of the Creamstack symbol (pink, blue, yellow bars) on a white round tile with a soft shadow, on light grey. Recognisable, on-brand colours. But: a circle inside Instagram's circle wastes edge space, so the mark fills only ~55–60 % of the avatar; the 3D shading differs from the flat official symbol used on the site and in the Reels; grey corners show. | ⚠️ upgrade |
| Bio / link | Not readable through the API. | ❓ owner to paste current text |
| Content | 0 posts. A profile visitor sees nothing that explains or proves the product. | ❌ priority |
| Highlights / pinned posts | None. | ❌ set up with first posts |
| Social proof | No content, no testimonials (none verified in memory either — do not invent any). | ❌ build over time |
| Lead path | No visible path from profile → trial yet (link state unknown). | ⚠️ confirm |

## 3. Upgrade plan

### 3.1 Bio (drafts — all claims from verified facts; pick one, I won't post anything)
Instagram bio limit: 150 characters.

- **A (positioning, F-CS-002/F-CS-009):**
  `All-in-one outreach: find leads, personalise and automate LinkedIn + email, one inbox.`
  `👇 Prospecting tips every week`
- **B (problem-led, F-CS-003/F-CS-005):**
  `Turn LinkedIn post engagers into warm leads.`
  `Find · enrich · personalise · automate outreach.`
  `👇 Try it`
- **C (offer-led, F-CS-014):**
  `LinkedIn + email outreach in one place.`
  `5-day trial ₹500, all features.`
  `👇 Start here`

Notes: use the name field "Creamstack | LinkedIn & Email Outreach" (search keywords live in the name field). Avoid
"direct phone numbers" and any statistics until verified (F-CS-021…030 need evidence).

### 3.2 Link
- One link: `app.creamstack.io/signup` (F-CS-019) or the site. If the site uses invite codes, say so in the link
  title so visitors aren't surprised. Add UTM parameters (e.g. `?utm_source=instagram&utm_medium=bio`) so
  sign-ups from Instagram are measurable.
- Business contact options: email button (owner's choice); category "Software" or "Business service".

### 3.3 Profile picture
- Use the **flat official symbol** (`products/creamstack/brand/creamstack-symbol.png`, unchanged), centred at
  ~70 % of the canvas on a solid white or very light background, exported 1080 × 1080. It then matches the Reels'
  logo reveals and the website. Keep the current 3D version if it is the official app icon — owner's call.

### 3.4 Highlights (create once there are Stories; covers in brand colours, one icon each)
1. **Start here** — what Creamstack is (F-CS-002) and who it's for (F-CS-020).
2. **How it works** — find → enrich → personalise → automate (F-CS-003, F-CS-005, F-CS-007, F-CS-008).
3. **Warm leads** — the post-engagers method (Reel V2 + run-001).
4. **Pricing** — 5-day trial ₹500 / full plan ₹8,000 + GST (F-CS-014, F-CS-015) with the FAQ facts on credits (F-CS-016/017).
5. **FAQ** — enrichment without connecting LinkedIn (F-CS-013), sender safety (F-CS-011).

### 3.5 Pinned posts (pin 3 once published)
1. **Reel V2 "warmest leads are in the comments"** (in production; awaiting your voice choice) — the hook Reel.
2. **"What Creamstack does in 30 seconds"** — a product explainer Reel from verified features.
3. **"Start here" carousel** — trial details + how to sign up (lead post).

### 3.6 Reel covers
- One consistent cover system so the grid reads as a library: paper background, the Reel's main idea in DM Sans
  (≤ 6 words, e.g. the V2 cover "Warm leads are in the comments"), one brand-colour accent, logo symbol small in a
  corner. Keep text inside the centre 1080 × 1350 area (the grid crops to 4:5).

### 3.7 Content strategy (first 30 days)
- **Cadence:** 3 Reels per week + 2–3 Stories per week (fits the factory's production capacity; adjust after week 2).
- **Pillars:**
  1. *Prospecting methods* (educational, save-worthy): warm leads from post engagers, decision-maker filtering,
     opening with the post — approved hooks #1–#11, #13–#15 (hook #12 stays excluded).
  2. *Product in action* (illustrative until real screen recordings exist): enrichment fields (F-CS-004),
     multichannel sequences (F-CS-007), unified inbox (F-CS-009).
  3. *Outreach craft*: personalised first lines (F-CS-008), safe sending (F-CS-011).
- **Format:** the new editorial motion style, 20–30 s, captions in the headline, one CTA per Reel (save / comment).
- **Measurement:** from post 1, `analytics-readout` builds the baseline (views, reach, saves, shares, follows per
  Reel); `learning-loop` decides what to double down on after ~10 Reels.

### 3.8 Lead generation
- **Comment keyword → DM**: e.g. "Comment LEADS for the checklist" on method Reels; replies drafted by
  `comment-responder` and **sent only after your approval** (project rule).
- **Lead magnet**: a one-page "warm-lead prospecting checklist" built only from the Reel methods (no new claims).
- **Story link stickers** to the trial on pricing/how-it-works Stories.
- **Track** website link taps and profile visits weekly (Insights) against sign-ups (UTM).

## 4. Decisions
- **Bio: Draft A chosen by the owner (2026-11-24).** Final text (116 characters, limit 150):
  `All-in-one outreach: find leads, personalise and automate LinkedIn + email, one inbox.` / `👇 Prospecting tips every week`
  The owner applies it in the Instagram app; nothing was changed through the API.
- **Link: signup page chosen by the owner (2026-11-24):**
  `https://app.creamstack.io/signup?utm_source=instagram&utm_medium=social&utm_campaign=bio` (F-CS-019; UTM tags make
  Instagram sign-ups measurable). Link title: "Start your 5-day trial" (F-CS-014). The site mentions invite codes —
  owner to confirm the signup page works without one before the link goes live.
- **Profile picture: keep the current 3D symbol (owner, 2026-11-24).** No change.

## 5. What I need from you
1. ~~Bio~~ → Draft A. ~~Link~~ → signup page (confirm it works without an invite code).
2. ~~Profile picture~~ → keep the 3D version.
3. The voice for Reel V2 (A Brian / B Ryan / C Wayne) so the first pinned Reel can be finalised.

Nothing on the account will be changed by me; profile edits are made by you in the Instagram app.

## 6. Update 2026-11-26: bio option C (owner approved)
- The live bio was empty when read on 2026-11-26 (public profile meta: empty description). Draft A had not been applied.
- Owner approved **Option C** in chat ("Approve C"); 139 characters, limit 150. Facts used: F-CS-002, F-CS-003, F-CS-004, F-CS-007.
  No "verified" emails (F-CS-021) and no "direct" numbers (F-CS-027), because both still need evidence.
  ```
  B2B lead generation, simplified
  → LinkedIn decision-makers
  → Professional emails
  → Available business numbers
  → LinkedIn + email automation
  ```
- The connected Instagram MCP (27 tools) has **no profile or bio-update tool**, so the owner updates the bio manually.
  Nothing else on the profile changes.

### Verified 2026-11-27

Read through the connected Instagram integration (read-only `get_user_info`), the live biography matches option C exactly, line breaks and arrows included:

```
B2B lead generation, simplified
→ LinkedIn decision-makers
→ Professional emails
→ Available business numbers
→ LinkedIn + email automation
```

The account is a Business account with 0 followers, 0 posts and the website https://creamstack.io/. Nothing else on the profile was changed.
