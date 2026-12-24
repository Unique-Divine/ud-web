# Refresh Budgets and Missed Crossings

A fast search can miss a trade. These experiments follow individual positions through borrowing drift, competition, and price recovery.

The combined sweep settled every expected trade in 34 nonempty trials
with persistent crossings. A separate synthetic test missed 832 of
3,184 windows with the same 64-of-256 refresh allocation. The first
test lets Sai keep trying. The second asks whether Sai sees each
opportunity before it disappears.

A **visit** spends one inspection on a live key or matching price entry.
A **check** evaluates a distinct position at the current price. A
**candidate** qualifies during discovery. An **attempt** runs the
resolver. To count a **close**, check the successful outcome and the
remaining live set after commit. One trade can consume two visits,
one check and zero attempts if the settlement queue is full.

## Why Reserve 64 Visits?

With a stable population, a working cursor and a successful sweep every
block, divide the number of live keys by the refresh target and round up.
The result bounds a full walk. The price search can reach a trade sooner.

| Live trades | Target 32 | Target 64 | Target 128 | Target 256 |
|---:|---:|---:|---:|---:|
| 134 | 5 | 3 | 2 | 1 |
| 512 | 16 | 8 | 4 | 2 |
| 3,072 | 96 | 48 | 24 | 12 |
| 50,000 | 1,563 | 782 | 391 | 196 |
| Price visits left from 256 when the target fills | 224 | 192 | 128 | 0 |

These are sweeps, independent of block duration. A missing quote can
advance a cursor without checking the position. Inserting new keys
during a walk can change the interval. A target of 256 can give up the
very price search that would have found a sudden crossing immediately.

## How Can Borrowing Reverse the Rank Order?

At height 100, the fixture places 511 identical 10× longs ahead of a 4.88×
long entered at 110. An administrative repair sets the last trade's
leverage and price. After 10,000 blocks of borrowing accrual the last
trade has the highest exact threshold. The cached book still ranks it last.
All positions use the same market.

The rank reversal
starts with a liquidation threshold near 91.9672 for the last trade and
92 for the other 511. After accrual the thresholds are about 92.52985
and 92.51149 respectively. At the last trade's exact threshold, only
that long qualifies. Its notional is 488 USDC.

For each of 28 heights the exhaustive scalar reference determines eligibility
before a bounded sweep. The trade qualifies at heights 10,100 through
10,102. A recovery to 100 removes it from eligibility for three blocks.
The previous adverse price returns at height 10,106 and persists through
10,127. The experiment leaves every trade open to observe repeated checks.
The second window remains open when the observation period ends.

## Which Policies Found the Trade in Time?

A **refresh slot** lets the selector inspect the next live position in
identity order regardless of rank. The other slots go to the price index.
If the same trade appears in both searches, it costs two slots and one
exact calculation. With no reservation, the price search can repeatedly
consume the entire budget on the same healthy trades.

Each row summarizes 28 blocks for one book. Lazy and Optimized Lazy produced
identical values. Delays count blocks from the start of each
window, so zero means the selector found the trade immediately.

| Slots reserved out of 256 | First window delay | Second window delay | Distinct trades checked | Storage writes |
|---:|---:|---:|---:|---:|
| 0 (0%) | Missed | Unseen | 256 | 25,628 |
| 25 (10%) | Missed | 14 | 512 | 24,552 |
| 64 (25%) | Missed | 1 | 512 | 24,048 |
| 128 (50%) | Missed | 0 | 512 | 24,560 |
| 256 (100%) | 1 | 1 | 512 | 28,728 |

1. Each row counts one 28-block trace. Smaller delays mean earlier discovery. A miss means the window ended. Unseen means the observation ended first.
2. The reservation rounds down. Writes include cursor changes and every set or removal in the sweep. With zero reserved slots, the rank search still refreshed the same 256 trades a total of 6,400 times.
3. Eventual coverage cannot guarantee detection before recovery. No attempts settled in this trace.

Why did the 50% policy find the second crossing immediately while the
100% policy took another block? With 128 refresh slots, the scan
reached the last trade during the recovery and updated its rank. At
height 10,106 the price search could use that rank. With all 256 slots
reserved for refresh, no slots remained for a price search. The scan
had to return to the second half of the live list.

![Two eligibility windows](/publications/automatic-liquidations/windows.svg)

