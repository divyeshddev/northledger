# NorthLedger support process

Status: **draft.** No support mailbox or help desk exists; creating one may cost money, so it waits for the owner.

## Principles

- Support sees metadata only. To see more, the workspace Owner approves a time limited request (read_metadata scope today). Every look is audited and visible to the Owner.
- Staff never ask for passwords, MFA codes or full card numbers, and never use a customer's session.
- Answers about tax or accounting say what the product records and point to the customer's accountant. We do not give tax advice or claim CRA approval.

## Intake and triage

| Type | First action |
|---|---|
| "I cannot sign in" | Standard reset; confirm by the account email only. No break-glass (OQ-11). |
| Wrong number | Ask for the screen, period and entry; check the Calculation register (`docs/tax-rules`) before suggesting a bug. Escalate to S2 if confirmed. |
| Billing | Subscription state is in `/admin` (plan, mode). Refunds and plan changes are the owner's call. |
| Data export or deletion | Point to Settings. Staff do not do it for the customer. |
| Security report | Treat as S1 until shown otherwise (INCIDENT-RESPONSE.md). |

## Response targets (proposal)

Acknowledge within one business day; S1 and S2 per INCIDENT-RESPONSE.md. Not promised in any customer facing page until the owner accepts them.

## Beta support

During the beta (docs/implementation/BETA-PLAN.md) users are told this is a beta, that the product is a recordkeeping aid and not tax advice, and how to reach the owner.
