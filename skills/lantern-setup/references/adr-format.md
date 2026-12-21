# The lantern-adr 1 format

Optional. One file per architecture decision, in the `adr/` folder of `.lantern`, named `<slug>.adr`; `validate.mjs` checks them
(`scripts/adr.mjs`) and a project with no `adr/` folder has nothing to check. The file holds the
structure and the links; the prose is in `lang/`.

## When an ADR is written

Only when all three hold:

1. **Hard to reverse.** Undoing it later costs real work, not a one-line change.
2. **Surprising without context.** A new reader or agent would otherwise "fix" it or propose the
   alternative again.
3. **A real trade-off.** There was a genuine alternative, and something was given up for the choice.

Fail one and it is not an ADR: a convention goes in the instruction file, a capability in the
primitives section. A log of every option anybody raised is read by nobody. Because the test already
filters, an ADR has no importance level and no group (those are the primitives section's); readers
order ADRs by status, then date.

## The file

```
lantern-adr 1
# keep-decisions-in-files
#opened 2026-12-15
#status accepted
feature map-setup
file skills/lantern-setup/scripts/validate.mjs#checkAdrs
```

- **Line 1** `lantern-adr 1`. **Line 2** `# <slug>`, the file name without `.adr`: lowercase kebab-case,
  no number in front (the date and the status carry the order, never a counter).
- `#opened YYYY-MM-DD` — a real date. Required, once.
- `#status proposed|accepted|deprecated|superseded <slug>` — required, once. Only `superseded` takes
  a slug, and it must be another ADR in the folder (never itself).
- `feature <id>` — optional, any number: a feature declared in `.lantern/features`.
- `file <path[#symbol]>` — optional, any number: a mapped file, cited as in a section (encoded like
  record paths; a `#symbol` must occur literally in it).
- Anything else on a line fails.

## Texts

`.lantern/lang/<code>/adr/<slug>.json`, `{"text": {…}}` like every lang file. The primary language is
required to hold:

| key | text |
|---|---|
| `title` | required — the decision as a short noun phrase |
| `doing` | required — what we do |
| `why` | required — the reason, the trade-off accepted |
| `not-doing` | optional — the alternative refused |
| `revisit` | optional — the condition that would reopen it |

`validate.mjs` fails a missing required text in the primary language, and warns on orphan keys, an
orphan lang file and another language's coverage.
