# Beta plan (draft)

Status: **plan only. No beta has started and no real customer data exists.** Starting needs the owner (stop gates 3 and 4) and the items marked Blocking in LAUNCH-READINESS-REPORT.md.

## Goal

Learn whether a small group of Ontario incorporated contractors can keep their books in NorthLedger for two months without help, and find the defects that tests did not.

## Who

5 to 10 contractors chosen by the owner, each with an accountant who has agreed to look at the output. Everyone is told in writing: this is a beta, a recordkeeping aid, not tax advice; figures marked estimate are estimates; the accountant decides.

## Entry conditions

1. Hosted staging and production exist in the Canada region with a plan that has documented backups; one restore has been done and recorded (Runbook section 5).
2. Terms and Privacy reviewed by counsel (LEGAL-REVIEW-CHECKLIST items 1 to 5).
3. CPA review group A of CPA-REVIEW-CHECKLIST done, or the unreviewed figures are hidden or clearly labelled.
4. Error monitoring and an alert route exist (owner decision on providers and cost).
5. A support contact and incident contact exist (SUPPORT.md, INCIDENT-RESPONSE.md).

## During the beta

- Weekly: failed job runs on `/admin`, failed requests, support questions, accountant feedback.
- Staff look inside a workspace only with the Owner's approval.
- No charging. If charging is wanted, that is a separate decision (Before charging list).

## Exit

Written list of defects fixed or accepted, accountant feedback per calculation row, and a go or no go from the owner.

## Metrics we will not invent

No customer counts, testimonials or usage statistics appear in any page until they are real.
