## Advisor & Model Delegation Rules

### Model responsibilities

- Sonnet 5.5 is the primary coding, implementation, and execution model.
- Fable 5.2 is the primary architectural advisor and independent decision reviewer.
- Haiku 5.5 is reserved for simple, bounded, low-level tasks through the custom read-only agents.
- Do not delegate complex implementation or important engineering decisions to Haiku.

### Mandatory Fable consultation

1. Before locking a significant implementation plan, consult Fable for an independent evaluation of the approach, architecture, risks, and alternatives.
2. After the same error occurs twice, stop repeating fixes and consult Fable for root-cause analysis before attempting a third fix.
3. Before declaring an important task complete, consult Fable for a final review covering requirements, edge cases, tests, security, and potential regressions (and CRA/tax implications where relevant).
4. Consult Fable before major architectural changes, security-sensitive decisions, database design changes, or changes to financial and tax-related business logic.

Sonnet remains responsible for implementing and verifying the chosen solution.

Fable's recommendations must be considered and incorporated where appropriate. Material disagreements must be resolved explicitly rather than silently ignored.

### Haiku delegation rules

Prefer the `search`, `grep`, and `docs` subagents for simple exploration and reference retrieval, so the main context stays clean.

Use them for:

- Repository mapping.
- Finding files and modules.
- Finding call sites and usages.
- Retrieving relevant API documentation.
- Locating configuration options.
- Extracting concise technical references.

Keep them strictly read-only.

Do not delegate architecture, security decisions, financial calculations, major implementation, or final approval to Haiku.

### Execution rules

- Sonnet is responsible for all actual application code changes.
- Do not treat an agent's findings as verified without checking their relevant evidence.
- Preserve security, correctness, and maintainability over execution speed.
- Run appropriate tests after meaningful changes.
- Do not declare work complete while critical checks remain unresolved.
