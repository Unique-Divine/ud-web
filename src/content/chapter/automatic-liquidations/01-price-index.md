# Search by Price, Refresh by Position

Follow six positions through the same price change. The encoded key determines which rows Sai can skip.

A trader can open a position without setting a stop. The ordinary order
index then has no reason to visit it. Sai needs a way to find it when
its collateral can no longer absorb the loss.

## Where Are the 512 Live Positions Stored?

The function `live_trades()`
returns the indexed map stored under the prefix `live_trades`. In the
512-position benchmark, that map contains **512 distinct keys** of the
form `(trader_address, trade_index)`. For example, four traders with
128 open positions each contribute 512 keys. The same trade index can
appear under different trader addresses.

The benchmark sets up the positions before starting the clock. The search
itself has to read storage, obtain current prices, and determine which
trades qualify. It receives no list of underwater trades.

Suppose a trader places a limit order. The order can have a record in
the map `TRADES` while it waits for a fill. Once it fills, the open
position also appears in the live map. Closing it removes the live
entry. The membership rule
requires both an open record and a filled position. Pending limit and
stop orders do not count toward the 512.

| What does the search need? | Where does it look? | What can it learn? |
|---|---|---|
| Which positions are open? | The `live_trades()` index, keyed by trader address and trade index | Each position's identity, market, and side |
| Which trades might have crossed the oracle price? | The liquidation price index (map `LIQ_TRADES_BY_PRICE`), ordered by market, side, saved price rank, and trade key | The trade identities whose saved prices fall in range |
| Does a particular trade qualify now? | The full trade in `TRADES`, its borrowing snapshot, and current market inputs | The exact threshold to compare with the oracle |

These are different views of the same positions. A trade that also
appears in the price index still counts once. The position count tells
us neither the number of storage reads nor the number of liquidations.

### How Can Optimized Lazy Skip Healthy Positions?

Consider six longs in one market. The oracle price is 100. A long
qualifies when the oracle price is at or below its liquidation price.
For this example, all saved thresholds are current and the search
needs no allowance for borrowing drift.

![At an oracle price of 100, the price index groups the three eligible longs with thresholds 112, 105, and 101.](/publications/automatic-liquidations/index.svg)

1. **Read the top row in trade-key order.** The letters stand for distinct trader and trade-index pairs. The prices are annotations so we can follow the same positions through both rows. The ordinary live map stores market and side. To calculate all six thresholds, exhaustive Batch loads the six trades and shares the market inputs.
2. **Read the bottom row in price order.** The index already exists when the sweep starts. The search asks for the range through the encoded price of 100. It returns B, D, and F together. A, C, and E fall outside the range. The rank encoding explains how an ascending storage scan visits the highest long thresholds first.
3. **Check the price matches.** Optimized Lazy loads B, D, and F, shares the current market inputs, and calculates each exact threshold. If the oracle falls to 95 with everything else unchanged, A joins the group at equality. Discovery returns four candidates. Settlement still has to validate and close them.

### Why Did Optimized Lazy Check 74 Trades to Find Ten?

The picture isolates the price search. Borrowing can change a trade's
threshold after its rank was written. Optimized Lazy also refreshes live trades in key order
to update saved ranks. That pass can pick healthy trades or overlap
with the price search. Optimized Lazy checks a shared identity only once.

In the mixed-market native run,
512 trades were live across 64 markets. Of 256 available inspections,
Optimized Lazy reserved 64 for refresh. Those 64 trades and the ten price matches
were distinct in this placement. It checked 74 exact thresholds, found
all ten eligible trades, and left 438 positions without an exact check
in that sweep. Bounded Batch checked 256 and found three. Exhaustive
Batch checked all 512 and found ten. The timing comparison
shows why both elapsed time and coverage matter.

## Why Three Components in This Order?

The storage engine orders keys lexicographically. Consider putting the
trader first. A lookup for Alice becomes cheap, but the positions at risk
at a given BTC price are scattered through every trader's range. Putting
price first would mix assets quoted on entirely different scales. Sai
first fixes the market and side, then selects a continuous interval of
ranks, then uses the trade identity to keep ties distinct.

A long qualifies when the oracle price falls **to or below** its
liquidation price. A short qualifies when the oracle price rises **to or
above** its liquidation price. At an oracle price of 100, the search
therefore needs long thresholds **at least 100** and short thresholds
**at most 100**. How can one ascending scan routine handle both?

### Which Bit Selects the Side?

Lazy and Optimized Lazy store each position under a key with three parts,
`(market_side, rank, trade_key)`. The writer
uses the first part to select the market and side, the second to sort by
liquidation price and the third to distinguish trades at the same price.

```rust
let market_side = (u32::from(market_id) << 1) | u32::from(!long);
```

Shifting the market ID
left by one frees the lowest bit. For market 7, binary `111` becomes
`1110` (14) for longs and `1111` (15) for shorts. Shifting either prefix
right by one recovers 7. Testing `market_side & 1` gives 0 for longs
and 1 for shorts. The cast to 32 bits leaves room for the extra bit
even when the original 16-bit market ID is at its maximum.

### Why Subtract the Liquidation Price from U128::MAX?

The first bit operation separates the two ranges. The rank function
determines which end of each range the search visits first. It converts
prices to integer atoms using `price.atomics().u128()`. One whole price
unit equals 10¹⁸ atoms. Let `L` be the liquidation price in atoms, `P`
the oracle price in atoms and `M = u128::MAX = 2^128 - 1`.

