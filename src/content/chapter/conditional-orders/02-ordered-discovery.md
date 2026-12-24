# Finding Orders by Price

A trader and a trade number identify a record in `TRADES`. Neither part of that key helps answer a different question. Which traders want to buy when the quote falls to 95?

## How Does a Range Replace a Scan?

Perp stores one row per condition in `COND_ORDERS`. A pending entry occupies one row. An open position can occupy two, one for each exit. The ordered key has three parts.

1. A prefix selects the market, entry or exit, and comparison direction.
2. A rank puts eligible thresholds first.
3. The encoded trader address and user trade index distinguish equal prices.

Suppose three traders have long limits at 91, 95 and 101. With the quote at 95, two can buy. Reading prices from low to high would visit the ineligible limit first. Instead Perp stores the complement of each price.

![Limits at 101 and 95 fall inside the inclusive search. The limit at 91 waits.](/publications/conditional-orders/range.png)

Write $a(p)$ for the integer number of 18-decimal price atoms and $M=2^{128}-1$. A condition that qualifies at or below its threshold $t$ satisfies $p \le t$. Subtraction reverses the comparison.

$$
M-a(t) \le M-a(p).
$$

For an at-or-above condition the ordinary rank already works. Read through $a(p)$ inclusive. Both iterators now start at the smallest rank and stop at the quote's rank. Perp can leave the rest of that range unread. No floating-point conversion is necessary.

Two orders at 95 have the same price rank. Their identity suffixes give every validator the same order. That ordering also explains a limitation. A newer order can precede an older one at the same price. The key carries no arrival sequence.

## Which Markets Need Quotes?

Market 7 uses prefixes 28 through 31. Once `conditional_markets` has found one key there, it seeks directly to prefix 32. If the next occupied market is 19, the iterator can jump there without counting any of the other orders in market 7.

The first condition in a market makes the market discoverable. Removing the last one takes it out of discovery. Earlier code maintained counts separately. A replay with 128 entries across 48 markets eliminated 48 count deletes. The median time barely changed, but the index and a separate count could no longer disagree.

![Six trades share two stamped quotes from one market request.](/publications/conditional-orders/quotes.png)

Perp combines the markets needed for ordinary orders and liquidations. It sends each base and quote token index once to `get_prices_stamped`, then matches the results by token index. If markets 2 and 7 share a quote token, three token prices can supply both market rates.

A missing price rules out the markets that need that token. Other markets can still trade. If the entire oracle request fails, the sweep has no market rates to work with. Even when there are no ordinary orders, the liquidation search may need quotes.

## How Does the Selector Spend Its Budget?

The ordinary selector starts with exits and alternates exits and entries. It visits markets in ascending order within each group, at-or-below before at-or-above. Each visit takes one matching key. The iterator resumes where that visit left off when the selector comes around again in the same block.

A matching key may point to a trade already seen, or a trade waiting for a newer observation. Both consume inspection capacity. At the launch limit of 256 inspections, 256 waiting keys could occupy the whole search even if a later key would pass. The next block starts fresh. The migration cursor used to populate the index cannot rescue that later key.

## What Keeps a Limit Edit Consistent?

Change a long limit from 95 to 93. At a quote of 94 it must now wait. During the trade write, `conditional::transition` derives the keys before and after the edit, removes the obsolete key and inserts the replacement. The resolver also reloads the trade before acting on a selected key.

This works because the trader controls the threshold. Borrowing can move a liquidation price without any order edit. A separate search needs a way to account for that drift.

[Search by Price, Refresh by Position](/blog/00-01-01-automatic-liquidations/price-index#how-much-padding-does-a-stale-rank-need) derives the extra allowance needed when a saved threshold drifts.
