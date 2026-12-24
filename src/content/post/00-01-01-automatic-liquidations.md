---
excerpt: >-
  Sai closed 17 positions in the block each crossed its liquidation threshold.
  How much work did the index save, and which crossings can it miss?
category: Coding
author: Unique Divine
tags:
  - sai
  - blockchain
  - research
  - nibiru-bft
  - liquidations
image: /publications/automatic-liquidations/cover.png
title: Automatic Liquidations on Sai
kind: article
format: chaptered
chapterCollection: automatic-liquidations
draft: true
stickyToc: true
publishDate: 2000-01-01T00:00:00.000Z
---

On December 23, 2026, [Treasury proposal 268](https://sai.fun/explore/tx/4E071CD7D5AFF3237A05139710F97291E54430B673E53AEA03C05F9204C44955) upgraded Sai on Nibiru Mainnet. We checked the first 17 automatic liquidations across seven markets. In each case, the position was safe at the end of one block and Sai closed it at the end of the next. Sixteen were shorts. One was a long.

![The first short crossed its threshold of approximately 67.35308 when the quote moved from 67.3315 to 67.3595.](/publications/automatic-liquidations/crossing.png)

## What Happened in the First Close?

A short loses money when the price rises. In block 53,091,813 the oracle quoted 67.3315. The trader's liquidation threshold, including borrowing fees, was about 67.35308. The short could stay open.

One block later the quote reached 67.3595. Sai Pulse called the trading contract during EndBlock, after transactions ran. The contract found the short, recalculated its threshold and settled it before the block ended. The [close and removal events](https://rpc.nibiru.fi/block_results?height=53091814) identify the same position. No separate Keeper transaction had to land in the next block.

## Why Price Order Matters

Sai stores the last calculated liquidation price for each open position in a second index. This lets the contract start with the thresholds most likely to have been crossed. We call the method **Optimized Lazy** because it recalculates thresholds as it visits positions and shares the market inputs across those calculations. The [index walkthrough](/blog/00-01-01-automatic-liquidations/price-index) shows how it handles borrowing fees that move a threshold between updates.

## How Much Work Does the Index Save?

With **six times as many open positions**, Sai took just **0.15 ms longer** to find and settle the same 128 liquidations. The replay covered 64 markets. Optimized Lazy took 68.62 ms with 512 live positions and 68.77 ms with 3,072.

Why did the time barely change? Most of the extra positions were healthy. Their saved prices put them outside the range the contract needed to inspect. The cost of settling the 128 liquidations stayed much the same.

![With 3,072 positions, Optimized Lazy took 68.77 ms to close 128 trades. A full scan took 110.08 ms.](/publications/automatic-liquidations/scaling.png)

For comparison, Exhaustive Batch shares the same market calculations but checks every position. At 512 positions the two methods finished within a millisecond of each other. At 3,072, the index saved **41.31 ms** per sweep.

These are warm Cranelift EndBlock measurements. They exclude state persistence and consensus. The distribution of positions across accounts also differed between book sizes. Mainnet block time is a separate measurement. The same proposal reduced the minimum block commit duration from 400 to 200 ms.

## Why One Scheduled Call?

Sai Pulse already reserves the last
EndBlock call for `sweep_conditional_orders` after market fills. This gives
a pending market request the first chance to change a position. Sai skips
a repeat sweep at the same height.

Suppose BTC and ETH have conditional orders while BTC and NIBI have live
positions. Sai collects the three market IDs before pricing either search.
It loads BTC once. The oracle helper deduplicates the base and quote token
IDs and asks for all stamped prices in one `GetPricesStamped` query.
Sai reads the USDC exchange rate separately and reuses that result in
settlement. A missing token price skips the markets that depend on it.

![Each search has 256 inspections. Both share 128 attempts, split 64 and 64 when both queues fill.](/publications/automatic-liquidations/pulse-shared.svg)

A second Pulse call would have its own in-memory state. Keeping the two
searches together lets Sai read a storage key once across discovery and
settlement, retain the final change to each written key, and combine
payouts to each Vault. A stop and a LIQ match on the same trade use
one attempt. The resolver chooses the action against the current trade.

Sai isolates LIQ discovery in a storage transaction. A bad fee snapshot
rolls back the rank and cursor updates and records `auto_liq_discovery=failed`.
Ordinary candidates can still settle. A failed attempt consumes a slot.
A downstream contract failure can still revert the whole sweep.

[Execution and cache lifetimes](/blog/00-01-01-automatic-liquidations/settlement) explains
which writes survive each failure and why fills recheck open interest.

## Why Search by Price and by Live Key?

A long becomes eligible when the oracle price falls to its LIQ price or
below. A short becomes eligible when the oracle rises to its LIQ price or
above. The index converts both
comparisons into ascending scans. The prefix is `(market_id << 1) | side`
with 0 for longs and 1 for shorts. For a short, rank is the integer price
in decimal atoms. For a long, rank is `u128::MAX - price_atoms`. Subtract
the oracle price from the same maximum to get the long search boundary.

For example, at an oracle price of 100, longs with thresholds of 110 and
100 precede the long at 90. The first two qualify. On the short side,
90 and 100 qualify. The same inclusive upper-bound scan works on both.

Borrowing accrues even if a position stays untouched. A long saved at 84
can now qualify at 86 while the market trades at 85. For each market side,
Sai widens the search using the smallest recorded borrowing accumulator,
the highest entry price and a bound on price movement per collateral atom.
These extrema can come from different trades. Wider ranges can cost extra
inspections. The exact check uses the current market accumulator and the
trade's initial fee snapshot at the original oracle price.

A crowded range can still exhaust the inspection budget. Sai also walks
`live_trades` in key order, resuming strictly after the last visited key
and wrapping once. Unchanged ranks need no rewrite. A refresh can offer
an eligible position for settlement immediately. At 64 visits per sweep,
3,072 unchanged live keys take 48 successful sweeps to revisit. This
bounds visits under those assumptions. Quotes can be unavailable, a
crossing can reverse between visits, and settlement can take longer.

| Sai state | Contents |
|---|---|
| `LIQ_TRADES_BY_PRICE` · `liq/trades_by_price` | Market-side prefix, rank and encoded trade key, ordered for range scans |
| `LIQ_RANK_BY_TRADE` · `liq/rank_by_trade` | Previous prefix and rank to remove on close or replacement |
| `LIQ_BORROWING_BOUNDS` · `liq/borrowing_bounds` | Three conservative extrema for each market side |
| `LIQ_AUTO_STATUS` · `liq/auto_status` | Last live key visited and next market-side prefix to search |
| `COND_STATUS` · `cond/v2/status` | Sweep limits, receipt settings and ordinary index progress |

The [index walkthrough](/blog/00-01-01-automatic-liquidations/price-index) follows these
keys through the trade lifecycle. The [borrowing calculation](/blog/00-01-01-automatic-liquidations/price-index)
explains why the allowance needs all three extrema.

## How Does the Owner Tune a Running Sweep?

The owner sends this message to the Sai trading contract. The Rust variant is
`AdminExecuteMsg::EditSaiPulseConfig`. It leaves Pulse scheduling unchanged.

```json
{"admin":{"edit_sai_pulse_config":{
  "max_exec_attempts":128,
  "max_inspections_cond":256,
  "max_inspections_liq":256,
  "liq_refresh_target":64
}}}
```

| Field | Default | Range | What counts |
|---|---:|---:|---|
| `max_exec_attempts` | 128 | 1–128 | Distinct trades admitted to the combined batch |
| `max_inspections_cond` | 256 | 1–512 | Matching ordinary entries, including duplicates and waiting entries |
| `max_inspections_liq` | 256 | 1–512 | Live visits plus matching price entries, including repeated visits |
| `liq_refresh_target` | 64 | 1–`max_inspections_liq` | Live keys to visit first within the LIQ allowance |

Omit fields to retain their values. For example, send
`{"admin":{"edit_sai_pulse_config":{"liq_refresh_target":32}}}` to
reduce background work. Sai validates the resulting settings together.
A target equal to the LIQ limit can consume every visit on refresh and
leave no room for a price search. The ordinary search cannot reduce the
LIQ limit. Empty settlement slots do not expand either search.

Query Sai with `{"conditional_sweep":{}}` to verify the settings. The
returned `backfill_complete` and `cursor` describe the ordinary index.
Read `liq/auto_status` directly for the two LIQ cursors. Existing
`configure_conditional_sweep` messages and stored `max_attempts` remain
readable. New messages and query responses use `max_exec_attempts`.

With 128 slots and both queues full, each class gets 64 attempts. If only
20 ordinary orders qualify, up to 108 LIQs can use the remaining capacity.
An odd slot goes to LIQ at even heights and ordinary orders at odd heights.
Sai rechecks eligibility, pending requests and price freshness at execution.
The ordinary candidate preview shows ordinary matches before this allocation.

See [the refresh comparison](/blog/00-01-01-automatic-liquidations/coverage) for the cost of
using spare inspections and the risk of a crossing that lasts one block.

## What Did the Validator Execute?

We ran signed transactions on a private Cranelift validator with the
existing Pulse and Vault contracts. We compared `b6343efe` with `52eb54a7`
on 3,072 positions held by one trader across 64 markets. The test placed
conditional entries on 32 of those markets. Each time below sums EndBlock,
state application and hashing, and commit. It excludes transaction
delivery, networking and time between blocks.

![The median for 64 ordinary entries and 64 LIQs fell from 128.25 to 110.06 ms. Two full blocks fell from 249.17 to 229.58 ms.](/publications/automatic-liquidations/pulse-timing.svg)

1. **Quiet blocks.** Over 100 blocks per setting,
   median and nearest-rank p99 were 12.66 and 20.39 ms before the change,
   then 7.95 and 13.19 ms. At 512 inspections per class and a refresh
   target of 512, the revised build took 18.01 and 20.30 ms. The quiet
   test exercised 512 live visits and zero matching ordinary entries.
2. **Mixed demand.** The 34 nonempty runs
   matched every expected trade ID exactly once. Both builds needed one
   block for 64 of each and two for 128 of each. We repeated those two
   workloads five times per build. Single trials with disjoint market sets
   took 252.90 and 224.70 ms for 128 of each. These comparisons include
   shared reads, fewer rank writes and the new scheduling policy. They
   cannot attribute a speedup to a single change.
3. **Coverage.** Long entries opened at 100. Moving 0, 32 or 64 markets
   to 80 made 0, 64 or 128 higher-leverage positions eligible. Other
   positions stayed healthy. The tests held prices through settlement.
   Brief crossings and many-account fairness need separate evidence.

## How We Verified Each Crossing

We searched Mainnet heights 53,090,464 through 53,156,781 for positive `auto_liq_candidates` counts and independently for `liq_close` events. Both searches returned the same 17 heights. At each height H, the trading contract was the catalyst and the EndBlock close and removal events shared a trade key.

For H−1 we queried the open trade, oracle price and borrowing-inclusive LIQ price on an archive node. For H we compared the oracle quote with the threshold in the close receipt. The receipt's trigger price alone cannot establish a crossing. The table links each height to its block results. Comparisons used full decimal precision.

This checks the transition into each observed close. An earlier crossing that reversed, a position never discovered or a queue too large to settle in one block would require a separate study.

| Close height | Market ID | Side | Prior quote | Prior LIQ | Closing block quote | LIQ at close |
| ---: | ---: | --- | ---: | ---: | ---: | ---: |
| [53,091,814](https://rpc.nibiru.fi/block_results?height=53091814) | 43 | Short | 67.3315 | 67.35307809732080604 | 67.3595 | 67.35307809732080604 |
| [53,091,820](https://rpc.nibiru.fi/block_results?height=53091820) | 1002 | Short | 136.76 | 136.793933213960306982 | 136.825 | 136.79393314906882489 |
| [53,091,872](https://rpc.nibiru.fi/block_results?height=53091872) | 43 | Short | 67.8985 | 67.902023449349181164 | 67.9095 | 67.902023449349181164 |
| [53,092,367](https://rpc.nibiru.fi/block_results?height=53092367) | 1018 | Short | 3607.64 | 3608.007345435063812463 | 3608.01 | 3608.007326474871180647 |
| [53,096,014](https://rpc.nibiru.fi/block_results?height=53096014) | 16 | Short | 59.545 | 59.565711746214793 | 59.575 | 59.565711746214793 |
| [53,106,951](https://rpc.nibiru.fi/block_results?height=53106951) | 0 | Short | 47246.25 | 47248.083616137696078669 | 47248.449999999997 | 47248.083616137696078669 |
| [53,109,735](https://rpc.nibiru.fi/block_results?height=53109735) | 16 | Long | 58.925 | 58.919756393923728038 | 58.895 | 58.919756393923728038 |
| [53,114,209](https://rpc.nibiru.fi/block_results?height=53114209) | 43 | Short | 68.1885 | 68.202538747355674351 | 68.205 | 68.202538747355674351 |
| [53,150,465](https://rpc.nibiru.fi/block_results?height=53150465) | 43 | Short | 68.735 | 68.742371871603019612 | 68.765 | 68.742371694004294322 |
| [53,150,580](https://rpc.nibiru.fi/block_results?height=53150580) | 43 | Short | 68.8455 | 68.853325196266409617 | 68.8565 | 68.853325167953287418 |
| [53,150,750](https://rpc.nibiru.fi/block_results?height=53150750) | 43 | Short | 68.8635 | 68.919076796253699326 | 68.935 | 68.919076796253699326 |
| [53,151,147](https://rpc.nibiru.fi/block_results?height=53151147) | 1 | Short | 1539.6 | 1540.55135026964327405 | 1542.005 | 1540.55135026964327405 |
| [53,151,598](https://rpc.nibiru.fi/block_results?height=53151598) | 0 | Short | 47508.650000000001 | 47529.51003381663288257 | 47553.724999999999 | 47529.51003381663288257 |
| [53,151,608](https://rpc.nibiru.fi/block_results?height=53151608) | 0 | Short | 47558.449999999997 | 47573.362606394258454499 | 47578.800000000003 | 47573.362606394258454499 |
| [53,151,630](https://rpc.nibiru.fi/block_results?height=53151630) | 0 | Short | 47575.449999999997 | 47585.610474523413476434 | 47587.849999999999 | 47585.610474523413476434 |
| [53,153,314](https://rpc.nibiru.fi/block_results?height=53153314) | 38 | Short | 2.221 | 2.223595359091148268 | 2.2245 | 2.223595297725669849 |
| [53,153,381](https://rpc.nibiru.fi/block_results?height=53153381) | 0 | Short | 47862.385000000002 | 47881.409381707974841183 | 47884.334999999999 | 47881.409381707974841183 |

[Executing Conditional Orders on Sai](/blog/00-01-01-conditional-orders) follows the other orders sharing these execution slots.