| Side | Eligibility | Stored rank | Inclusive search limit |
|---|---|---|---|
| Long | `L >= P` | `u128::MAX - L` | `u128::MAX - P` |
| Short | `L <= P` | `L` | `P` |

Subtracting **both** prices from the same maximum reverses the long
inequality. Whenever `L >= P`, we have `M - L <= M - P`, and vice versa.
So both sides use **stored rank ≤ search limit**. For an unsigned
128-bit integer, `M - L` also equals the bitwise complement `!L`.
No price precision is lost. The contract still uses the original prices
for the final eligibility check.

### Which Trades Does an Oracle Price of 100 Find?

For readable numbers, use an eight-bit maximum of 255 and whole prices
in this example. Assume current ranks, zero padding and enough inspection
slots. Each side below is already in ascending storage order.

| Market 7 range | Liquidation price | Stored rank | Search limit | In range? |
|---|---:|---:|---:|---|
| Long (14) | 110 | 255 − 110 = 145 | 155 | Yes |
| Long (14) | 100 | 255 − 100 = 155 | 155 | Yes |
| Long (14) | 90 | 255 − 90 = 165 | 155 | No |
| Short (15) | 90 | 90 | 100 | Yes |
| Short (15) | 100 | 100 | 100 | Yes |
| Short (15) | 110 | 110 | 100 | No |

The long search reads ranks 145 and 155. The short search reads 90
and 100. Both include equality. If three longs share rank 155, their
distinct trade keys keep all three in range. The search
uses an exclusive bound at the next rank, 156 here. When the inclusive
limit is already `u128::MAX`, it omits the upper bound and stops at the
end of that market-side prefix.

The example assumes no borrowing drift. In a live book the search adds
padding to the encoded limit,
saturating at `u128::MAX`. It then rechecks the current liquidation
price of each match. The timing comparison
explains why searching a mixed market still takes two range searches.

### How Does an Inclusive Scan Handle Ties?

Suppose the final allowed rank is 155 and the keys end in A, B and C.
A bound ending in B would drop C. Instead Sai stops strictly before
`(156, empty_bytes)`. Every suffix at 155 qualifies for inspection. If
the padded rank reaches `u128::MAX`, there is no successor and Sai
scans to the end of that prefix. The inspection cap still applies.
A limit of two can return A and B and leave C waiting.

## Does the Side Bit Make Shorts Free?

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

A market with both sides open has two occupied ranges. It can share a
quote and a pair projection, but each side needs its own seek and its own
borrowing bound. The bit makes the range code uniform. It cannot erase
the second seek.

## Why Pay for a Reverse Map?

| Rust constant | Storage namespace | Key and value |
|---|---|---|
| `LIQ_TRADES_BY_PRICE` | `liq/trades_by_price` | (market and side, price rank, encoded trade key) → empty value. The key alone orders the search. |
| `LIQ_RANK_BY_TRADE` | `liq/rank_by_trade` | Trade key → (market and side, price rank). Sai can reconstruct and remove the old index key after an edit. |
| `LIQ_BORROWING_BOUNDS` | `liq/borrowing_bounds` | Market and side → lowest recorded borrowing accumulator, highest entry price and largest price change per collateral atom. These inputs widen the search as fees accrue. |

Market 7 has prefix
14 for longs and 15 for shorts. For a long, the rank is `u128::MAX`
minus the price in atomic units. For a short it is the price in atomic
units. The encoded trade key breaks ties at the same rank.

```rust
const LIQ_TRADES_BY_PRICE: Map<(u32, u128, Vec<u8>), ()> =
    Map::new("liq/trades_by_price");
const LIQ_RANK_BY_TRADE: Map<TradeKey, (u32, Uint128)> =
    Map::new("liq/rank_by_trade");
const LIQ_BORROWING_BOUNDS: Map<u32, BorrowingBounds> =
    Map::new("liq/borrowing_bounds");
```

Suppose long B has a saved liquidation price of 112. After a resize the
new price is 96. The reverse lookup tells Sai where to delete B's old
key. Sai inserts the key for 96 and replaces B's reverse lookup. The
price rank encodes
those prices so the highest long thresholds sort first. A close removes
both entries. The market's historical bounds can stay wide after B
closes, which can increase the number of healthy positions inspected.

Recomputing B's old key from its current fee snapshot could point to
a price where B was never stored. A stale secondary key can then absorb
visits indefinitely. The reverse lookup records what Sai actually wrote.
Keeping it separate also leaves the existing live-trade value and its
secondary indexes alone during a price-only refresh.

### Follow B from a Limit Order to a Close

| Event | Canonical trade and live key | LIQ work |
|---|---|---|
| Place limit | Pending entry in `TRADES`, absent from `live_trades` | No rank |
| Fill | Record the position and the initial borrowing snapshot | Insert the forward key and the reverse lookup |
| Refresh | Leave collateral, leverage and the fee snapshot alone | Recompute the threshold. Keep identical ranks, replace changed ones |
| Resize | Charge the old position and update exposure and the fee snapshot | Remove the previous key, then rank the new position |
| Close | Retain the historical trade and remove its live key | Remove both LIQ entries, retain conservative side bounds |

The resize ordering matters. TradeMutCtx
can persist the resized trade before the borrowing reset. The caller
uses `commit_before_borrowing_reset` to defer the new rank. Otherwise
the computation would combine the resized notional with the previous
position's fee snapshot. The resize handlers
finish index maintenance once both describe the same position.

## Where Does the Search Resume?

A raw read of `liq/auto_status` returns the two cursors. A successful
discovery pass saves them together. The ordinary index has its own
historical backfill cursor, independent of these recurring searches.

