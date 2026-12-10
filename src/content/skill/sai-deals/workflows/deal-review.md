---
title: Brief One Deal
description: Supporting reference for sai-deals.
name: sai-deals
folder: sai-deals
source: sai-deals/workflows/deal-review.md
route: sai-deals/workflows/deal-review
kind: reference
stickyToc: true
publishDate: '2026-11-21'
---

Start with [Install and Connect](/ai-skills/sai-deals/workflows/install). Use the
[GraphQL examples](/ai-skills/sai-deals/graphql) or the configured reader CLI.

1. Resolve the code, wallet, or stable deal ID. Check lookup errors and matched
   selectors. If several deals match, show their IDs and ask which one to use.
   Group multiple aliases for one deal by its stable ID.
2. Read the accepted terms and the saved evaluation. Name its cutoff and the
   part of the requested period it covers. Tie payments and actions to the
   corresponding term when a link exists.
3. Read delivery details for the relevant communications. Check all relevant
   pages and inspect notes linked to the deal as well as individual events.
   Use the [evidence rules](/ai-skills/sai-deals/evidence) when dates, payment
   forms, and coverage differ.

For a live brief, replace `DEAL_SELECTOR` with a referral code, wallet, or
stable deal ID. Use the stable `DEAL_ID` returned by `deals view` and a
`RECORD_ID` from `comms list`.

```bash
sai-ops --reader health
sai-ops --reader deals view DEAL_SELECTOR
sai-ops --reader comms list --deal DEAL_ID --first 2
sai-ops --reader comms show --deal DEAL_ID RECORD_ID
```

When `pageInfo.hasNextPage` is true, keep the deal fixed and pass the returned
`pageInfo.endCursor` to `comms list --after CURSOR`.

Return a short brief with the stable deal ID, the agreement, what was measured,
what executed, what was communicated, and one next step. Give record IDs and
dates or cutoffs for material claims. Name any source, missing page, ambiguous
match, or coverage gap that limits the answer. For a practice run, use the
[synthetic deal](/ai-skills/sai-deals/examples/atlas).
