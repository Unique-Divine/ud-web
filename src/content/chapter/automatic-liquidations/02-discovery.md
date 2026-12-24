# How Discovery Scales

Hold the number of closes fixed and increase the number of healthy positions. This isolates the work a price index can avoid.

## What Do Scalar, Batch, Lazy and Optimized Lazy Mean?

The 512-position fixture starts with 512 entries in the indexed map
`live_trades()`. Each entry identifies a filled, open trade by trader
address and trade index. The map `TRADES` holds the full records.
The timer starts before the selector reads their keys. The [six-trade walkthrough](/blog/00-01-01-automatic-liquidations/price-index) shows how a second index can narrow that search.

A sweep has two jobs. First it picks trades to inspect. Then it calculates
each trade's exact liquidation price and compares it with the oracle price.
The four benchmark variants isolate search order and reuse of inputs.

| Method | How does it choose trades? | What does it share? |
|---|---|---|
| Scalar | Walk live positions in identity order. | Fetch inputs and calculate each trade independently. This is the reference for correctness. |
| Batch | Walk the same positions as Scalar. | Fetch market quotes together and reuse collateral prices and borrowing calculations. |
| Lazy | Search an index ordered by previously calculated liquidation prices. | Reuse market quotes but calculate each candidate's borrowing and collateral inputs separately. |
| Optimized Lazy | Search the same index as Lazy. | Compute market borrowing inputs once per sweep and reuse them across candidates. |

The two choices are orthogonal. An index reduces the number of trades
we need to load. Batching reduces repeated calculations for the trades
we do load. The current selector applies both ideas. Exhaustive Batch
remains useful for checking every ID on a frozen snapshot.

## Why Test 3,072 Positions?

The three snapshots below fall within 27 seconds of each other on
December 22, 2026. A market counts once if it has at least one position.
An address can hold multiple positions and a person can use multiple
addresses.

| Deployment | Block | UTC | Open positions | Holder addresses | Occupied markets |
|---|---:|---:|---:|---:|---:|
| Sai on Nibiru | 52,975,458 | 11:36:03 | 134 | 112 | 20 |
| GMX V2 on Arbitrum | 535,653,976 | 11:36:30 | 2,766 | 1,458 | 146 |
| GMX V2 on Avalanche | 103,793,557 | 11:36:29 | 146 | 96 | 16 |