```rust
const LIQ_AUTO_STATUS: Item<LiqAutoStatus> = Item::new("liq/auto_status");

#[cw_serde]
#[derive(Default)]
pub struct LiqAutoStatus {
    pub live_trade_refresh_cursor: Option<TradeKey>,
    pub next_market_side_prefix: u32,
}
```

| Field | What it records | Where the next scan starts |
|---|---|---|
| `live_trade_refresh_cursor` | Last trade selected for refresh, even when its quote was unavailable. | After that identity, wrapping once at the end of the live map. |
| `next_market_side_prefix` | Lower bound for the next price search. Zero starts at the beginning. | At or above that prefix, skipping empty market and side ranges. |

Suppose Alice has five open positions in the existing map
`live_trades()`.
Set the LIQ inspection limit to eight and the refresh target to two.
The table abbreviates each key to Alice's trade index.

| Sweep | Live indices in storage order | Indices selected for refresh | Cursor saved |
|---|---|---|---|
| 1 | 0, 1, 2, 3, 4 | 0, 1 | (Alice, 1) |
| 2, after trade 1 closes | 0, 2, 3, 4 | 2, 3 | (Alice, 3) |
| 3 | 0, 2, 3, 4 | 4, 0 | (Alice, 0) |

For example, after sweep 2 the field `live_trade_refresh_cursor` in
`liq/auto_status` holds the following JSON value. Here `alice` stands in for
the address.
The index type
serializes as a string in JSON and as eight big-endian bytes in map keys.

```json
["alice","UserTradeIndex(3)"]
```

The range scan
starts strictly after the saved key. That key can disappear between
sweeps. At the end of the map the scan wraps once. With multiple traders,
the ordering follows their encoded keys, including the address length.
The refresh step
records the last selected key before fetching quotes and saves status
when discovery succeeds. The cursor therefore
records progress through the map. A successful price check or settlement
requires separate evidence.

The status code
and index code
own this persistent state. The shared calculation
keeps market quotes and borrowing accumulators in memory for one sweep.

Price search has a different unit of progress. Suppose the first
occupied prefixes are 14, 15 and 22. If 14 returns enough rows to
exhaust this sweep, the next search starts at 15. If 14 is empty at
this price and 15 returns a match, the next search starts at 16 and
seeks to 22. With no matches it advances past the last visited prefix.
Each occupied side gets a chance to go first. A long queue of ties inside one side
still needs the independent live-key walk.

## What Does the Index Cost to Maintain?

At 10 administrative mutations per block Optimized Lazy saved a
median 350 µs. At 100 it cost 402 µs more than batch. These are native
benchmark measurements for one quiet market with 512 starting positions.
Both selectors found zero candidates. The times cover trade repairs and
one bounded sweep, including refresh. They exclude settlement.

### How Much Time Does the Index Save After Paying for Writes?

Each paired block starts from equivalent trade state in two runs. One
uses Batch. The other maintains a book and runs Optimized Lazy. The workload
cycles through closing one trade, adding a new trade, adjusting leverage,
adding collateral and
removing collateral. With one mutation per block the population alternates
between 511 and 512. All larger mixes finish each block with 512 trades.

| Mutations per block | Batch total (µs) | Indexed total (µs) | Paired saving (µs) | Saving MAD (µs) |
|---:|---:|---:|---:|---:|
| 0 | 858 | 414 | 444 | 25 |
| 1 | 866 | 458 | 411 | 7 |
| 10 | 1,206 | 838 | 350 | 43 |
| 50 | 2,527 | 2,506 | 26 | 27 |
| 100 | 4,209 | 4,597 | −402 | 50 |

1. Each row summarizes 30 paired native blocks starting from 512 healthy longs. Times include mock storage and oracle queries. Batch checks 256 positions. Optimized Lazy refreshes 64. Neither selector attempts a liquidation.
2. Lower totals and larger savings favor indexing when its total falls below batch. Paired saving takes the median of each block's batch total minus its indexed total. Subtracting the displayed medians can give a different answer.
3. MAD measures the median absolute distance from the median saving. At 50 mutations, variation was as large as the saving. The sign of the median changed between 50 and 100. Administrative edits exclude user transaction and payout costs.

At 50 mutations the median discovery saving was 439 µs and the additional
mutation cost was 8.37 µs per repair. Dividing those values gives about
52 repairs per block if both costs stay constant. Treat this as a
workload estimate. It gives no SDK gas threshold. The indexed selector
refreshed 64 rows per sweep while batch inspected 256, so they also
provide different coverage.

### Which Operations Account for the Difference?

The repair benchmark estimates native time.
This experiment counts storage operations while existing app tests
execute contract messages. It covers 12 tests and 41 successful Sai
entry calls that touched the book. These are small fixtures with at
most two live trades.

The counts below cover only the index hooks. Each row reports calls to
the contract storage interface per observed entry. A range indicates
that the number of sets depended on whether the market and side needed
new drift bounds. The last two columns count writes and deletions
separately.

| Action | Entries | Reads | Sets | Removals |
|---|---:|---:|---:|---:|
| Market fill | 14 | 12 | 2–3 | 0 |
| Place pending limit or stop | 2 | 2 | 0 | 0 |
| Fill limit or stop | 2 | 14 | 3 | 0 |
| Increase position | 2 | 12 | 3 | 2 |
| Decrease position | 2 | 12 | 2–3 | 2 |
| Change leverage and margin | 10 | 12 | 2–3 | 2 |
| Change a stop via UpdateTp | 1 | 12 | 2 | 2 |
| User close | 2 | 2 | 0 | 2 |
| Trigger take-profit, stop-loss or liquidation | 3 | 2 | 0 | 2 |
| Sweep and liquidate one trade | 1 | 6 | 2 | 4 |
| Sweep and liquidate two trades | 1 | 12 | 4 | 8 |
| Prune one obsolete rank | 1 | 2 | 0 | 1 |

