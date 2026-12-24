# What Settlement Costs

A price can be reused during the sweep. A balance may already have changed after the previous fill.

Two orders can share a BTC quote even when the first fill changes the
price impact of the second. The design separates data fixed by the
oracle observation, quantities projected for discovery and state that
each fill can change. The lifetime of each value determines where to
cache it.

## How Many Prices Do Two Searches Need?

Suppose the ordinary index names BTC/USD and ETH/USD. The LIQ search
names BTC/USD and NIBI/USD. All positions use USDC collateral.

1. Sai combines market IDs
   before pricing either search. It can read three market configurations
   and use the same BTC configuration for both.
2. The price helper collects
   the distinct base and quote token IDs. One `GetPricesStamped` request
   covers BTC, ETH, NIBI and USD. The helper matches observations by token
   and takes the older timestamp for each pair. A fresh base cannot make
   an old denominator fresh.
3. Each usable market points to a slot in the quote vector. A missing
   ETH observation leaves BTC and NIBI usable. A missing USD observation
   affects all three. A separate `GetExchangeRate` supplies the collateral
   rate. Sai carries that USDC result into settlement. With no usable
   USDC rate the LIQ selector marks its markets unavailable.
4. LIQ discovery reads
   `PAIRS` and `PAIR_OIS` for BTC and NIBI. One `pending_pair` projection
   per market uses the current height and the market's `can_open` flag.
   It yields both side accumulators. ETH needs no such projection for
   ordinary discovery.

A second Pulse invocation would have to reconstruct the overlapping
inputs. Keeping both searches in one call also lets a stop and a LIQ
on the same position share one attempt. Independent inspection limits
keep either search from using the other's visits.

![Selection and revalidation](/publications/automatic-liquidations/snapshot.svg)

1. Read left to right. The first panel shows the long price search. The other panels show the fee calculation and the order of attempts.
2. The prices and rates are illustrative. The two saved rates produce charges of 9% and 2% of each position's own notional before flooring. The 0% short accumulator has no effect on these longs.
3. One market calculation suffices. Each attempt still needs its own current state. A stale rank can invalidate the first panel's shortcut.

### How Much Repetition Can Discovery Remove?

The following counters come from a deliberately oversized selector
test. Its 625 visits exceed the configurable inspection limit.

The equality test runs two successive sweeps per side. Each sweep
reserves 125 refresh slots and reads 500 ranks. All 125 refresh rows
also appear among the rank rows. The 625 inspections produce exactly
500 distinct candidates. The drift calculation populates the pair
cache, then all 500 threshold checks reuse it. The first collateral
lookup validates the token and the other 499 checks reuse that result.
These counts come from the selector's counters. They exclude settlement
and fixture construction.

In the missing quote test, one of 64 markets has no oracle entry.
The selector reports that market once. It returns all 126 eligible
positions from the other 63 markets, matching scalar identities and
thresholds. The two positions with unavailable prices remain unresolved.

## Which Values Must Change Between Fills?

| Value | Valid for | What supersedes it |
|---|---|---|
| Quote and timestamps | One scheduled call | A later oracle observation on a subsequent sweep |
| Projected pair accumulators | Selection at this height | Settlement reads current pair state |
| Initial fee reading | One trade and its current exposure | A fill or resize that resets the baseline |
| Storage point read, including an absent key | The underlying state of this call | A staged write or deletion takes precedence |
| Projected Vault payout capacity | The admitted transfers for this Vault | Each accepted transfer changes what remains available |

Suppose long open interest starts at 1,000. Two closes remove 100 and
150. The second starts from 900 and leaves 750. Reusing the original
1,000 for the second subtraction would leave 850. The same issue arises
when a calculation uses the imbalance to determine price impact. The
resolver reads through staged changes even when it reuses an oracle slot.

### Follow One Key Through a Refresh and a Close

The batch implementation
wraps storage in `ReadCache` and then `StorageTransaction`. A point
lookup reaches the underlying storage once and caches the raw bytes or
the absence of a value. Range scans still read ordered rows. Caching
one result for a range would be unsafe as ranks move in and out of it.

