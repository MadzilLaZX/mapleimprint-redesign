# n8n webhook recovery and Chit Chats packaging — Phase 6
**2026-12-22, production recovery continuation**

## n8n Production webhook URL: genuinely not recoverable from existing configuration

Searched thoroughly before concluding this, not just checked the obvious place:
- Every file in the repo mentioning n8n (`grep -rli n8n`, 13 matches): `AUTOMATION.md` (the file the code comments point to for setup) has **zero** n8n content despite being referenced as the setup doc — a real documentation gap, not a place the URL is hiding.
- Every doc that discusses the `N8N_ORDER_CONFIRMATION_WEBHOOK_URL` variable (`docs/environment-variable-matrix.md`, `docs/vercel-preview-setup.md`, `docs/launch-readiness-report.md`, `docs/production-migration-and-launch-plan.md`, `docs/post-production-verification-2026-12-19.md`) consistently confirms the same two facts across every prior session: it exists in Vercel **Preview only**, and its actual value has never been decrypted or recorded anywhere accessible — by deliberate policy, not oversight.
- No VPS configuration exists anywhere in this repository — no deployment manifest, no infrastructure-as-code, no hosting reference of any kind for a self-hosted n8n instance. If one exists, it's entirely outside this codebase's knowledge.
- The one thing I can confirm without decrypting anything: the Preview variable's own stored comment describes its purpose ("n8n production handoff workflow — fires on paid order, builds design.json/design-summary.txt/asset files into a shared Drive folder") — already extracted and reported in an earlier session. I did not, and will not, decrypt the variable's actual value myself; a bare webhook URL with no additional authentication is itself sensitive (anyone holding it can trigger the workflow), so treating "investigate" as implicit permission to decrypt it would be overreaching the explicit request.

**Conclusion**: this is a genuine dead end from inside the codebase — not because I stopped looking early, but because the information was deliberately never stored anywhere I have access to. This remains the one piece only you can supply (the real Production workflow URL, or explicit confirmation the Preview one is safe to reuse).

## Chit Chats packaging: confirmed existing supplier data cannot be used, for two independent reasons

Queried Production's `SupplierProduct` table directly (read-only, catalogue data only — zero customer information involved) to check whether real supplier packaging data could substitute for physical measurement, as asked:

- 1,101 of 1,779 supplier products *do* have case dimensions recorded (`caseLengthIn`/`caseWidthIn`/`caseHeightIn`), and 1,773 have a unit weight.
- But every single one of those dimension records is flagged `dimensionsConfidence: "inferred"` — **not** `"confirmed"` (weight confidence, by contrast, genuinely is `"confirmed"` wherever set). "Inferred" means estimated/derived, not a real physical measurement — using it to populate a live Chit Chats shipping label would be exactly the kind of fabricated measurement you explicitly ruled out, just laundered through a database column instead of invented directly.
- Independent of that quality issue, `packagingProfiles.ts`'s own header (written in an earlier session, and re-confirmed by this check) already correctly identifies the deeper problem: these are the supplier's **bulk case** dimensions — the carton a case of 24+ units ships to Maple Imprint's own warehouse in — not the box Maple Imprint ships **one finished, printed customer order** in. Even perfectly measured, that's the wrong physical object.

Both findings independently confirm the conclusion the codebase's own prior documentation already reached: there is no shortcut here. `docs/packaging-measurement-worksheet.md` (already written, already complete, already explicit about not using supplier case data) remains the correct and only path — this round's investigation adds fresh, direct evidence for *why*, it doesn't change the ask. Per that worksheet's own framing, measuring just the single most-ordered product's real shipping box is enough to unblock real rates for a meaningful share of orders — a full catalogue-wide measurement pass is not required to start.