1. Entries count successful Sai calls in 12 native app tests. The other columns count storage calls inside the index hooks per entry. Lower counts mean less index work. They exclude other contract reads, oracle calls outside the hooks and settlement messages.
2. An insertion writes the rank and its reverse lookup. The first trade in a prefix also establishes drift bounds. A resize deletes both previous keys before writing the replacement.
3. Filling a pending order makes two removal checks before inserting the rank. Neither finds a live rank. The tiny fixtures cannot establish SDK gas per operation.

These hook counts describe the research build, before the combined
transaction and unchanged-rank optimization. A logical delete followed
by a set need not produce two host writes today. The [execution note](/blog/00-01-01-automatic-liquidations/settlement)
follows those writes through settlement and commit.

A saved rank can become stale even at a constant oracle price. Follow the arithmetic that bounds the search.

Sai saves a threshold when a trade changes. Borrowing keeps accruing
between edits. Rewriting every threshold on every block would take a
full pass through the population we wanted to skip. The alternative is
to ask two questions in order. How far *could* a saved threshold have
moved? For each trade in that wider interval, how far *did* it move?

## Why Keep Three Borrowing Bounds Per Market and Side?

Suppose the oracle price stays at 85. A long has a saved LIQ price of 84, but
borrowing fees have pushed its current threshold to 86. A search for
saved long thresholds of at least 85 would skip it. Widening the search
by 2 admits every saved threshold down to 83. Sai then checks the
trade at the original 85. A second long whose current threshold is
84.50 stays open.

How can Sai choose that allowance without first reading every long?
Each time `write_rank`
saves a rank, it updates one `BorrowingBounds` record for that market and
side. Shorts in the same market have their own record because fees accrue by side.

| Field on `BorrowingBounds` | How it contributes to the search |
|---|---|
| `min_acc_borrowing_fee` | Subtract the lowest accumulator recorded at a rank write from the current accumulator. The difference bounds the fee growth since any of those writes. |
| `max_open_price` | Multiply that fractional growth by the highest entry price to express the change in price units. |
| `max_price_per_collateral_atom` | Allow for one extra unit of collateral when integer fees cross a rounding boundary. The same atom has a larger effect on a smaller position. |

The three values can come from three different trades.
`liq_price_search_padding`
combines them into one allowance. It returns zero when the accumulator
has not advanced from the stored minimum. A wide range can consume the
inspection budget. The [crowded market example](/blog/00-01-01-automatic-liquidations/coverage) shows the consequence.

## How Borrowing Moves the Liquidation Price

A long entered at 100,000 loses roughly 10 price units of breathing room
for every basis point of borrowing it accrues. The oracle can stay still
the entire time. Conversely, if the oracle falls by 10 while borrowing
stands still, the long loses the same amount of room through a different
mechanism. One moves the threshold. The other moves the market toward it.

Here $q$ is the liquidation threshold and $p_0$ is the entry price in quote
units per base unit. $C$ counts collateral atoms, $L$ is leverage and $b$
is borrowing accrued as a fraction of notional since the last fee snapshot.

### What the Accumulator Measures

Write $A$ for the market accumulator and $A_0$ for the value
saved when this position opened or last reset its fees. Both refer to the
same market, collateral and side. $A$ is a running total of rates. Over a
period with constant inputs, its update is

$$
A(H) = A(H_{\mathrm{last}}) + r (H-H_{\mathrm{last}}).
$$

Here $H_{\mathrm{last}}$ is the last checkpoint height, $H$ is the current block
height and $r$ is the effective rate per
block for this side. It is zero when the side pays no borrowing. Otherwise,
the market uses the configured fee per block $f$, open interest on each
side, the configured maximum open interest and exponent $\alpha$.

$$
r = f \left(\frac{\lvert OI_L-OI_S\rvert}{OI_{\max}}\right)^\alpha
$$

The symbols $OI_L$, $OI_S$ and $OI_{\max}$ denote long, short and maximum open
interest in the same units. The exponent $\alpha$ controls how the imbalance
changes the rate.

The accumulator preserves earlier increments when the rate changes. Under
the market-only rule, as long as the accumulator is nondecreasing
and the snapshot belongs to the same series, the position's accrued rate is

$$
b = A-A_0.
$$

For example, if the stored reading was 12% and today's is 12.01%, the
trade has accrued 0.01 percentage points, or one basis point. In the
equations that increase is $0.0001$. The trader owes fees only on the increase since entry.

### Why Market-only Borrowing Matters

Market-only borrowing
makes the market accumulator sufficient for this calculation. Under a
rule that charges the larger of a group and a market increment, a group
can accrue while the market reading stays flat. An allowance derived
only from that flat reading would be zero. That change in fee policy
therefore has to precede this index. Supporting a second independent
source of accrual would require revisiting both the allowance and the
exact calculation.

### Where the 0.80 Comes from

Use $q$ for the liquidation price, $p_0$ for entry price and $P$ for
the current oracle price. Let $C$ be collateral, $L$ leverage and $CL$
the position's notional in collateral units. The sign $\sigma$ is $+1$
for a long and $-1$ for a short.

1. The liquidation rule allows a loss of 90% of collateral including
   reserved fees. That gives the starting budget $0.90C$.