1. Each square represents one height for the same long. Each row repeats the trajectory with a different share of 256 raw inspections assigned to live rows.
2. Green means the selector found the trade during that block. Amber means it qualified but was absent from the candidate list. Gray means it recovered. The plotted records cover 140 Optimized Lazy observations.
3. With all slots reserved for refresh, the selector alternated between two groups of 256. That found the first crossing but added a block of delay in the second. Recording repeated discoveries requires leaving the position open.

## Which Price Crossings Did Round-robin Refresh Miss?

Over 64 blocks, Lazy and Optimized Lazy each missed 832 of 3,184 eligibility windows
with 64 of 256 inspections reserved for refresh. Even with every slot reserved, 496
positions crossed for a single block and only 256 could be checked.
Those 240 misses reflect the inspection cap alone.

### What Counts as a Miss?

At each height an exhaustive scalar scan identifies trades at or beyond
their exact liquidation price. A trade that qualifies on three consecutive
blocks contributes one window. If it recovers and qualifies again, it
contributes another. All windows ended before the trace stopped. The
denominator includes 512 windows while the market was closed. Excluding
them, the 25% policy missed 688 of 2,672 windows.

Lazy and Optimized Lazy returned identical candidates and made identical inspections
and rank rewrites at every step. Each row represents one selector over
64 consecutive heights with 512 live trades. The 10% reservation rounds
down to 25 slots. All other reservations use the stated fraction of 256.

| Refresh | Missed windows / 3,184 | Longest gap (blocks) | Oldest rank (blocks) | Ranks rewritten |
|---:|---:|---:|---:|---:|
| 0% | 1,280 | 29 | 63 | 32 |
| 10% | 1,127 | 21 | 21 | 2,183 |
| 25% | 832 | 8 | 8 | 4,800 |
| 50% | 624 | 4 | 4 | 8,704 |
| 100% | 240 | 2 | 2 | 16,384 |

1. Each row summarizes one 64-block replay. The gap counts elapsed blocks between consecutive exact checks of one identity. It excludes time before the first and after the last check. Every trade received a check.
2. Rank age measures blocks since insertion or replacement just before discovery, including same-block edits. Rewrites count ranks saved during discovery, even if the price stayed unchanged.
3. Smaller gaps mean more frequent checks. A successful eligibility check can leave a rank untouched, which explains the 63-block age at zero reservation.

![Cost and coverage of round-robin refresh](/publications/automatic-liquidations/regimes.svg)

1. Each bar represents one trace with the stated percentage of 256 inspections reserved for refresh on each of 64 blocks. The two books agreed, so their counts appear once.
2. Fewer misses and younger ranks improve coverage. More rewrites require extra storage work. At 25%, 4,800 rewrites left 832 windows unseen. At 100%, 16,384 rewrites still left 240 unseen.
3. The denominator includes price crossings while the market was closed. The simulation holds all positions open and measures neither payout success nor losses.

A larger reservation helped overall but could still cost coverage in a
particular window. During steps 11 and 12, the 25% policy missed 192
positions. The 50% policy missed 256. A refresh can overlap a rank match,
consuming two inspections for one exact check.

### How Did Borrowing and Prices Change?

The synthetic market starts with 512 identical 10× longs at 100, each
backed by 100 USDC. Step zero is height 100. The pair rate starts at
0.0001 per block before utilization scaling. With long open interest at
half the maximum, a stationary price of 92.02 first reaches the threshold
at step 4. Step 7 sets the rate to zero. A price decline from 98 to 90
then isolates price movement. Step 13 raises the rate to 0.0002 and
resets 16 fee snapshots. The test checkpoints accrual before changes.

The market closes at step 16 and reopens at 22. The test checks price eligibility only.
It uses fixed oracle timestamps and bypasses execution gates.

Administrative repairs switch 256 positions to short at step 24 and
128 more at step 32. The trace verifies balanced open interest, then
short dominance and rising short fees. A jump to 110 at step 34 and a
later stationary price of 107.96 test both sudden and fee-driven
crossings. The synthetic repairs and snapshot resets omit payout and
fee settlement. This experiment cannot predict production loss rates.

The counts above include historical rewrites of identical ranks. The
current implementation checks whether an update would change storage.
The visit limit still applies even when a write is unnecessary.

## Should Spare Attempts Buy More Refreshes?

A spare attempt is permission to settle one more candidate. It says
nothing about how long it will take to find one. The validator study
compared a fixed target of 64 with two alternatives. The first spent
unused inspections from the 256 allowance on more live keys. The second
also permitted expansion to 512 on quiet blocks. Eligible trades found
during extra refresh could compete for settlement in the same sweep.