| Stage | What a subsequent lookup sees | What can still fail |
|---|---|---|
| Read an existing rank A | A from the base store | A malformed snapshot can abort LIQ discovery |
| Refresh to B | A removed, B inserted in the discovery transaction | Discard all LIQ discovery writes on error, including cursor progress |
| Admit a close | The per-attempt transaction removes B and the reverse entry | If the attempt fails, the successful refresh to B survives |
| Finish the sweep | `LastWrite` retains each key's final set or removal | A downstream contract error can still revert the entire call |

When B disappears during the same sweep, no host write has to persist
the intermediate B value. This saves storage calls. Sai still computed
the rank and checked the close. If A already equals B and the index
entries agree, avoiding the replacement earlier saves more work.

### Where Does the Failure Boundary Sit?

Candidate merging
preserves the ordinary reservation, deduplicates by trader and index,
then lends spare capacity. The resolver checks each selected trade
again. A failed attempt spends its slot. An error confined to LIQ
discovery leaves ordinary settlement available. The height guard
prevents a second scheduled sweep from spending the limits again.

Vault admission
caches each Vault's payout window, including a failed lookup. A Vault
that cannot answer therefore costs one query across all attempts. Sai
checks an ordered sequence of payouts before combining messages by
Vault. For example, a Vault with 5 available cannot pay 8 first and
receive 8 later just because the final net change would be zero. A
rejected attempt must leave capacity available to later attempts.
Batch application tests
exercise the enclosing rollback when a downstream message fails.

## Where Does the Time Go When 128 Liquidations Settle?