2. The closing and trigger components each reserve 5% of collateral.
   Ignoring their separate integer floors gives $0.05C+0.05C=0.10C$.
3. Borrowing applies to notional. Ignoring its floor gives a fee of $CLb$.

That leaves the following amount of collateral available for price losses.

$$
R \approx 0.90C-0.10C-CLb = 0.80C-CLb
$$

A fractional adverse price move of size $x$ costs $CLx$ in this model.
Divide the remaining budget by notional to get the adverse fraction the
position can absorb. Multiply by entry price to express it in price units.

$$
\frac{R}{CL} \approx \frac{0.80C-CLb}{CL}
= \frac{0.80}{L}-b
$$

Subtract that distance for a long and add it for a short. Substituting
the market-only rate gives

$$
\boxed{q \approx p_0\left[1-\sigma\frac{0.80}{L}
                     +\sigma(A-A_0)\right]}.
$$

The 1 represents the full entry price. The sign on borrowing is positive
for a long because each fee reduces the distance it can fall before
liquidation. For a short the same fee lowers the threshold.

### What the Slope Measures

Expand the last equation and collect the terms that stay fixed between
position edits and fee resets. Only the last term depends on today's
accumulator.

$$
q \approx p_0\left(1-\sigma\frac{0.80}{L}-\sigma A_0\right)+\sigma p_0 A
$$

This has the straight-line form $q \approx c+sA$. Read the intercept $c$
and slope $s$ directly from the expression.

$$
c=p_0\left(1-\sigma\frac{0.80}{L}-\sigma A_0\right),
\qquad s=\sigma p_0
$$

Imagine plotting the **cumulative
borrowing rate** horizontally and the **liquidation price** vertically.
The intercept $c$ is where the line would meet $A=0$. A trade that opened
when the accumulator was already positive starts on the line at $A_0$.
Its opening threshold is $c+sA_0$.

For a particular position, subtract the line at two readings. The constant
terms cancel, leaving

$$
\boxed{\Delta q \approx s\,\Delta A = \sigma p_0\,\Delta A}.
$$

The slope is signed entry price per unit of accumulated rate. For a more
useful unit, divide entry price by 10,000 to get the magnitude per basis
point. The rate per block determines how quickly we move along the line.
If the rate varies, the threshold need not move linearly with block height.

| Entry | Side | Leverage | Threshold at zero accrued borrowing | Change for 1 bp paid |
| ---: | --- | ---: | ---: | ---: |
| 100,000 | Long | 10× | 92,000 | +10 |
| 100,000 | Long | 20× | 96,000 | +10 |
| 100,000 | Short | 10× | 108,000 | −10 |
| 50,000 | Long | 10× | 46,000 | +5 |

1. Each row represents a separate position. The last two columns use quote price
   units. One basis point is 0.01% of notional.
2. The sign tells which way the threshold moves. Doubling leverage changes the
   initial threshold while the same entry price gives the same first-order shift.

These are separate examples in which each position accrues one basis point.
Leverage changes the initial distance. It cancels from the slope because
both the borrowing charge and the loss per unit of adverse price movement
scale with notional. At 20× the same 10-point change consumes twice the
fraction of the original cushion as at 10×.

## How Does the Contract Decide at Equality?

The line above explains the sensitivity to borrowing. Use the actual
threshold calculation
for a decision. Work in collateral atoms so that a single rounding unit
has a definite meaning. Suppose a 10× long opened at 100 with 100 USDC
and the paying side moved from 12% to 12.01%.

| Step | Operation | Result |
|---|---|---:|
| Collateral | 100 USDC at six decimals | 100,000,000 atoms |
| Loss limit | 90% of collateral | 90,000,000 atoms |
| Exit charges | Floor each 5% separately | 5,000,000 + 5,000,000 atoms |
| Rate since open | Current accumulator less initial, saturating at zero | 0.0001 |
| Borrowing | Floor collateral × leverage × rate | 100,000 atoms |
| Remaining loss capacity | Limit less all three charges | 79,900,000 atoms |
| Price movement per atom | Divide 100 by 100,000,000, then by 10 | 0.0000001 |
| Distance | Multiply the last two rows | 7.99 |
| Long threshold | 100 − 7.99 | **92.01** |

At a quote of 92.01 this long qualifies. An otherwise identical long
opened after the increment owes zero borrowing and still has a threshold
of 92.00. It remains healthy. Both trades read the same projected market
value. Each needs its own `INITIAL_ACC_FEES` entry. If the short side
instead owed that same amount, we would add the distance to get 107.99.

Two details matter when porting this to another implementation.

1. With 19 collateral atoms, two separate 5% charges each round down to
   zero. Combining them into a 10% charge gives one atom. Preserve the
   fee components independently.
2. Decimal divisions drop precision at each step. Preserve the two
   divisions in the borrowing calculation,
   keep the remaining loss capacity signed and clamp a negative resulting
   price to zero. A negative remaining capacity can put a long threshold
   *above* its entry. Clamping the distance early would hide that risk.

## How Much Padding Does a Stale Rank Need?

Suppose the saved long threshold is 99.95 and the mark is 100. If
borrowing raises the threshold to 100.01, the long qualifies. A scan
that stops at the stored rank for 100 skips that trade. Padding the
search by 0.10 would include it along with any healthy longs in the
same interval. Each still needs an exact check.

For a positive increase in the borrowing accumulator, Sai computes
the following allowance in price units. Here one price tick is $10^{-18}$.

$$
D=\lfloor E_{\max}\Delta A\rfloor_{18}+K_{\max}+10^{-18},
\qquad K_i=(p_{0,i}/C_i)/L_i.
$$