### Does Adaptive Refresh Find More Eligible Trades?

![Elapsed application time and actual closes for each policy in the first eligible block, from ten eligible longs to a short-lived drop affecting 2,304 longs.](/publications/automatic-liquidations/refresh-coverage.svg)

At 128 eligible positions and no ordinary orders, all three policies
closed the same 128 trades immediately. The draft checked 64 live
positions and 128 price matches. The adaptive versions also used the
remaining 64 inspections. All of the extra positions were healthy.

| Policy | Live refreshes | Exact checks | Median EndBlock (ms) | Median including apply, hash and commit (ms) |
|---|---:|---:|---:|---:|
| Draft | 64 | 192 | 93.81 | 135.84 |
| Spend spare inspections | 128 | 256 | 112.76 | 174.17 |
| Allow quiet expansion | 128 | 256 | 113.19 | 169.77 |

The two adaptive policies did the same work on this block. An eligible
trade prevents quiet expansion. The difference between their medians
illustrates the variation in three trials. Each trial restored the
same starting positions, but the number of warm blocks and the live
cursor could differ when the signed price update landed.

The default keeps 64 visits and lends unused **attempts** across the
two queues. It leaves spare **inspections** unused. The [refresh
profile](/blog/26-12-24-automatic-liquidations/settlement#how-expensive-is-the-background-refresh) shows
the time cost of turning this into a full background walk. An operator
can raise the target and LIQ inspection limit together when shorter
revisit intervals justify that cost.

## What Happens When Ordinary Orders Compete?

On the CI Wasm replay, 128 persistent LIQs competed with 1,024 pending
entries. The initial 3,072 live positions belonged to one account.
Both queues had enough work for two blocks.

| Blocks | LIQs per block | Entries per block | LIQs left | Entries left |
|---|---:|---:|---:|---:|
| Start | ,  | ,  | 128 | 1,024 |
| 1 | 64 | 64 | 64 | 960 |
| 2 | 64 | 64 | 0 | 896 |
| 3–9 | 0 | 128 | 0 | 0 |

An independent run held the quote at 86.6675. After checkpointing the
zero rate, the test set the rate to 0.001 at height 1,034. Trades 0–9
closed at 1,050, exactly 16 blocks later. This checks the path from
accrual through settlement with no oracle movement. It does not cover
a transient reversal behind a crowded prefix.

## How Fast Can a Large Backlog Clear?

Earlier validator tests isolated the settlement cap by removing ordinary
competition. Their market layout and scheduler differ from the mixed
workload above. They illustrate the difference between total throughput
and the waiting time of any one account.

Height 1,919 moved the mark from 100 to 80. All 50,000 positions had
liquidation prices above 80 in the historical snapshot and borrowing was
zero. We sent no further transactions. The 382 heights between the last
opening and this price change are outside the measured windows.

The 391 consecutive blocks
cleared every position. Heights 1,919 through 2,308 each closed 128.
Height 2,309 closed the final 80. All 50,000 IDs matched exactly once.
The final snapshots showed zero live trades, pending entries, base
exposure and open interest. With 128 attempts per block, this is the
minimum number of blocks that could clear the backlog.

## Do Two Traders Get Equal Access Across Markets?

The 50,000-position test measures total clearance for one trader. To
check how attempts were distributed, we split a smaller backlog evenly
between two traders and two markets. Both traders finished with the
same number of closes, but the distribution differed within each block.

A separate 218-block record
covers two traders, each with 128 positions in each of two markets.
All 512 positions opened at 100 over heights 64 through 67 with 10 USDC
and 5x leverage. The mark alternated between 85 and 84.01 for 20 updates.
Neither trader lost a position before the mark fell to 80 at 274.

The next four blocks closed 128 each. In block 274 the validator account
closed 32 on each market. The second trader closed 64 on market 0 and
none on market 1. In 275 that trader closed 64 on market 1 and none on
market 0. By 277 every ID had closed exactly once. The record's
`closed` field groups counts by trader and then by market in ID order.
We infer market from alternating position IDs in the input transactions.

Each trader cleared 256 positions, yet a trader-market combination could
receive zero of a block's attempts. A single finite burst cannot prove
a delay bound.

## How Should We Evaluate Rollout?

1. Restore the same starting snapshot for an exhaustive reference and
   the bounded selector. At each height compare trader and trade index,
   side, exact threshold and quote availability before applying fills.
2. Group consecutive eligible heights for each trade. Record first
   inspection, first candidate, first attempt and committed close. Mark
   windows still open at the end separately. Break down delays by market,
   trader and side, including positions with no stop.
3. Separate unavailable quotes, excluded market hours, exhausted searches,
   full settlement queues and failed attempts. Increasing the refresh
   target only directly addresses how often live keys get visited.
4. Measure EndBlock, application and hashing, and commit on the same
   blocks. Report tails alongside counts of missed windows and committed
   IDs. Replay short shocks and continuing arrivals before setting a
   production time or coverage target.

The combined sweep and earlier refresh experiments used different builds. Use paired results within one study to judge the cost of a larger refresh target.

## How Does the Combined Sweep Perform?

On December 23 we compared the previous draft
with the revised Sai contract
on a private Cranelift validator. One trader held 3,072 positions on
64 markets. Pulse issued its usual EndBlock call. The new contract can
close eligible trades on the first sweep after migration.

![Median quiet time fell from 12.66 to 7.95 ms. Clearing 64 ordinary entries and 64 LIQs took 110.06 ms. Twice the workload took 229.58 ms across two blocks.](/publications/automatic-liquidations/pulse-timing.svg)

1. **What the clock measures.** Each observation adds EndBlock, applying
   and hashing state, and commit. A two-block observation sums those
   stages twice. Time waiting for a block and delivering transactions
   falls outside this measurement.
2. **What changed.** Both searches now share market configuration and
   stamped token prices. The point-read cache and final write per key
   cover discovery and settlement together. A healthy position whose
   rounded LIQ price did not change keeps its existing index entries.
   The timing difference includes all these changes.
3. **What settled.** We verified the exact trader-relative indices and
   action types in all 34 nonempty trials.
   In each build the 64 + 64 and 128 + 128 workloads ran five times each.
   Prices stayed across the threshold until settlement. These trials
   leave the [brief crossing problem](#which-price-crossings-did-round-robin-refresh-miss)
   open.

### What Happens When Both Queues Fill?

Each cell shows **milliseconds through the last required commit** for
the revised build, followed by the number of blocks. The two balanced
workloads use medians. The other busy cells are single observations.

| Ordinary entries | 0 LIQs | 64 LIQs | 128 LIQs |
|---:|---:|---:|---:|
| 0 | 7.95 · 1 quiet block | 72.19 · 1 | 115.19 · 1 |
| 64 | 62.56 · 1 | 110.06 · 1 | 169.64 · 2 |
| 128 | 99.88 · 1 | 170.72 · 2 | 229.58 · 2 |

The first block in the lower right cell admitted 64 entries and 64 LIQs.
The next block cleared the remaining 64 of each. All 128 LIQs settled
exactly once. With disjoint market sets, one trial of that workload took
224.70 ms versus 252.90 ms on the prior draft. That control put all live
trades on 32 markets and all new entries on the other 32.

The quiet series contains 100 blocks
per setting. Median and nearest-rank p99 fell from 12.66 and 20.39 ms
to 7.95 and 13.19 ms. With both inspection limits and the refresh target
set to 512, the revised build took 18.01 and 20.30 ms. This last test
visited 512 live trades per block. No ordinary entries matched. Spending
the entire LIQ budget on live visits can leave zero visits for price ranks.

### When Should We Increase the LIQ Refresh Target?

**Start with 64 live visits per sweep.** The owner can change both LIQ
limits together on Sai without another migration. Keep ordinary
inspections at 256 and shared execution attempts at 128 in either case.

| Setting | Live target | Total LIQ inspections | Price visits left if target fills | Sweeps for 135 live keys | Sweeps for 3,072 |
|---|---:|---:|---:|---:|---:|
| Launch | 64 | 256 | 192 | 3 | 48 |
| Faster background walk | 128 | 320 | 192 | 2 | 24 |

These intervals assume stable membership and successful sweeps. Price
search can reach a position earlier. A visit with a missing quote cannot
confirm eligibility. Neither interval guarantees a close.

| Cranelift quiet blocks, 3,072 positions | Median (ms) | p99 (ms) |
|---|---:|---:|
| Earlier fixed-count control, 64 visits | 17.08 | 25.42 |
| Earlier fixed-count control, 128 visits | 21.18 | 35.49 |
| Combined sweep, 64 visits | 7.95 | 13.19 |


## What Does Refreshing a Position Cost?

The following experiments used the earlier December 22 builds. The combined sweep above is the later implementation.

An idle settlement slot can stay empty without doing any work. A refresh
still costs time, even when the trader owes no more borrowing fees than
last block. Sai reads the trade and its fee snapshot, calculates its
current LIQ price and normally replaces the saved rank. The trader's
fee snapshot stays intact. No payment goes to the Vault.

### Which Budget Pays for a Refresh?

In the December 22 draft, an
**inspection** visits a live trade or an index entry. An **attempt**
lets the settlement code recheck an order and try to execute it.
Ordinary orders include take-profits, stop-losses and limit entries.

In that earlier build with a cap of 128 attempts, the two
searches share 256 inspections. Ordinary orders can use up to 128
inspections first. By default Sai reserves a quarter of the remaining inspections
for live refresh. Separately, the executor reserves half its attempts
for ordinary orders when both queues are full.

| Ordinary inspections used | Inspections left for LIQ | Guaranteed live refreshes | Available price-index visits |
|---:|---:|---:|---:|
| 0 | 256 | 64 | 192 |
| 64 | 192 | 48 | 144 |
| 128 | 128 | 32 | 96 |

In that build the owner set `refresh_target` on `configure_liquidations`. The value
counts live visits per 256 available inspections. Sai multiplies the
remaining inspections by this target, divides by 256 and rounds down.
A nonempty budget always gives the live cursor at least one visit.
For example, a target of 32 with 128 inspections left gives 16 visits.

The default is 64. The allowed range of 1 to 128 leaves at least half
of a full budget for price discovery. Omitting the field keeps the last
setting, including across pauses. Query `liquidation_status` to read it
from `LiqAutoStatus` in `liq/auto_status`. The 0, 256 and 512 rows
below are experimental controls.

The two 64s in the quiet example and the settlement rule count different
things. With no matching orders and no positions to close, the draft
still refreshes 64 positions and attempts zero settlements.

![With ten distinct price matches the draft refreshes 64 trades and the adaptive search visits 246. A quiet block permits a separate experiment with 512 visits.](/publications/automatic-liquidations/refresh-allocation.svg)

Experiment 663 tests
two changes to that rule. **Adaptive refresh** continues through
`live_trades()` after the price search, spending unused inspections up
to 256. **Quiet expansion** also permits up to 512 live visits if the
first search produced no automatic or ordinary candidates and no missing
market quotes. The expansion stops processing trades on the first hit.
It reads the additional live keys in a page, so an early hit can still
pay for reading the page. The cursor advances only through visited keys.

Both policies offer new hits to the current sweep. Neither increases the
128-attempt limit. A position found by both searches consumes two visits
but needs only one exact threshold check. With 3,072 unchanged, healthy
trades, the cursor takes 48, 12 or 6 blocks to complete one lap at 64,
256 or 512 visits per block. A price search can find a trade sooner.

### Did the Release Build Honor the Target?

We deployed the optimized Wasm from the liquidation prototype
on a fresh Cranelift validator. Pulse scheduled Sai at EndBlock.
One account opened 3,072 positions across 64 markets. After 24 backfill
pages of 128 trades, Sai still had automatic discovery disabled and
reported a target of 64.

| Height | Owner or oracle action | Inspections | Candidates | Closes |
|---:|---|---:|---:|---:|
| 763 | Start discovery only, target 32 | 32 | 0 | 0 |
| 773 | Restore target 64 | 64 | 0 | 0 |
| 785 | Move prices from 100 to 80 | 192 | 128 | 0 |
| 796 | Enable settlement, omit target | 192 | 128 | 128 |
| 808 | Disable automatic discovery | 0 | 0 | 0 |

The event summary lists the
same 128 trade IDs in discovery and settlement. The next block after
settlement emitted zero conditional outcomes. Disabling the sweep left
the target at 64. This checks the release code with empty initial state.
The launch migration built the index during the upgrade.

The release check received
one price move. The timing distributions below use the separate benchmark
build so that we could vary the inspection count independently.

### What Does the Clock Include?

The experiment opened 3,072 positions across 64 markets through signed
transactions on an isolated Host A validator. Each market started with
36 longs and 12 shorts. One funded account owned all positions. The
[earlier GMX-scale replay](/blog/26-12-24-automatic-liquidations/discovery#what-happens-at-3072-live-positions)
used 1,536 accounts and discarded each replay's writes. Here the next
block inherits the previous block's state, including its cursor.

The validator loaded the same Cranelift library as that replay. The
owner backfilled in 24 pages and enabled automatic execution. Pulse
scheduled Sai through its normal EndBlock hook. We measured three
consecutive parts of the application path with a monotonic host clock.

1. **EndBlock** runs Pulse, discovery and any settlement. Even at zero
   refreshes the price search reads the occupied market sides.
2. **Apply and hash** covers the rest of block finalization, including
   copying cached writes into the working tree and computing the new
   application hash.
3. **Commit** persists the tree and resets transaction checking state.

The sum leaves out transaction delivery, consensus waiting and network
propagation. It measures application work on one laptop after warm-up.


### How Much Does One More Refresh Cost?

These runs held the oracle at 100. The market fee parameter was 0.0001
per block, scaled by the open-interest imbalance. Every position stayed
healthy. There were no ordinary orders to execute. The fixed-count controls
kept the price-index allowance at 192 visits so increasing refresh work
could not crowd out the price search.

![At 64 refreshes per quiet block the median was 17.08 ms and p99 was 25.42 ms. A full pass over 3,072 trades takes 48 blocks.](/publications/automatic-liquidations/refresh-table.svg)

![Median application time rises as Sai revisits more positions. The extra points at 256 and 512 include checks for unchanged ranks.](/publications/automatic-liquidations/refresh-curve.svg)

| Live refreshes | Median (ms) | p95 (ms) | p99 (ms) | Maximum (ms) | Extra vs. zero (ms) | Average extra per visit (µs) |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 10.86 | 12.66 | 14.73 | 18.98 | 0 | ,  |
| 64 | 17.08 | 23.23 | 25.42 | 28.88 | 6.21 | 97.1 |
| 128 | 21.18 | 27.91 | 35.49 | 41.78 | 10.31 | 80.6 |
| 256 | 28.62 | 35.15 | 50.45 | 57.64 | 17.76 | 69.4 |
| 512 | 52.11 | 61.92 | 80.39 | 91.42 | 41.25 | 80.6 |

The zero-refresh control still ran the ordinary sweep, fetched market
inputs and searched the price index. Subtracting its median gives an
estimate of incremental refresh cost. Moving from 64 to 256 visits added
**11.54 ms** to the median. Moving from 256 to 512 added
another **23.49 ms**. The last column averages the
difference across all visits. An individual trade can cost more or less.

![Separate medians for EndBlock, applying and hashing the new state, and committing the tree at five refresh counts.](/publications/automatic-liquidations/refresh-stages.svg)

At 512 visits the EndBlock timer alone read 31.07 ms.
The median for applying and hashing writes was 5.50 ms,
and commit took 15.29 ms. The stage measurements
come from 2,100 committed blocks in a separate run with all three timers.
The two adaptive cases also checked for unchanged ranks. Their medians
were 29.53 ms at 256 visits and 49.13 ms
at 512. The next experiment holds scheduling constant to isolate the write check.

### Where Does Refresh Time Go?

![Median times for loading trades, calculating thresholds, preparing rank changes and sending writes to the SDK.](/publications/automatic-liquidations/refresh-profile.svg)

We traced storage calls in a separate validator build over 30 quiet
blocks with 64 refreshes each. The longest measured part of the loop
was preparing rank changes and advancing to the next trade (1.55 ms).
Loading trades and preparing fee inputs took 1.13 ms. Reading the fee
snapshots and calculating LIQ prices took another 1.00 ms.

The contract staged changes during discovery. Once discovery succeeded,
the VM sent 128 removals, 128 saves and a status update to the SDK cache.
Only 0.27 ms elapsed between the first and last write callbacks. The
validator still had to apply, hash and persist state afterward. A fast
handoff to the cache tells us little about the cost of that later work.

The profile uses successive reads
as timing boundaries. The first three bars cover 63 complete intervals
between 64 trade reads. The last covers the entire batch of writes.
These intervals include instrumentation and surrounding loop work.
They cannot isolate the cost of one arithmetic operation or account
for the full block.

### Is It Worth Checking Whether the Rank Changed?

A healthy refresh normally removes the old price key and reverse lookup,
then saves both replacements. The experiment first checked the reverse
lookup, the forward entry and the presence of borrowing bounds. If those
agreed with the recalculated rank, Sai left both keys alone. It still
calculated eligibility, advanced the cursor and preserved the trader's
fee snapshot.

The main study ran 9,000 measured blocks. This table uses just the two
timers available in every run, **EndBlock plus commit**. It omits the
intervening application and hashing step, so compare values within this
table. Each cell shows a median across 300 blocks.

| Live visits | Unchanged, rewrite (ms) | Unchanged, check first (ms) | Accruing, rewrite (ms) | Accruing, check first (ms) |
|---:|---:|---:|---:|---:|
| 64 | 13.88 | 10.18 | 15.66 | 16.46 |
| 256 | 23.70 | 15.20 | 26.90 | 26.80 |
| 512 | 37.84 | 21.26 | 47.42 | 45.61 |

Why did checking help so much more in the first two columns? At zero
borrowing the check eliminated every rank replacement. At the middle
fee setting, longs held more open interest in all 64 markets. Longs
accounted for three quarters of the population and continued to accrue
fees. The 64-visit policy still replaced an average of 48.64 ranks and
paid to verify the rest. The median difference changed sign across
the three passes.

The configured rates were 0, 0.0001 and 0.001 per block before applying
the market imbalance fraction. The last segment inherited the fees from
the middle segment. Even at the higher rate only the dominant side
accrued more fees. Checking first at 256 visits moved the median from
27.32 to 27.37 ms. See all three settings
for p95, p99, maxima and rank replacement counts.

### Can More Refreshes Fix a Backlog?

A position can wait at two different steps. Sai may not have inspected
it yet, or Sai may have found it and run out of attempts. We tested
both by adding 1,024 ordinary limit orders to a book with 128 eligible
longs. In the first draft trial, the sweep proceeded as follows.

| Block after the move | Eligible at start | Discovered | LIQ closes | Ordinary fills | Eligible left |
|---:|---:|---:|---:|---:|---:|
| 0 | 128 | 96 | 64 | 64 | 64 |
| 1 | 64 | 34 | 34 | 94 | 30 |
| 2 | 30 | 30 | 30 | 98 | 0 |

The first block spent 128 inspections on ordinary orders. That left 32
live visits and 96 price visits. All 96 price matches qualified, but
settlement had room for only 64. On the second block Sai found 34
eligible trades. Ordinary orders could use the remaining 94 attempts.

Why only 34? The price search also limits how many market sides it
visits. With 96 price inspections, it can visit at most 96 of the 128
occupied market sides. On the second block the saved starting point put
some markets outside that page. Spare execution capacity could not make
those trades appear on the page. The per-height record
shows the search and settlement counts separately.

### When the Oracle Stays Still

The ten most leveraged longs had an initial LIQ price near 86.66667.
We held the oracle at 86.6675 and increased the borrowing rate. The
first test exposed an important
detail of parameter timing.
Sai sets the new rate before pricing the interval since the last
checkpoint. All ten qualified in the block of the change.

For the gradual test, we checkpointed each market at the zero rate and
set the new rate in the same transaction. This made the unsettled
interval zero at activation. Fees then grew on each successive block.

All nine trials crossed the threshold 16 blocks after the change.
All three policies found and closed the same ten trades in that block.
The draft took a median 28.99 ms through commit, compared with
50.41 ms for spare inspections and 53.06 ms for quiet expansion.
The price search already caught the crossing, so a shorter trip
through the live book could save no blocks here.

### What If the Price Recovers Before the Queue Clears?

At 59, all 2,304 longs qualified at once. We sent a second signed price
update returning the mark to 100. The low price lasted two or three
committed blocks depending on when the recovery transaction landed.

| Blocks below threshold | Trials | Distinct candidates found | Successful closes | Recovered before close |
|---:|---:|---:|---:|---:|
| 2 | 2 | 377 | 256 | 2,048 |
| 3 | 7 | 502 to 503 | 384 | 1,920 |

All policies used all 128 attempts in every affected block. Even
perfect discovery could close at most 384 positions in three blocks.
More refreshes cannot eliminate that backlog. The distinct candidate
counts include trades that Sai
found but never had room to attempt. We reconstructed the overflow
IDs from the cursor and price ordering and checked the attempted IDs
against receipts.

These short windows have unequal lengths, so totals across policies
would reward whichever run happened to get another block. A controlled
comparison of brief, sparse crossings still matters. That is where
discovering a trade one block sooner could change the settlement outcome.
