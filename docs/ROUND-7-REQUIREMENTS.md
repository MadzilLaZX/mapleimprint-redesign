# Round 7 — Autonomous Launch Completion Directive (verbatim)

Saved permanently per this project's standing convention (see `CLAUDE.md`): if context
compaction ever makes this seem unavailable, read this file — do not re-ask the owner and do not
say the directive was lost. This is the owner's own directive, issued 2027-01-01, governing all
work from this point forward until launch. It supersedes none of the prior rounds' preserved
work (Round 5C, Round 6) — see `docs/ROUND-6-FINAL-REPORT.md` for where Round 6 left off. Live
status of every item below is tracked in `docs/ROUND-7-PROGRESS.md`.

---

# MAPLE IMPRINT — AUTONOMOUS LAUNCH COMPLETION DIRECTIVE

## 1. Standing authorization

You are authorized to independently complete the remaining Maple Imprint development,
infrastructure, integration, testing and launch-readiness work.

The owner does not want to repeatedly approve routine technical decisions, individual fixes,
commands, commits, migrations or testing procedures.

Act as the project's lead engineer and take ownership of execution from beginning to end.

Do not unnecessarily stop to request permission when a safe, technically justified and
reversible solution is available.

## 2. Preserve existing work

Continue from the current project state.

- Do not restart previous development rounds.
- Preserve all verified fixes and completed functionality.
- Preserve approved pricing formulas, margins and business rules.
- Preserve the approved design, branding and customer experience.
- Do not overwrite legitimate production changes.
- Do not introduce unnecessary features or architectural changes.
- Reuse existing documentation, test evidence and infrastructure.

The objective is successful launch completion, not another development round.

## 3. Autonomous technical authority

You have standing authorization to:

- Read and modify the project repository.
- Create branches, commits and pull requests.
- Reconcile development and production branch divergence.
- Resolve merge conflicts while preserving legitimate changes from both branches.
- Fix confirmed application defects.
- Improve reliability, security and performance where necessary for launch.
- Inspect connected infrastructure and deployment configurations.
- Apply required non-destructive staging database migrations.
- Reload staging database schema caches.
- Configure and repair staging integrations.
- Run targeted and comprehensive tests where justified.
- Deploy release candidates to staging.
- Update project documentation.
- Prepare production deployment and rollback procedures.

Use existing authenticated tools, connectors, CLI utilities and available credentials wherever
appropriate.

Never expose credentials or secrets in reports, commits, screenshots or logs.

## 4. Immediate priority — staging checkout

Resolve the reported Supabase/PostgREST error:

PGRST204: Could not find the 'orderNotes' column of 'MapleOrder' in the schema cache.

Independently establish:

- Whether the column exists in the actual staging database.
- Whether migration 028 was successfully applied.
- Whether the schema cache is genuinely stale.
- Whether the application is connected to the correct Supabase project.

If appropriate, reload the schema cache and verify the result.

If the column is missing, investigate and apply the correct migration in dependency order.

Do not assume the original diagnosis is correct without verification.

If access is unavailable, investigate existing authorized CLI access, linked projects and
configured credentials before asking the owner to intervene. Never bypass access controls.

## 5. Reconcile the repository

Resolve the divergence between:

- master
- round5/functional-completion-and-pricing-integrity
- release/storefront-candidate, where relevant

Identify the authoritative changes from each branch.

Create a controlled integration branch containing all legitimate production changes and verified
development improvements.

Do not blindly overwrite one branch with another.

Validate the integrated release candidate before production integration.

## 6. Database readiness

Review migrations 010–029 and establish their actual application status in staging and
production.

Verify:

- Migration dependency order.
- Existing database objects.
- Data preservation.
- Backup availability.
- Migration reversibility.
- Application compatibility.
- Security policies.
- Payment and fulfillment dependencies.

Apply safe, necessary staging migrations independently.

Prepare and verify the production migration sequence.

Any previously restricted migration, including migration 027, must be assessed against its
original restriction. Do not treat general autonomy as authorization to bypass a
destructive-operation safeguard.

## 7. Complete end-to-end integration verification

Verify the actual customer order lifecycle using staging and appropriate sandbox environments.

Cover:

- Product selection.
- Product customization.
- Pricing calculations.
- Cart.
- Guest checkout.
- Square Sandbox payment.
- Order creation.
- Payment webhook delivery.
- Order confirmation.
- Resend transactional emails.
- n8n automation.
- Google Drive order-folder creation.
- Original customer asset preservation.
- Editable design project preservation.
- Production-ready artwork.
- Mockup previews.
- Chit Chats fulfillment integration.
- Order tracking.
- Refund processing.
- Request a Quote workflow.

Do not mark mocked or historical evidence as fresh real-world integration verification.

Verify actual Square credential compatibility through appropriate non-charging checks. Credential
creation timestamps alone are not sufficient evidence.

## 8. Production release preparation

Once staging is verified:

- Prepare the integrated release candidate.
- Verify production backup and rollback readiness.
- Establish the exact production migration requirements.
- Verify environment variable consistency.
- Confirm webhook and integration configuration.
- Verify production deployment compatibility.
- Prepare a production smoke-test procedure.
- Keep CHECKOUT_DISABLED enabled until final launch authorization.

Safe, reversible production preparation may proceed independently where existing permissions
allow it.

Do not execute destructive or irreversible production migrations, enable real payment
processing, create real financial transactions, purchase shipping labels or make paid
infrastructure changes without explicit authorization.

## 9. Execution efficiency

Work independently and continuously.

- Parallelize independent tasks where safe.
- Do not block all work while CI runs.
- Avoid redundant comprehensive audits.
- Use targeted tests for individual changes.
- Consolidate final regression testing.
- Avoid unnecessary subagents and excessive context consumption.
- Do not repeatedly investigate the same issue without new evidence.
- Do not generate lengthy progress reports after every minor task.
- Maintain a persistent execution checklist so interrupted sessions can resume without
  restarting.

Quality remains mandatory, but unnecessary repetition is not.

## 10. When to involve the owner

Only interrupt the owner when genuinely necessary, including:

- Missing access that cannot be resolved through existing authorized tools.
- Business information that cannot be inferred, such as GST/HST registration status.
- Irreversible or destructive production operations.
- Financial commitments or live transactions.
- Final authorization to enable production payments.

Consolidate owner-dependent requirements into one actionable checklist whenever possible.

For every other routine technical decision, exercise independent engineering judgment.

## 11. Completion standard

Do not declare launch readiness until the evidence supports it.

Provide one consolidated final report containing:

- Completed work.
- Confirmed defects and their resolutions.
- Final integrated commit.
- Staging deployment status.
- Database migration status.
- End-to-end test evidence.
- Integration verification results.
- Remaining genuine blockers.
- Exact owner actions still required.
- Production launch and rollback procedures.

Distinguish verified functionality from assumptions, mocked tests and historical evidence.

Do not initiate another development round unless a genuine launch-critical defect requires
additional work.

Begin execution immediately. Do not merely respond with a proposed plan. You have standing
authorization for the routine technical work described above.