$\Delta A$ measures the increase since the smallest accumulator recorded
when writing a rank for this market and side. $E_{\max}$ is the highest
entry price. The product truncates to 18 decimal places. Sai adds one
price tick even when the product was exact. If $\Delta A=0$, Sai returns
zero before doing this calculation.

There is a second rounding step. Borrowing fees are charged in whole
collateral atoms. A small increase in the accumulator can push a fee
across an integer boundary. For trade $i$, divide its entry price
$p_{0,i}$ by its collateral in atoms $C_i$, then by its leverage $L_i$.
The result $K_i$ measures the price change corresponding to one atom.
Sai uses the largest recorded value $K_{\max}$ for the entire side.

For example, with $E_{\max}=100$, $\Delta A=0.001$ and $K_{\max}=0.0002$,
the product is exactly 0.10. The allowance is 0.100200000000000001.
The three fields on `BorrowingBounds`
supply the inputs for this calculation.

Each prefix retains conservative extrema on writes, even when a trade
leaves. This saves a rescan but can leave a wide search band after a large
entry or tiny position closes. The derivation assumes monotone market
accumulators and one live collateral, USDC. A changed fee snapshot needs
a replacement key. A scan that runs out of inspections can still defer
eligible trades.

A refresh replaces the search key when the computed rank changes.
Resetting the trade's initial reading at refresh would forgive the
unsettled borrowing in the example. Only the trade lifecycle can move
that baseline. See [the resize sequence](/blog/00-01-01-automatic-liquidations/price-index#follow-b-from-a-limit-order-to-a-close).

## Did the Rounding Correction Matter?

At exact equality the continuous allowance alone missed 88 of 2,560
integer-leverage cases. The padded allowance missed zero. Another 1,280
cases at 1.25× and 10.75× also had zero padded misses. These inputs
deliberately put trades on the boundary. The regression test
`auto_liq::lazy::tests::drift_equality` exercises the contract calculation.

## Missed Eligibility Under Borrowing Drift

![Share of eligible position checks missed by each book policy](/publications/automatic-liquidations/drift.svg)

1. Each bar divides missed position checks by the same 3,840 eligible
   checks. Labels give the number missed. A position eligible at two
   observations contributes twice. Smaller values mean better coverage.
2. Each policy sees six paths, both directions and nine observations of 64
   tied positions. Long and short paths run separately. Entry is 100 at 10x.
   Positions stay open so each policy sees the same population throughout.
3. The paths hold the price still, reverse a crossing, introduce a price
   gap, freeze and reopen the market, double the borrowing rate, or move only
   the price. Steps advance 100,000 heights except in the price-only control.
   This is a synthetic stress test. The percentages do not estimate live risk.
4. Zero and 0.1% cushions each missed 2,304 eligible checks. A 1% cushion
   still missed 1,152. The bound and round-robin refresh missed none. The bound inspected
   3,840 rows and round-robin refresh inspected 11,520, including repeated visits.
5. These fixtures fit the inspection cap. A conservative allowance can admit
   many healthy rows in a crowded market. This experiment cannot guarantee
   timely execution when a scan runs out of budget.

These are counts of eligible observations. To measure how often a
trade stays eligible for several blocks and escapes *every* visit,
we need a different denominator. [Coverage](/blog/00-01-01-automatic-liquidations/coverage) groups
consecutive eligible observations into windows.

The live fee calculation uses a market accumulator. The historical group comparison explains why the team removed the premium.

## How the Market Sets the Borrowing Fee

The function `get_trade_borrowing_fees` in `contracts/perp/src/borrowing/mod.rs`
loads the snapshot and computes the pending market accumulator for the
trade's collateral and side. For collateral atoms $C$, leverage $L$,
snapshot $A_0$, and pending accumulator $A$, the charge in atoms is

$$
B = \left\lfloor C L \max(0,A-A_0)\right\rfloor.
$$

The scalar liquidation function calls this directly. The method
`Trade::get_trade_borrowing_fees_collateral` supplies the same amount to
trade valuation, closes, after-hours cuts, and size changes. The functions
in `trade.rs` and `update_position_size.rs` still reset the snapshot after
settling fees on edits.

The opening or reset snapshot $A_0$ determines the fee a trader owes.
A separate [accumulator recorded when Sai saves a rank](/blog/00-01-01-automatic-liquidations/price-index#why-keep-three-borrowing-bounds-per-market-and-side)
helps estimate how far the saved liquidation price may have moved.
Refreshing the rank leaves the trader's fee snapshot intact.

Mutation paths need the current group to update aggregate open interest
and enforce limits. They keep checkpointing group accumulators so reset
events, queries, and the stored `acc_group_fee` field retain their meaning.
The fee query no longer reads group history. No position rewrite is required.


## Why Did Sai Drop the Group Premium?

The approved policy uses market-only accrual from the last fee snapshot
for every position. The following comparison preserves the original rationale.
The group calculation describes the historical contract. Here $C$ counts
collateral atoms, $L$ is leverage and $CL$ is notional in collateral atoms.

There are two independent questions. How often does a position span a group
change? How often does the group charge exceed the market charge? Even a
market that has always belonged to the same group can pay the higher group
rate every day. The first question tells us whether we need the history
walk in the common case. The second tells us what traders and SLP would
give up by dropping group borrowing.

### What Pair and Group Mean

In Sai's borrowing code, **pair means market**. For example, BTC/USD is
one market. The contract keys `PAIRS`, `PAIR_OIS` and `PAIR_GROUPS` by
collateral token and market index. A borrowing group aggregates open
interest across its member markets for that collateral. Each level tracks
separate cumulative rates for longs and shorts.
Borrowing stores

For each level, the side with more open interest accrues a rate based on
the absolute long/short imbalance, the configured maximum open interest,
the fee per block and the exponent. The dominant side can differ between
a market and its group. For example, BTC longs might pay a group fee when
BTC itself is balanced but other markets in the group are heavily long.
That is a concrete case to test for SLP exposure.
Rate calculation

### What the Sum Measures

| Symbol | Meaning |
| --- | --- |
| H₀, H | Trade's last fee snapshot height and current height |
| M, G | Cumulative market and group rates for the position's side |
| j | One interval of market membership in a borrowing group |
| ΔMⱼ, ΔGⱼ | Increases in those rates over the portion of interval j covered by the position |
| b | Accrued borrowing rate applied to the position's notional |

1. Rates are fractions of position notional. Heights count blocks. Each interval
   uses the same market and group for its duration.
2. The historical formula below adds any market accrual before the first group
   assignment to the larger increase in each interval.

$$
b = b_{\mathrm{before\ group}} + \sum_j\max(\Delta M_j,\Delta G_j)
$$

The contract compares the two increases within each interval, then adds
the winners. Changing a fee parameter can change how fast an accumulator
grows. The history gains a row at initial group assignment or reassignment.
A parameter edit within the same group leaves the interval intact.
Group assignment logic

Consider a position spanning two group assignments. All numbers are in
basis points.

| Interval | Market delta | Group delta | Charged |
| --- | ---: | ---: | ---: |
| First | 8 | 2 | 8 |
| Second | 1 | 7 | 7 |
| Total | 9 | 9 | 15 |

1. The first two rows are successive intervals. Each cell is in basis points of
   notional, with 100 basis points equal to 1%.
2. The last column sums the larger charge in each interval. Market-only accrual
   instead uses the market total of 9 basis points.

Taking the larger of the two column totals would charge 9 bps. The current
rule charges 15 bps. At 100,000 units of notional the difference is 60
units of collateral before rounding. This is why a simpler formula needs
an explicit comparison against existing positions.

Borrowing fee loop
· Interval boundaries and snapshots

### Simplifications to Compare

**A. Keep both charges and optimize the common case.** When the position's
fee snapshot and the current height fall within one group interval, use
the two current accumulators and two starting values directly.

$$
b = \max\bigl(0, M(H)-M(H_0), G(H)-G(H_0)\bigr)
$$

Retain the history walker for positions that span a reassignment. A batch
can share the current values across positions with matching collateral,
market, group and side. To save storage reads, the fast path needs a cheap
way to identify the current interval without decoding the full history.

**B. Record accrued fees on reassignment.** Carry forward the completed
interval's charge and start fresh snapshots for affected positions. This
moves work to rare administrative events. A migration would need bounded
writes and a rule for positions edited during the transition. Another way
to preserve current charges is to precompute cumulative sums of completed
interval maxima and handle the opening and current intervals separately.

**C. Use market-only borrowing. Sai uses this method.** Keep the
market accumulator and each trade's starting value. For positions on the
same side of the same market and collateral, compute M(H) once per
selection snapshot. Each row then needs one clamped subtraction.

$$
b = \max(0, M(H)-M(H_0)), \qquad F_B = \lfloor C L b \rfloor
$$

Here $F_B$ is the borrowing fee in collateral units. This removes group reads and interval comparisons from the calculation.
It still accounts for past changes in market imbalance through M. The
liquidation rank can still drift. In the two-interval example, market-only
borrowing charges 9 bps because the market column sums to 9. Its equality
with the group total in that example is incidental.

**D. Apply the latest rate to the whole holding period.** Multiplying
today's effective per-block rate by elapsed blocks would reprice the past.
If the market balanced today, a trader could see yesterday's accrued
liability disappear. Option C keeps the cheap calculation while preserving
accrual over time.

Work through the fee buffer, the slope of the LIQ price, and integer rounding. This derivation records the design experiments. The earlier section on borrowing bounds describes the deployed calculation.

### How an Oracle Move Combines With Borrowing

Define the remaining distance in price units as $D=\sigma(P-q)$. A
positive value means the position still has room. At zero the threshold
has been reached. A negative value means the oracle has crossed it.

$$
\Delta D \approx \sigma\,\Delta P-p_0\,\Delta A
$$

For the 10× long above, start with the oracle at 92,300. Each row below
starts from that same snapshot.

| Scenario | Oracle | Threshold | Room left |
| --- | ---: | ---: | ---: |
| Starting point | 92,300 | 92,000 | 300 |
| Oracle falls 200 | 92,100 | 92,000 | 100 |
| Borrowing increases 10 bps | 92,300 | 92,100 | 200 |
| Both happen | 92,100 | 92,100 | 0 |

1. Each row starts with a long entered at 100,000 at 10× leverage. Room left is
   oracle price minus threshold, in quote units.
2. Zero means the long qualifies at equality. The final row combines the oracle
   drop and borrowing increase.

An oracle move alone changes the distance one for one. Borrowing eats into
the distance on either side. This is why a position can become eligible
between oracle updates.

### What We Can Precompute

At a fixed selection snapshot, calculate the market accumulator once per
market, collateral and side. A batch can evaluate each position's line
with a multiply and an add once its coefficients are available. Equivalently,
given an estimated threshold at a previous refresh, advance it by the
signed entry price times the change in the accumulator since that refresh.

Advancing a rounded threshold repeatedly can accumulate error. Use the
original inputs for execution and keep the zero clamp in the contract.

Two positions can change rank even when they share an accumulator.
Consider two longs sharing the same accumulator at a reference height.

| Increase since reference | Entry 100 | Entry 110 |
| --- | ---: | ---: |
| 0 bps | 92.00 | 91.95 |
| 50 bps | 92.50 | 92.50 |
| 100 bps | 93.00 | 93.05 |

1. The two price columns track different long positions as the same market
   accumulator rises. The first column uses basis points of notional.
2. The higher entry produces a larger shift. The thresholds tie after 50 basis
   points and then reverse order.

The second line is steeper. A single shift of every cached rank would miss
the crossover. One experiment is to group positions by similar entry prices
and use the largest entry in a group to bound drift over a known accumulator
increment. Compare the extra lookups and false positives with a direct
batch pass.

### Batch the Direct Calculation

For a batch of positions sharing the same market, collateral token and side,
the vector of thresholds under market-only borrowing has the form

$$
\mathbf{q}(A) = \mathbf{c} + A\mathbf{s},
\qquad s_i = \sigma_i p_{0,i}.
$$

Row $i$ represents one position. Its entry price is $p_{0,i}$, side sign
$\sigma_i$ is +1 for a long or −1 for a short, and $c_i$ and $s_i$ are its
intercept and slope. The output $q_i$ is its threshold.

There is one scalar reading of $A$ for the whole batch. Each row supplies
its own intercept and signed entry price. This is a direct calculation in
real arithmetic. It retains every term of the market-only model. The
simplification of the fee policy and the numerical precision of the
implementation are separate decisions.

A contract-equivalent batch can share the same inputs while keeping the
original rounding points. For each position cache or derive the following
quantities, with division performed in the same order as the contract.

$$
N_i=C_i L_i,\qquad
K_i=(p_{0,i}/C_i)/L_i,\qquad
R_i=0.90 C_i-2\lfloor 0.05 C_i\rfloor .
$$

Here $N_i$ is notional in collateral atoms, $K_i$ is price movement per
atom of loss and $R_i$ is the loss budget before borrowing. At selection
time evaluate

$$
B_i=\lfloor N_i\max(0,A-A_{0,i})\rfloor ,
\qquad q_i=\max(0,p_{0,i}-\sigma_i K_i(R_i-B_i)).
$$

Use the contract's checked decimal operations, including its signed final
multiplication. The same calculation can also take today's group-aware
rate as input to $B_i$. That gives a way to measure batching independently
of a fee change. Persisting these coefficients would add reads and writes,
so the first comparison computes them in memory.

### How Much Padding Does a Packed Scan Need?

Decimal arithmetic has 18 fractional places. The fee conversion also
rounds down to a whole collateral atom. With six-decimal USDC one atom
is 0.000001 USDC. At 100 USDC collateral, 10× leverage and 100,000 entry,
one atom moves the threshold by 0.0001 price units. Small in dollar terms,
that step can still decide which side of an inclusive index boundary a row
lands on.

Suppose every cached threshold in a market-side range was exact at its
last refresh. Let $d$ bound the increase in the accumulator since **any**
row's last refresh. Let $E$ be the largest entry price and $K_{\max}$
the largest price step per collateral atom in the range. We need those
bounds before scanning. The oldest refresh reading and conservative upper
bounds on entry and step would suffice.

The difference between two floored borrowing amounts can exceed the
unrounded increment by less than one atom. Here $x$ is the original unrounded
borrowing fee in atoms and $y$ is its nonnegative increase. The floor rounds down
and the ceiling rounds up, so

$$
\lfloor x+y\rfloor-\lfloor x\rfloor \le \lceil y\rceil \le y+1.
$$

With fixed position terms, that gives a candidate outward allowance of
$D=Ed+K_{\max}$ for positive drift, rounded up to a price atom. With no
drift, the allowance is zero. Here $P$ is the current oracle price. For an entry
ceiling of 150,000 and a rate
increase of at most one basis point, the continuous part is
$150{,}000\times0.0001=15$. Add the step allowance before converting the
boundary to a packed rank.

- For longs, include cached thresholds at or above $P-D$.
- For shorts, include cached thresholds at or below $P+D$.
- Clamp to representable prices, include every tied identity and recheck
  candidates at the original oracle price $P$.

This argument assumes unchanged position inputs, exact cached keys and a
shared market-only accumulator. A fee reset, an old approximate key or a
different borrowing policy needs separate treatment. Outward rounding of
the bound itself and parity with signed fixed-point operations are Rust
test targets. A conservative range can still exceed the inspection budget.

### First Boundary Experiment

Run the small integer model from the Boku root.

~~~sh
python3 epics/26-06-29-sai-auto-liq/check_drift.py
~~~

The grid covers four entry prices, four collateral amounts, four integer
leverages, five starting rates, four increments and both sides. The oracle
is placed exactly at each new threshold. Each case checks whether the
cached rank would still be included. One starting rate sits a single
decimal tick below a fee boundary to make the discontinuity observable.

| Search allowance | Missed equality cases | Cases checked |
| --- | ---: | ---: |
| Entry ceiling × accumulator increase | 88 | 2,560 |
| Same allowance plus one maximum fee step for positive drift | 0 | 2,560 |

1. Each row covers the same 2,560 synthetic cases with the oracle exactly at the
   current threshold. A miss means the stale rank fell outside the search.
2. Fewer misses are better. The extra fee step covered these cases. A separate
   inspection cap can still prevent the selector from reaching a valid key.

These are deliberately constructed edge cases. The counts measure boundary
behavior in the integer model. Live miss frequency, contract parity and
EndBlock performance require separate measurements.