For a current compiler comparison, see [the matched 512-position replay](/blog/26-12-24-automatic-liquidations/discovery#what-changed-under-cranelift).
Exhaustive Batch found and closed 128 positions in 163.22 ms on Singlepass
and 69.50 ms on Cranelift. Use the profile below to understand the work
inside settlement. Its individual stages have yet to be timed on Cranelift.

To isolate the cost of settlement, this fixture makes every position
eligible and fits the entire population within the attempt budget.
Batch found **128 of 128** eligible longs across 64 markets in **9.55 ms**
and closed all 128 in **147.08 ms** including discovery. The difference
of medians estimates **137.53 ms** for settlement and downstream work,
or 1.07 ms per close averaged over this batch. Both controls ran Wasm
EndBlock on the validator host. One trader held two longs per market. The price
fell from 100 to 80 with zero borrowing. Commit and consensus are outside
the timer. The earlier 1.248 ms result
covered 512 of 512 longs in native Rust with mock storage and oracle.

### Does Writing the Final Values Take Most of the Time?

The largest measured stage was **fee and credit processing**. Across
128 closes it took 32.53 ms. Sending the final changes to host storage
took 1.38 ms. Sai had already done most of the accounting by then.

![Median time per batch of 128 liquidations ranged from 32.53 ms for fees and credits to 1.38 ms for final writes.](/publications/automatic-liquidations/settlement.svg)

Read each bar as the time for the whole batch. For example, closing a
long reduces outstanding exposure. Sai updates the borrowing records
and open interest, then adjusts the exposure used to calculate price
impact. The fourth bar includes both operations. The stage timers
measured medians of 12.86 ms and 6.69 ms respectively. The median of the
combined interval was 19.59 ms.

| Work during one 128-close batch | Median ms |
|---|---:|
| Fee tiers, closing fees, deferrals and credits | 32.53 |
| P&L routing, trade records, indexes and cleanup | 21.92 |
| Trigger checks and trade context | 20.02 |
| Borrowing, open interest and price impact updates | 19.59 |
| Admission, merging tentative changes, payouts and write deduplication | 15.33 |
| Borrowing quote, trade valuation and allocation checks | 10.14 |
| Sending final sets and deletes to host storage | 1.38 |

1. Each row is a median over 16 replays. An instrumented Sai build
   signals phase boundaries with dummy reads. The intervals cover
   120.99 ms of the 150.54 ms traced EndBlock by median total. Discovery,
   response serialization, downstream execution and other host work sit
   outside these intervals. Timers add overhead. Avoid adding medians
   or assigning the remainder to a single cause.
2. In the first baseline run, the Go callbacks for Sai's 584 sets and
   960 deletes took 0.17 and 0.20 ms respectively. Those times sit inside
   the broader flush operation. The 2,522 reads took 1.91 ms. Five
   external query callbacks took 1.93 ms. The downstream Wasm execute
   call took 3.26 ms. Each is a separate median. None measures disk I/O.
3. The bookkeeping row includes 10.94 ms in the trade commit interval.
   This updates the application records inside a tentative transaction.
   The batch later spends 6.22 ms deduplicating writes before sending
   them to storage. Counting callbacks alone misses both costs.

## How Expensive Is the Background Refresh?

The next measurements use a running Cranelift validator with 3,072
positions across 64 markets. They compare earlier refresh policies.
For the current combined sweep see [the release measurements](/blog/26-12-24-automatic-liquidations#what-did-the-validator-execute).
The stage data and
profile use different timers.

### How Does the Cost Change from 0 to 512 Visits?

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

### Is it Worth Checking Whether the Rank Changed?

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

## What Does Settlement Add on Cranelift?

In this earlier validator build the experimental policy reserved 64 refreshes
and left 192 price visits. The comparison holds the population fixed.

We restored the same book with the draft refresh policy and stopped
after discovery. The six control runs
reported every expected trade ID and LIQ price. Each table entry is
the median of three trials in milliseconds.

| Eligible | Discovery only, EndBlock | With settlement, EndBlock | Discovery only, through commit | With settlement, through commit |
|---:|---:|---:|---:|---:|
| 10 | 16.07 | 26.19 | 29.53 | 53.04 |
| 128 | 13.96 | 93.81 | 27.65 | 135.84 |

At 128 closes, enabling settlement added about **80 ms** inside
EndBlock and **108 ms** through commit. The control emitted extra
candidate events, and the two runs could start at different cursors.
The differences estimate the effect of enabling the whole settlement path.

A quiet sweep pays for market inputs and refresh. During a large
crossing, the per-trade accounting, downstream contracts and changes
to the state tree dominate. Reprofiling those stages under Cranelift
would tell us which settlement optimization to pursue first.

The early Wasm tests varied the number of eligible trades and the work allowed per sweep. Keep their compiler and clock boundaries separate from the later Cranelift replay.

## What Does Each Control Measure?

The [four benchmark variants](/blog/26-12-24-automatic-liquidations/discovery#what-do-scalar-batch-lazy-and-optimized-lazy-mean)
differ in how they search for candidates. Scalar and Batch scan live
trades in order. Lazy and Optimized Lazy use the liquidation price index.
Batch and Optimized Lazy share calculations across positions in the same market.
All four hand the resulting candidates to the same settlement code.

The Nibiru host test puts a monotonic
timer and an infinite SDK gas meter around the application EndBlock call.
Each repetition starts from a fresh cache of the same state. Ordinary
conditional selection runs in every build.

1. The disabled control skips automatic candidate discovery.
2. The discovery control selects and counts automatic candidates, keeps
   cursor and book writes, then drops the added candidates and quotes.
3. The full build sends the selected candidates through settlement,
   including any rechecks, messages and Vault operations.

Subtract the disabled result from each of the other two to estimate
incremental discovery and incremental total cost per block. Subtracting
discovery from full estimates how much settlement adds. None of these
differences measures a phase directly. An internal marker around the
contract call would miss downstream dispatch. These controls avoid that
error, but include build differences and the extra count attribute on
the discovery path. We do not time state commitment.

## How Do We Check the Work?

For the timing comparison, one trader opens 512 longs through ordinary
limit orders at 100 with 10 USDC each. The fixture uses 64 configured markets, either one or
64 occupied, and 128 attempts. A seeded permutation selects ten or zero
positions at 5x leverage. The rest use 2x. After 1,001 blocks the price
falls to 80. Borrowing rates are zero. The runner queries every live
threshold through Sai's paginated trading snapshot and checks eligibility
against the fixture before timing. This workload isolates selection from
accrual. It cannot measure a stale index under positive borrowing.

The test checks unique opening IDs, sweep execution, the identity and
status of each close and an unchanged event hash across repetitions.
Paired analysis checks that every discovery
count equals the corresponding full close count and that SDK gas is
constant across measured repetitions. A count alone cannot establish
identity parity between separate builds. Each build gets an instrumented
storage observation and two warm-ups before 100 measured calls in the
integrated Host A experiment and ten in the pilot. The runner rotates
control order across fixtures.

## What Does a Quiet Block Cost?

Host A measurements
at Sai `eada5474` give two different answers for the cost of a quiet
block. Optimized Lazy had the lowest median time in one market. Batch used the
least gas in both layouts.

| Selector | Markets | Median ms | p99 ms | SDK gas |
|---|---:|---:|---:|---:|
| Scalar | 1 | 94.30 | 97.62 | 38,324,763 |
| Batch | 1 | 8.16 | 10.26 | 1,460,874 |
| Lazy | 1 | 20.83 | 23.95 | 7,247,613 |
| Optimized Lazy | 1 | 4.59 | 6.04 | 1,812,397 |
| Scalar | 64 | 95.67 | 99.29 | 38,329,374 |
| Batch | 64 | 10.95 | 12.30 | 1,984,509 |
| Lazy | 64 | 40.35 | 43.42 | 12,245,513 |
| Optimized Lazy | 64 | 11.37 | 13.82 | 2,472,862 |

1. Each row summarizes 100 full Wasm EndBlock calls on the same cached
   fixture. Time and SDK gas include storage, oracle queries and the
   settlement path. None of the 512 longs qualified or closed.
2. The market count includes only occupied markets out of 64. With a 128-attempt budget,
   Scalar and Batch examine 256 trades. Lazy and Optimized Lazy refresh 64 trades
   and have no crossed ranks. These counts follow from the selector
   limits and zero-drift fixture. The host did not count identities.
3. Lower is cheaper. Sharing inputs cut Lazy's median time
   by about 78% in one market and 72% across 64. Optimized Lazy's advantage
   over batch disappeared across 64 markets.
4. The 99th percentile is the 99th ordered sample. These repetitions
   reuse one position layout with a warm host cache. No commit or index
   creation cost is included.

## Which Selector Finds All Ten Positions?

Across 64 markets, Lazy and Optimized Lazy closed all ten. Scalar and Batch each
closed six. The inspection limit stayed at 256. For each pair of replays,
we subtract disabled time from discovery-only time to estimate discovery.
We subtract discovery-only time from full time to estimate settlement.
The full column gives the measured EndBlock time.

| Selector | Discovery ms | Settlement ms | Full ms | SDK gas | Closed |
|---|---:|---:|---:|---:|---:|
| Scalar | 94.04 | 6.87 | 101.99 | 39,462,806 | 6 |
| Batch | 10.75 | 7.01 | 18.26 | 3,117,965 | 6 |
| Lazy | 41.40 | 12.84 | 54.93 | 14,479,960 | 10 |
| Optimized Lazy | 11.40 | 11.61 | 23.64 | 4,119,503 | 10 |

1. Each row uses 100 Wasm EndBlock repetitions per control. Discovery
   includes storage and oracle access. Settlement includes downstream
   effects. Full time and gas include both and the surrounding block
   work. Times are medians per block, so the estimates need not sum.
2. Ten of 512 longs qualify. Scalar and batch inspect 256 and close
   six. Lazy and Optimized Lazy refresh 64 and encounter ten crossed ranks. Two
   crossed identities, 29 and 36, overlap the refresh, leaving 72
   distinct checks inferred from this fixture.
3. Lower cost and more closes are both desirable. Batch saves 5.38 ms
   per block against Optimized Lazy but defers four positions. Comparing full
   times alone would miss this coverage difference.
4. Control order rotates across fixtures. The algorithm order was
   Optimized Lazy, Batch, Lazy, Scalar. The two closest medians could reflect
   order effects. The timing sample excludes setup, commits and the
   first three calls in each case.

## What Does a Bounded Sweep Cost at 50,000 Positions?

With 64 occupied markets and no eligible longs, batch used 1,986,130
SDK gas per Wasm block. Optimized Lazy used 2,474,042. These are small
changes from their costs at 1,000. The inspection cap keeps work nearly
constant as the population grows. The fraction covered changes sharply.

| Long positions | Batch quiet | Optimized Lazy quiet | Batch closes | Optimized Lazy closes |
|---:|---:|---:|---:|---:|
| 512 | 1,984,509 | 2,472,862 | 6 | 10 |
| 1,000 | 1,985,272 | 2,473,180 | 0 | 10 |
| 5,000 | 1,985,811 | 2,473,699 | 0 | 10 |
| 10,000 | 1,985,721 | 2,473,692 | 0 | 10 |
| 50,000 | 1,986,130 | 2,474,042 | 0 | 10 |

1. Each row compares two fixtures in the gas results.
   Quiet columns give total SDK gas per full EndBlock with zero eligible
   positions. Neither selector closed a position. The last columns count
   closes out of ten eligible positions in a separate first measured block.
2. All cases use one trader, 64 occupied markets and 128 attempts. Batch
   checks 256 live keys. Optimized Lazy reserves 64 refreshes and can also
   read the ten crossed ranks when ten qualify. The two sets can overlap.
3. Lower gas and more closes are better. At 50,000 positions a batch
   page covers just 0.512% of the population. In this placement,
   Optimized Lazy found all ten. It used 4,096,840 SDK gas for that block,
   including storage, oracle access and settlement. Batch used the
   same gas as in the quiet block because it did not reach any matches.
4. We verified three calls per build after one observation and two
   warm-ups. Gas was identical within each case. Concurrent execution
   makes wall-clock comparisons unreliable. A single permutation does
   not estimate the probability of a miss under live traffic.

The full matrix contains 320
full runs and 16 disabled controls. Host A contributed the four
one-market long runs at 50,000 with ten eligible and all 16 runs with
128 eligible at 50,000. Host B contributed the other 316 runs.

Each eligibility count has 20 layouts per selector across five sizes,
one or 64 markets and two directions. Shorts use a mark of 120. Optimized Lazy and Lazy found every eligible position in every layout.
Scalar and Batch each closed 4 of 20 possible singletons, 24 of 200 in
the ten-position cases and 432 of 2,560 in the 128-position cases.
These totals count one measured block per layout. They give each
fixture the same number of blocks and reuse the same seed throughout.
A partial final batch of opening fills can advance cursors during setup.
The measured block starts from the resulting state. We did not reset
cursors to force a favorable starting page.

## Why Did the 128-Eligible Fixture Fail at 50,000?

The original run failed during opening. The host expected `filled` and
received `failed` for trade 49,904 after 49,904 successful fills. The
exposure check
enforces both the pair and group limits. Every pair shared a single
group with a 1,000,000 USDC limit. Even with a 0.1% opening fee and no
discount, 49,872 positions at 2x and 128 at 5x require at least
49,872 × 19.96 + 128 × 49.75 = 1,001,813.12 USDC of open interest.
The event exposed no error reason. The arithmetic and the controlled
rerun support this diagnosis.

For those 16 cases the test patch
raised the group and occupied pair limits to 2,000,000 USDC. We kept
the Wasm, prices, balances, fee schedule and seed fixed. The borrowing
rate was zero. Under both limits a 512-long, 64-market Optimized Lazy control
closed the same ten IDs with 4,119,503 SDK gas and identical events.
The archive retains the diagnostic under `chain/wide/limit.log` and
the original failed fixtures alongside the successful measurements.
The ceiling in each row matters when comparing across populations.

With 50,000 longs and 128 eligible across 64 markets, batch closed
IDs 304 and 320 for 2,688,535 SDK gas. Optimized Lazy closed all 128 for
15,738,622 gas. The first qualifying ID need not lie among the first
256 because setup can advance the scan. The 128-eligible results cost
more partly because Optimized Lazy performed 126 additional settlements.
The [committed study](/blog/26-12-24-automatic-liquidations/coverage) tests consecutive blocks
on an independent fixture.