The Sai query paged through
`trading_snapshot` at one height. All 134 unique trader and trade-index
pairs were filled and open, with 79 longs and 55 shorts. Pending orders
are outside this count. The GMX query read
the [position list](https://github.com/gmx-io/gmx-synthetics/blob/main/contracts/position/PositionStoreUtils.sol)
from each [DataStore](https://docs.gmx.io/docs/api/contracts/addresses/), then read the owner and market for each key.

![GMX on Arbitrum and Avalanche had 2,912 positions versus Sai's 134, 1,530 holder addresses versus 112, and $1.915 billion in 30-day volume versus $284.36 million.](/publications/automatic-liquidations/peers.svg)

Read each bar as a multiple of Sai. For example, 2,912 divided by 134
gives 21.7. Using the same two chains for all three bars keeps the
comparison consistent. The counts exclude Solana and MegaETH.

The GMX deployments held 2,912 position records across 1,530 distinct
holder addresses after deduplication. Sai can represent several trades
for one trader, collateral, market and side where GMX aggregates them.
The comparison sizes the workload. It does not equate accounts or risks.

On December 22, DefiLlama showed [GMX](https://defillama.com/protocol/gmx)
at rank 14 by 30-day perp volume with $9.973 billion. Solana accounted
for $8.058 billion of that total. Arbitrum and Avalanche together
accounted for about $1.915 billion, or 6.7 times
[Sai's $284.36 million](https://defillama.com/protocol/sai). The open
position ratio for those two deployments was 21.7. Using the volume
ratio to scale Sai's 134 rows would suggest only about 900 rows.

A trader can turn over a position many times without adding a single
row at the measurement height. Using the observed position count gives
a closer estimate of the storage the selector must traverse.

## What Happens at 3,072 Live Positions?

We multiplied the earlier population by six. **3,072 open positions**
is 5.5% above the 2,912 observed on the two GMX deployments. We gave
1,536 addresses two trades each, close to the 1,530 distinct addresses
observed there. This tests Sai at a similar population. It preserves
the original 64 markets, fewer than the 146 occupied on Arbitrum alone.

![Optimized Lazy took 9.40, 12.38 and 68.77 ms for zero, ten and 128 closes. Exhaustive Batch took 37.66, 42.83 and 110.08 ms.](/publications/automatic-liquidations/peer-time.svg)

**Optimized Lazy closed all 128 eligible trades in 68.77 ms. Exhaustive Batch
took 110.08 ms for the same IDs.** At 512 positions the corresponding
Cranelift times
were 68.62 and 69.50 ms. The additional live positions made the two
search strategies much easier to distinguish.

| Eligible | Batch discovery (ms) | Optimized Lazy discovery (ms) | Batch full (ms) | Optimized Lazy full (ms) | Closed by each | Still open |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 37.602 | 7.091 | 37.658 | 9.402 | 0 | 3,072 |
| 10 | 37.963 | 7.172 | 42.834 | 12.385 | 10 | 3,062 |
| 128 | 38.560 | 9.502 | 110.084 | 68.771 | 128 | 2,944 |

1. **A quiet block still has a cost.** Exhaustive Batch reads every
   position. Optimized Lazy can skip most healthy positions. The full build
   saved 28.26 ms even when nobody qualified.
2. **Ten closes show the benefit of the index.** Optimized Lazy saved 30.79 ms
   on discovery and 30.45 ms across the full call. Each discovery
   column measures a separate EndBlock build that stops automatic work
   before settlement. Do not add discovery time to the full time.
3. **The quiet Optimized Lazy measurements vary.** Its discovery medians were
   8.91 and 7.00 ms in the two passes.
   The 2.31 ms difference between the pooled quiet medians cannot be
   settlement time because zero trades closed.
4. **Why we chose Optimized Lazy.** Keep exhaustive Batch as the
   reference for checking coverage. A single price shock cannot tell us
   how often a stale rank will hide a borrowing-only crossing.
   Neither method can close more than 128 trades in this configuration.

### How Did We Check Coverage?

The fixture opened 24
batches of 128 positions. Each market had 48 positions. In even markets
36 longs and 12 shorts faced a fall from 100 to 80. In odd markets the
mix reversed and the price rose to 120. A seeded subset of the exposed
side used 5× leverage. The rest used 2×. Borrowing accrued before the
move. Paged contract queries recomputed every threshold and checked all
3,072 identities before the timer started.

Exhaustive Batch checked every live position with shared market inputs.
Optimized Lazy searched the ordered price index and used part of its
256 inspections to refresh ranks in live-trade key order. Each strategy could try 128
closes. No ordinary orders competed for those slots. Discovery-only
replays reported candidate counts. Full replays verified each closed
ID and checked the remaining live set on the first warmup.

The timing samples cover warm
Cranelift EndBlock on the validator host. Each median pools ten calls in each of
two passes with reversed build order. The clock excludes setup, commit
and consensus. The 512-position fixture used four addresses instead
of 1,536, so a change in timing across sizes also includes a change in
how trades are distributed among holders.

The two passes use the selector names
`row` for exhaustive Batch and `hybrid` for the earlier Optimized Lazy
benchmark. The release has one selector. The [committed tests](/blog/00-01-01-automatic-liquidations#what-did-the-validator-execute)
include hashing and persistence and use one account. Keep the clocks
and address layouts separate.

## What Changes When Longs and Shorts Share a Market?

The indexed map `live_trades()` starts with 512 entries, eight in each
of 64 markets. Each key pairs a trader address with a trade index. Four traders each open two
positions per market at 100 with 10 USDC collateral per trade. In half
the markets, six trades are long and two are short. In the other half,
the directions reverse. After 1,001 blocks of borrowing, prices fall to
80 where longs dominate and rise to 120 where shorts dominate. The
market borrowing rate parameter is 0.0001 per block with exponent one.
The charge depends on the open interest imbalance.

Among the 384 trades facing an adverse move, a fixed permutation selects
the first *k* for 5× leverage. The rest use 2×. For each larger *k*, the
earlier targets stay in the set. A separate check of all 512 liquidation
prices verifies which trades actually qualify. At *k* = 128, 65 longs
and 63 shorts qualify across 61 markets.

![First-block discovery coverage and the cost of settling the trades](/publications/automatic-liquidations/mixed.svg)

1. **Left, native search.** The diagonal means every eligible trade was found. Optimized Lazy reserves 64 of 256 inspections for refresh. Batch scans 256 live identities in address order. At ten eligible trades Optimized Lazy found ten and Batch found three. At 128 they found 128 and 44. The cheaper result is useful only if the deferred trades can safely wait.
2. **Right, Wasm execution.** Each point estimates the extra milliseconds spent finding or settling positions in a single Optimized Lazy EndBlock. Both panels use the same target IDs. The native harness seeds records directly, while Wasm opens real orders in a test application. No time from one machine is subtracted from time on another.

## How Much Does the Search Order Buy on Its Own?

Here we remove the validator and time discovery in native Rust with
mock storage and oracle responses. The raw table
includes reads, seeks and exact checks. Only the uncapped rows answer
whether two methods found the same set without an inspection limit.

### Is Optimized Lazy Already Faster at 512 Positions?

| Live longs | Eligible | Scalar ms | Batch ms | Lazy ms | Optimized Lazy ms |
|---:|---:|---:|---:|---:|---:|
| 512 | 0 | 3.967 | 1.255 | 0.226 | **0.151** |
| 512 | 10 | 3.944 | 1.252 | 0.282 | **0.184** |
| 512 | 128 | 3.989 | 1.260 | 0.926 | **0.518** |
| 50,000 | 10 | 401.588 | 107.843 | 0.459 | **0.325** |
| 50,000 | 128 | 401.237 | 107.696 | 1.151 | **0.684** |

Each row gives the median time in milliseconds for 30 uncapped
native Rust sweeps per method, with 64 occupied markets. The timer
stops before settlement. Lower times mean faster discovery.

With ten eligible longs, Optimized Lazy was about 6.8 times as fast as
Batch at 512 positions and 332 times as fast at 50,000. The smallest
population in this comparison was 512. The primary dataset
has five populations × two market layouts × two sides × four eligible
counts (0, 1, 10 and 128).

All four methods found every expected trade in the 80 uncapped fixtures.
Optimized Lazy recorded the lowest median in 79. In the remaining fixture, 512
healthy shorts in one market, Lazy took 4.95 µs and Optimized Lazy took 5.07 µs.
That gap was smaller than the median absolute deviation of either timing
series. Counting wins gives that case the same weight as a hundredfold
difference. The count describes this grid of inputs only.

These early fresh-rank tests isolate the indexed lookup. The release
also spends visits on refresh and fetches the inputs for ordinary orders.
An earlier warm Wasm run on 512 healthy longs across 64 markets took
11.37 ms with refresh versus 10.95 ms for Batch. At small populations
and little work to skip, the extra index can cost more than it saves.

### When Does a Full Scan Win?

![Candidate density and cost](/publications/automatic-liquidations/density.svg)

1. Horizontal positions are eligible shares of 512, 5,000 or 50,000 longs. The vertical axis is median paired time saved relative to batch. Optimized Lazy wins above zero. Each point uses 30 native sweeps with mock storage and oracle calls, fresh ranks and no settlement.
2. Batch checked the full population. Optimized Lazy checked the eligible count. Percentages round to the nearest whole trade, with ties rounded up. The markers show observations. Lines connect neighboring samples without estimating an exact crossover.
3. At 512 and 5,000, the sign changed between 90% and 95% in both layouts. With 50,000 in one market it changed between 85% and 90%. Small differences near zero merit caution.
4. With 50,000 across 64 markets, the first 80% run took 34.8% longer with Optimized Lazy. At 85% the loss shrank to 4%. The nonmonotonic result prompted three additional runs in rotated order.

Across the three reruns, Optimized Lazy won 90 of 90 pairs at 75%, 86 of 90 at 80% and none at 85%.
Each repeat bracketed the reversal between 80% and 85%. The initial
80% result remains in the figure. Across all runs the broader interval
is 75% to 85%. The cause of the original slowdown remains unknown.

We have no reliable universal cutoff. Switching
strategies at runtime would also require knowing the eligible share
before doing the search. The contract keeps one predictable search policy.

## Why Did We Reject a Matrix Implementation?

Consider a row containing one position's entry price, leverage, direction,
collateral and fee snapshots. Rearranging all rows into columns can make
arithmetic easier to batch. It still costs time to collect those columns.

The column implementation
performs three passes. First it computes closing and trigger fees with
separate rounding. Then it adds each position's accrued borrowing
charge. Finally it converts the remaining margin into a liquidation
price. It preserves the two fixed-precision divisions and the zero
floor. The earlier straight-line approximation
changed a decision at equality. A single ordinary matrix multiplication
cannot represent the floors and clamps exactly.

This tests whether grouping operations pays for gathering the columns
on every sweep. It uses ordinary Rust vectors, with no assumption that
the CPU executes multiple lanes in one instruction. No extra columns
persist between blocks.

| Native search over 512 trades | Eligible | Found | Rows (µs) | Columns (µs) |
|---|---:|---:|---:|---:|
| Exhaustive Batch | 10 | 10 | 2,008 | 2,020 |
| Bounded Batch | 10 | 3 | 1,155 | 1,162 |
| Optimized Lazy | 10 | 10 | 904 | 899 |
| Exhaustive Batch | 128 | 128 | 2,010 | 2,024 |
| Bounded Batch | 128 | 44 | 1,158 | 1,165 |
| Optimized Lazy | 128 | 128 | 1,337 | 1,350 |

The column measurements used
100 timed sweeps per variant in each of three processes. Each cell shows
the median of the three medians. All 19,200 timed sweeps include gathering
inputs. The native checks compared candidate identities, exact prices,
and post-sweep storage. The two layouts agreed. Batch took 0.49% to 0.80%
longer with columns across the 16 combinations of count and inspection
budget. The change for Optimized Lazy ranged from 0.89% faster to 1.92% slower.
Switching the search method changed coverage much more than rearranging
the arithmetic changed time.

A second experiment isolated the numerical kernel. SIMD means a single
instruction operates on several values at once. Two native floating-point
lanes are a useful speed comparison, but they change the number system.

The Rust experiment
starts after loading all 512 trades across 64 markets. It compares four
ways to compute thresholds and eligibility with 64-bit floating point.
The loop works through one trade at a time. The array version uses
`ndarray` expressions. The matrix version uses the same expressions for
borrowing, rounding and price conversion. To compute remaining margin,
it assembles a 512 × 3 matrix and multiplies by a vector of weights.

```text
[ collateral₀   fee₀   borrowing₀ ]   [  0.9 ]     [ margin₀ ]
[ collateral₁   fee₁   borrowing₁ ] × [ -2.0 ]  =  [ margin₁ ]
[     ...        ...       ...     ]   [ -1.0 ]     [   ...   ]
```

Each fee is 5% of collateral rounded down to whole atoms. The weight
−2 accounts for two equal charges. The SIMD version uses Rust's
`wide::f64x2` to process two trades together. The ARM assembly confirms
two-lane multiply, divide and round-down instructions.

| Eligible | Rust loop (µs) | Array (µs) | Matrix (µs) | SIMD (µs) |
|---:|---:|---:|---:|---:|
| 0 | 1.837 | 1.830 | 2.774 | 1.138 |
| 10 | 1.844 | 1.912 | 2.902 | 1.170 |
| 128 | 1.842 | 1.868 | 2.800 | 1.139 |

Each time covers **all 512 trades**. The table takes the median of three
process medians
on the same host. With ten eligible trades, SIMD saved 0.674 µs. Matrix assembly
and multiplication together cost more than the direct expression.
These native times exclude contract storage, oracle queries and settlement.

**Precision changes the answer.** All four methods found every expected ID
at the fixture prices. In a separate check, each trade received its own
exact liquidation threshold as its hypothetical oracle price. All 512
should qualify at equality. In the fixture originally seeded with 128
eligible positions, every floating method missed 84 of those 512 boundary
cases. This measures sensitivity at equality. The frequency in live markets is unknown.

A one-atom error matters at the exact boundary. The contract uses checked
fixed-point arithmetic. The [fee derivation](/blog/00-01-01-automatic-liquidations/price-index) explains why
even a mathematically equivalent rearrangement can change a decision.

## What Changed Under Cranelift?

**The ordinary Rust loop took 69.50 ms to find and close 128 trades under
Cranelift, down from 163.22 ms under Singlepass.** Both compilers ran the
same Sai Wasm file through Nibiru's EndBlock on the validator host. Changing the
arithmetic had a much smaller effect.

We started with 512 entries in `live_trades()` across 64 markets. Every
method scanned all 512 positions with shared market inputs. The benchmark
raised the inspection allowance for this fixture and kept the 128-attempt
limit. No ordinary orders competed for attempts. The discovery build
counts candidates and removes them before settlement. The full build
executes the batch. Both clocks include the rest of EndBlock.

| EndBlock workload | Singlepass rows | Columns | Matrix | Cranelift rows | Columns | Matrix |
|---|---:|---:|---:|---:|---:|---:|
| Find 10 | 19.100 | 18.956 | 18.662 | 8.059 | 8.017 | 7.952 |
| Find 128 | 20.810 | 20.690 | 20.418 | 8.772 | 8.848 | 8.745 |
| Find and close 10 | 30.259 | 30.705 | 30.065 | 13.352 | 13.603 | 13.690 |
| Find and close 128 | 163.224 | 163.984 | 164.947 | 69.496 | 67.788 | 70.047 |

A separate replay used the original Optimized Lazy binary from the
settlement experiment. With 128
eligible positions it took **163.05 ms on Singlepass and 68.62 ms on
Cranelift**. The two compilers closed the same 128 IDs and produced the
same events and state for Optimized Lazy. Optimized Lazy maintains an additional index,
so compare state hashes within each selector. The 0.87 ms difference
between Optimized Lazy and exhaustive Batch on Cranelift is too small to choose
a selector from these separate runs.

All cells show median milliseconds over 20 warm replays. Read the first
three times in each row as Singlepass and the last three as Cranelift.
The 520 observations
exclude compilation, state commit and consensus. These small samples on
one host cannot establish tail latency or predict a deployed upgrade.

1. **Coverage.** Discovery reported 10 and 128 candidates respectively.
   Every full replay closed the intended IDs, leaving 502 and 384 trades.
   The event and state hashes
   matched across layouts and compilers within each workload. The harness
   checks events on every replay and snapshots state on the first warmup
   of each process.
2. **Precision.** All three layouts preserve the contract's fixed-point
   arithmetic. Rows process one trade at a time. Columns group operations
   into passes. The integer matrix
   combines collateral, the sum of separately rounded closing and trigger
   fees, and borrowing. The weights are 0.9, −1 and −1 scaled by 10¹⁸.
   For example, 10,000,000 collateral atoms, 1,000,000 in fees and 160
   in borrowing leave 7,999,840 atoms of margin. Bounds checks send
   out-of-range inputs back through the original checked calculation.
   Both price divisions and the zero floor still use Sai's helpers.
3. **Runtime.** In the tested CN08 VM, both compilers install the same
   default gatekeeper, which rejects explicit Wasm SIMD instructions.
   The integer matrix uses ordinary Wasm instructions. The native
   two-lane experiment above cannot be carried over directly.
4. **Decision.** Keep the exact row loop for the exhaustive reference.
   On Cranelift the matrix saved 0.107 ms finding ten candidates but
   took 0.338 ms longer when the block also closed them. The small
   differences do not justify adding a matrix dependency. At 512 positions only the
   128-close workload has a matched Optimized Lazy replay.

The timer stops before any close. Compare identical trade IDs and thresholds first, then compare elapsed time. These native tests use simulated storage and oracle calls.

## What Does One Millisecond Buy?

The native timer covers **discovery** within one sweep. Sai starts
with access to the indexed map `live_trades()` and the oracle. It must
find eligible positions and calculate their liquidation prices within
the inspection limit. The benchmark checks the returned IDs against an
exhaustive scan. All positions
are still open when this timer stops. **Settlement** checks each attempted
close against the state left by earlier actions, charges fees, updates open
interest, moves funds and emits outcomes.

For example, suppose the indexed map `live_trades()` contains 512 entries,
all open longs in one market. The selector can use each key to load
the corresponding record from the map `TRADES`. The oracle reads 100.
Every position has 100 USDC of collateral, 10× leverage and no borrowing
yet. A long entered at 100 has a liquidation price of 92. A long entered
at 110 has a liquidation price of 101.20. At an oracle price of 100 only
the second long qualifies, because a long qualifies at or below its own
threshold. A short qualifies at or above its threshold.

To create the one-match case, the runner gives the last position an entry
of 110 and the other 511 an entry of 100. It checks the intended identity
against an exhaustive scalar calculation before timing. Each selector
receives storage, oracle access, a height and an inspection limit. It gets
neither the expected count nor the winning identity. After timing, the
runner checks the result against the verified identities and thresholds.

Scalar evaluates each trade separately. Batch shares market inputs while
walking the same list. The **book** is a price index that lets the search
skip healthy trades. A fresh book has current liquidation prices for all
positions. Read the second row for the one-match example.

| Eligible out of 512 | Healthy | Scalar ms | Full batch ms | Fresh book ms |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 512 | 3.846 | 1.026 | 0.007 |
| 1 | 511 | 3.844 | 1.025 | 0.015 |
| 256 | 256 | 3.845 | 1.013 | 1.334 |
| 512 | 0 | 3.852 | 1.008 | 2.651 |

1. Each time is the **total milliseconds for one complete discovery sweep**
   over a market with 512 live longs. Read across a row to compare methods.
   Lower is faster. No position closes during the sweep.
2. The measurements are medians of 30 uncapped
   native Rust runs after two warm-ups. They include in-memory storage and
   simulated oracle queries. They exclude index construction, ongoing
   maintenance, settlement and chain execution.
3. In the one-match row, scalar and batch each checked 512 trades. Batch
   shared one market quote. The dedicated book used three range seeks,
   ten storage reads and one exact trade check. Its separate one-time
   build took 3.71 ms in this fixture.
4. Read down a column to see the cost of more matches at fixed population.
   Finding one match saved the book about 1.01 ms against batch. Finding
   all 512 cost it about 1.64 ms extra. The four rows do not identify
   the exact point where the faster method changes.


## Is Optimized Lazy Already Faster at 512 Positions?

| Live longs | Eligible | Scalar ms | Batch ms | Lazy ms | Optimized Lazy ms |
|---:|---:|---:|---:|---:|---:|
| 512 | 0 | 3.967 | 1.255 | 0.226 | **0.151** |
| 512 | 10 | 3.944 | 1.252 | 0.282 | **0.184** |
| 512 | 128 | 3.989 | 1.260 | 0.926 | **0.518** |
| 50,000 | 10 | 401.588 | 107.843 | 0.459 | **0.325** |
| 50,000 | 128 | 401.237 | 107.696 | 1.151 | **0.684** |

Each row gives the median time in milliseconds for 30 uncapped
native Rust sweeps per method, with 64 occupied markets. The timer
stops before settlement. Lower times mean faster discovery.

With ten eligible longs, Optimized Lazy was about 6.8 times as fast as
Batch at 512 positions and 332 times as fast at 50,000. The smallest
population in this comparison was 512. The primary dataset
has five populations × two market layouts × two sides × four eligible
counts (0, 1, 10 and 128).

All four methods found every expected trade in the 80 uncapped fixtures.
Optimized Lazy recorded the lowest median in 79. In the remaining fixture, 512
healthy shorts in one market, Lazy took 4.95 µs and Optimized Lazy took 5.07 µs.
That gap was smaller than the median absolute deviation of either timing
series. Counting wins gives that case the same weight as a hundredfold
difference. The count describes this grid of inputs only.

Three costs can change that ranking.

- **Many simultaneous crossings.** When almost everyone qualifies, the index skips little work. [Batch wins at high density](#where-did-the-two-algorithms-exchange-places).
- **Keeping the index current.** [Frequent changes](/blog/00-01-01-automatic-liquidations/price-index#what-does-the-index-cost-to-maintain) can cost more than the search saves. With round-robin refresh on 512 healthy longs across 64 markets, [Wasm EndBlock](/blog/00-01-01-automatic-liquidations/settlement#what-does-a-quiet-block-cost) took 11.37 ms for Optimized Lazy and 10.95 ms for Batch.
- **Stale liquidation prices.** Borrowing can move a position across the threshold without a new market price. [Measure missed windows](/blog/00-01-01-automatic-liquidations/coverage#which-price-crossings-did-round-robin-refresh-miss) alongside elapsed time. Sharing calculations only helps after the search reaches the trade.

## Do Shorts Cost More to Find?

The charts show longs to keep the lines readable. The primary native
experiment split evenly between 40 long-only and 40 short-only fixtures.
Matching by population, occupied markets and eligible count gave the
same reads, seeks, exact checks and candidate counts in all 160 uncapped
comparisons across the four methods.

For Optimized Lazy, the median absolute difference between the two sweep times
was 1.13% across 40 pairs. For each pair, divide the absolute difference
between the two median times by the long median. Individual differences
reached 12.52%. With 512 trades across 64 markets and ten eligible,
the medians were 183.63 µs for longs and 183.19 µs for shorts.

The [packed key](/blog/00-01-01-automatic-liquidations/price-index#which-bit-selects-the-side)
stores the side in the low bit of the market prefix. It also uses a
separate price rank. For liquidation price `L` and oracle price `P`,
both in integer atoms, the ascending search takes these ranges.

- **Longs** store `u128::MAX - L` and scan through `u128::MAX - P`.
  A higher liquidation price sorts earlier because subtracting a larger
  number gives a smaller rank.
- **Shorts** store `L` and scan through `P`. A lower liquidation price
  already sorts earlier.

At an oracle price of 100, a long with a threshold of 110 qualifies
and a short with that threshold does not. At a threshold of 100, both
qualify. See [the six-trade example](/blog/00-01-01-automatic-liquidations/price-index#which-trades-does-an-oracle-price-of-100-find)
for the stored keys and inclusive boundaries before drift padding.

A market with **both sides active** still has two ranges to search. Optimized Lazy shares the market
quote and computes both borrowing accumulators together, but checks
drift and searches the index separately for each side. These comparisons
do not measure the cost of a mixed book or short settlement.

## What Did the Native Benchmark Include?

At 50,000 healthy longs in one market, the full batch checked 50,000 trades
and took 107.9 ms. Optimized Lazy checked no trades and took 24.8 µs.
Spreading them over 64 markets raised the book's time to 273 µs. Both
book runs assumed current ranks. Neither paid for round-robin refresh.

These are Host A native Rust medians at Sai `01ee387e`. The
primary CSV covers long and
short trades. Each figure below shows longs. A timed sweep includes
mock storage and oracle access. It excludes fixture creation, initial
indexing, reference checks, settlement and commits. No trades closed.
[The chain controls](/blog/00-01-01-automatic-liquidations/settlement#what-does-each-control-measure) measure a different workload.

After fixing two recovery cases, we repeated all 19,200 samples. The two runs agreed on reads,
writes, exact checks, candidates and deferrals for all 640 series. The
figures use the rerun alone.

## How Much Work Remains When Nobody Qualifies?

Set the eligible count to zero. No selector returns a candidate. The
question is how much work each performs to establish that result. The
two layouts let us distinguish the cost of another trade from the cost
of another market.

![Native quiet discovery](/publications/automatic-liquidations/median_us-0-all.svg)

1. Each point shows the median of 30 uncapped native sweeps after two warm-ups. Both axes use logarithmic spacing. Equal distances represent equal ratios. Lower means less time per sweep.
2. Each panel ranges from 512 to 50,000 healthy longs. Scalar and batch examined the entire population. Neither book performed an exact trade check. All four returned zero candidates.
3. The Scalar and Batch lines grow with population. Optimized Lazy discovery read three storage records in one market and 129 in 64 markets, independent of population. Reads alone do not predict time.
4. The two books overlap in several cases. With one market and 512 healthy longs, sharing saved just 0.07 µs per paired sweep. Avoid extrapolating a uniform speedup from the larger fixtures.

## Where Does Sharing Help Most?

Hold the number of eligible trades at 128 and increase the number of
healthy positions around them. Lazy and Optimized Lazy inspect the same 128.
Comparing those two curves isolates the effect of sharing inputs within
the book search. Comparing either one to Batch also changes which
positions get inspected.

![Native discovery with 128 matches](/publications/automatic-liquidations/median_us-128-all.svg)

1. The horizontal axis counts live longs. The vertical axis gives median microseconds per uncapped native sweep over 30 runs. Both axes use logarithmic scales. Lower is faster.
2. All selectors returned 128 candidates from each population. The books checked exactly 128 trades. Both scans checked every trade. None entered settlement.
3. At 50,000 positions in one market Optimized Lazy cut storage reads from 899 to 390 versus Lazy. Median paired time saved was 56%. A single pair calculation sufficed for all 128 checks.
4. These fixtures place matches last in identity order and use zero rank tolerance. A drift allowance can bring healthy trades into the search.

A single match gives the book little arithmetic to share. It still
needs to find the occupied markets. Counting storage reads separately
shows which costs remain even when one trade reaches the exact check.

![Storage reads for one match](/publications/automatic-liquidations/reads-1-all.svg)

1. The panels split one and 64 occupied markets. Both axes use logarithmic spacing. Each point counts reads in a single instrumented uncapped sweep, separate from the 30 timings.
2. Each book checked one eligible position. Both scans checked all 512 to 50,000. One returned iterator row counts as one read. Opening a range counts as a separate seek.
3. Lower counts reduce storage work. At 50,000 positions across 64 markets Optimized Lazy recorded 135 reads versus 199 for Lazy. These counts exclude index maintenance and gas.

## Does a Fast Bounded Pass Find the Trade?

Place the only eligible trade last in identity order. Give each selector
256 inspections. In a population of 512, a scan starting at the beginning
can visit at most half the positions. In this fixture the ranked search
can go straight to the match. Which result did the timer measure?

![First bounded sweep](/publications/automatic-liquidations/median_us-1-256.svg)

1. Both axes are logarithmic. Each point gives median microseconds across 30 native first sweeps for one eligible long at the last identity. Lower means a faster first pass.
2. The scans checked 256 positions and returned none. Both books checked one and returned it. Resetting the cursor between samples prevents these trials from measuring delay.
3. Even 256 distinct checks per block require at least 196 blocks to visit 50,000 trades. That assumes stable membership and no competing traffic. [Brief windows](/blog/00-01-01-automatic-liquidations/coverage#which-price-crossings-did-round-robin-refresh-miss) can expire sooner.

## Where Does the Advantage Disappear?

Two independent changes can erase the saving. More edits increase
the cost of maintaining ranks between sweeps. More eligible positions
increase the cost of searching and validating ranked trades during a
sweep. Both panels compare Optimized Lazy with Batch on the same machine.

![Maintenance and candidate density](/publications/automatic-liquidations/tradeoffs.svg)

1. Both panels show 512 longs on the laptop at `eada5474`. Each point summarizes 30 paired native samples. Positive means less time for the indexed path. No settlement occurs.
2. Left, 512 initial healthy longs occupy one market. Each block includes administrative repairs and a bounded sweep. Bars give one median absolute deviation of the paired saving. The [maintenance trace](/blog/00-01-01-automatic-liquidations/price-index#what-does-the-index-cost-to-maintain) includes refresh.
3. Right, the denominator is 512 positions. Each point uses fresh ranks, no edits and no cap. Batch checks all trades. Optimized Lazy checks the eligible fraction. The vertical measure is the median percentage saved relative to batch.
4. At 75% eligible, indexing still saved time in both layouts. At 100%, batch won. The two panels vary different inputs. A repair count cannot be translated into an eligible fraction.

## Where Did the Two Algorithms Exchange Places?

![Candidate density and cost](/publications/automatic-liquidations/density.svg)

1. Horizontal positions are eligible shares of 512, 5,000 or 50,000 longs. The vertical axis is median paired time saved relative to batch. Optimized Lazy wins above zero. Each point uses 30 native the laptop sweeps with mock storage and oracle calls, fresh ranks and no settlement.
2. Batch checked the full population. Optimized Lazy checked the eligible count. Percentages round to the nearest whole trade, with ties rounded up. The markers show observations. Lines connect neighboring samples without estimating an exact crossover.
3. At 512 and 5,000, the sign changed between 90% and 95% in both layouts. With 50,000 in one market it changed between 85% and 90%. Small differences near zero merit caution.
4. With 50,000 across 64 markets, the first 80% run took 34.8% longer with Optimized Lazy. At 85% the loss shrank to 4%. The nonmonotonic result prompted three additional runs in rotated order.

In the first,
second and
third reruns, Optimized Lazy won 90 of 90 pairs at 75%, 86 of 90 at 80% and none at 85%.
Each repeat bracketed the reversal between 80% and 85%. The initial
80% result remains in the figure. Across all runs the broader interval
is 75% to 85%. The cause of the original slowdown remains unknown.

### How Much Does Another Occupied Market Cost?

The density experiment kept each market layout fixed and changed the
eligible share. Reverse those choices here. For each line the number of
eligible trades stays constant while the trades spread across markets.

![Market count and native cost](/publications/automatic-liquidations/markets.svg)

1. Each horizontal step doubles occupied markets while 64 stay configured. The vertical axis gives median native microseconds per uncapped Optimized Lazy sweep over 30 trials. Lower costs leave more time for settlement.
2. Each series has 0, 1 or 128 eligible longs. With fresh ranks the book performs that many exact checks. The timer includes mock storage and price lookups. No trades settled.
3. A quiet block still needs a quote and a range check for each occupied market. The one-match line follows the quiet line closely. Both panels use the laptop and therefore cannot be combined with Host A latencies.

The GMX comparison motivates a population size. The replay uses synthetic positions. The columns and SIMD experiments test a different question about arithmetic cost.

## Does Column Arithmetic Save Time?

There are two ways to arrange the same trade data. In a row, a trade's
entry price sits alongside its collateral, leverage, direction, current
borrowing rate accumulator, and opening snapshot. In a column, all entry
prices sit together, all collateral amounts sit together, and so on.
Element *i* in each of the six columns still describes trade *i*.

The column implementation
performs three passes. First it computes closing and trigger fees with
separate rounding. Then it adds each position's accrued borrowing
charge. Finally it converts the remaining margin into a liquidation
price. It preserves the two fixed-precision divisions and the zero
floor. The [earlier straight-line approximation](/blog/00-01-01-automatic-liquidations/price-index#what-we-can-precompute)
changed a decision at equality. A single ordinary matrix multiplication
cannot represent the floors and clamps exactly.

This tests whether grouping operations pays for gathering the columns
on every sweep. It uses ordinary Rust vectors, with no assumption that
the CPU executes multiple lanes in one instruction. No extra columns
persist between blocks.

| Native search over 512 trades | Eligible | Found | Rows (µs) | Columns (µs) |
|---|---:|---:|---:|---:|
| Exhaustive Batch | 10 | 10 | 2,008 | 2,020 |
| Bounded Batch | 10 | 3 | 1,155 | 1,162 |
| Optimized Lazy | 10 | 10 | 904 | 899 |
| Exhaustive Batch | 128 | 128 | 2,010 | 2,024 |
| Bounded Batch | 128 | 44 | 1,158 | 1,165 |
| Optimized Lazy | 128 | 128 | 1,337 | 1,350 |

The the laptop runs used
100 timed sweeps per variant in each of three processes. Each cell shows
the median of the three medians. All 19,200 timed sweeps include gathering
inputs. The native checks compared candidate identities, exact prices,
and post-sweep storage. The two layouts agreed. Batch took 0.49% to 0.80%
longer with columns across the 16 combinations of count and inspection
budget. The change for Optimized Lazy ranged from 0.89% faster to 1.92% slower.
Switching the search method changed coverage much more than rearranging
the arithmetic changed time.

### Which Method Wins in Wasm at Equal Coverage?

The closest comparison to the cost of running the search inside a
validator is a discovery-only EndBlock. Oracle queries, contract storage,
and any cursor or rank changes run normally. The harness removes the
automatic candidates before settlement. The clock includes the ordinary
EndBlock baseline, so these times differ from the incremental discovery
estimates below.

| Eligible | Method | Found | Host A rows / columns (ms) | Host B rows / columns (ms) |
|---:|---|---:|---:|---:|
| 0 | Bounded Batch | 0 | 11.29 / 11.17 | 20.80 / 20.49 |
| 0 | Exhaustive Batch | 0 | 18.62 / 18.76 | 34.14 / 33.72 |
| 0 | Optimized Lazy | 0 | 13.17 / 12.97 | 35.68 / 31.53 |
| 10 | Bounded Batch | 3 | 11.32 / 11.37 | 20.81 / 20.65 |
| 10 | Exhaustive Batch | 10 | 18.72 / 18.85 | 34.79 / 34.52 |
| 10 | Optimized Lazy | 10 | 12.70 / 13.42 | 33.55 / 35.82 |
| 128 | Bounded Batch | 44 | 12.04 / 11.91 | 22.32 / 23.09 |
| 128 | Exhaustive Batch | 128 | 20.26 / 20.45 | 37.64 / 37.77 |
| 128 | Optimized Lazy | 128 | 18.33 / 18.19 | 43.82 / 43.23 |

1. **Read down one machine at a time.** Each entry gives median milliseconds for the original rows followed by the exact columns. Both layouts found the same count. Host A and Host B used the same six Wasm binaries. Each cell uses two passes of ten timed calls with reversed build order in the second pass. These are warm replay medians, insufficient for p99 estimates.
2. **Compare the methods that found all ten.** With rows, Optimized Lazy saved 6.01 ms on Host A and 1.24 ms on Host B against exhaustive Batch. Bounded Batch saved more time by inspecting only half the population. It missed seven. The three-trade count depends on this placement.
3. **Check the exceptions.** At 128 eligible positions Optimized Lazy still led on Host A, while exhaustive Batch led by 6.18 ms on Host B. The quiet Optimized Lazy result on Host B fell by 4.14 ms with columns, but the ten-match case rose by 2.27 ms. Columns gave no consistent advantage across machines and workloads. Keep the row implementation unless a more specific optimization demonstrates a repeatable gain.

The 11 ms long-only result does not tell us whether an exhaustive search
fits a particular validator. Even a quiet exhaustive scan pays to read all
512 positions. A quiet Optimized Lazy sweep pays for the occupied market sides
and round-robin refresh. If complete scans comfortably fit at the agreed
maximum population, Batch avoids index maintenance and stale ranks.
Otherwise, Optimized Lazy offers the more promising path as the population grows.


## Can Matrix Multiplication or SIMD Speed Up the Arithmetic?

A NumPy expression like `collateral * leverage` multiplies corresponding
elements of two arrays. It gives one notional per trade. A matrix product
can combine several columns into one. SIMD (single instruction, multiple
data) describes how a CPU can perform several multiplications at once.
A compiler or library can use SIMD inside either operation.

The Rust experiment
starts after loading all 512 trades across 64 markets. It compares four
ways to compute thresholds and eligibility with 64-bit floating point.
The loop works through one trade at a time. The array version uses
`ndarray` expressions. The matrix version uses the same expressions for
borrowing, rounding and price conversion. To compute remaining margin,
it assembles a 512 × 3 matrix and multiplies by a vector of weights.

```text
[ collateral₀   fee₀   borrowing₀ ]   [  0.9 ]     [ margin₀ ]
[ collateral₁   fee₁   borrowing₁ ] × [ -2.0 ]  =  [ margin₁ ]
[     ...        ...       ...     ]   [ -1.0 ]     [   ...   ]
```

Each fee is 5% of collateral rounded down to whole atoms. The weight
−2 accounts for two equal charges. The SIMD version uses Rust's
`wide::f64x2` to process two trades together. The ARM assembly confirms
two-lane multiply, divide and round-down instructions.

| Eligible | Rust loop (µs) | Array (µs) | Matrix (µs) | SIMD (µs) |
|---:|---:|---:|---:|---:|
| 0 | 1.837 | 1.830 | 2.774 | 1.138 |
| 10 | 1.844 | 1.912 | 2.902 | 1.170 |
| 128 | 1.842 | 1.868 | 2.800 | 1.139 |

Each time covers **all 512 trades**. The table takes the median of three
process medians
on the laptop. With ten eligible trades, SIMD saved 0.674 µs. Matrix assembly
and multiplication together cost more than the direct expression.
These native times exclude contract storage, oracle queries and settlement.

**Precision changes the answer.** All four methods found every expected ID
at the fixture prices. In a separate check, each trade received its own
exact liquidation threshold as its hypothetical oracle price. All 512
should qualify at equality. In the fixture originally seeded with 128
eligible positions, every floating method missed 84 of those 512 boundary
cases. This measures sensitivity at equality, not the frequency of misses
in live markets.

Sai's checked fixed-point calculation took about 180 µs for the ten-match
fixture with inputs already loaded. That comparison changes precision,
layout and allocation. Only the comparison with the floating loop isolates
the benefit of two-lane arithmetic. Keep exact checks for liquidation
decisions. Any approximate search would first need to prove that it
always includes every eligible trade for rechecking.
