# The Life of a Conditional Order

A trader can store instructions to open a position later. The chain has a record of the trade before the trader has exposure. Following that one record explains why an order can be visible for several blocks before anything fills.

## What Does the Trader Choose?

A limit sets the worst acceptable trigger price in the direction of the entry. A stop entry waits for the price to move in the direction of the proposed trade. Take-profit and stop-loss instructions apply to an open position. A trader who moves a stop-loss beyond the entry can use it to protect a gain.

| Condition | Long | Short |
| --- | --- | --- |
| Limit entry | At or below | At or above |
| Stop entry | At or above | At or below |
| Take-profit | At or above | At or below |
| Stop-loss | At or below | At or above |

Read the cells as comparisons of Oracle price with trigger price. All four include equality. At $97 a long stop entry at $95 qualifies. A long limit at the same price waits. The trigger test alone says nothing about fees, price impact or the final collateral balance.

## Which Quote Counts?

Imagine a trader sees a price of $94 and places a $95 long limit. If the contract could fill against the price already on screen, the trader could choose an order after seeing the input used to execute it.

Perp records the height and time when it arms the condition. A variable leg of the exchange rate needs an Oracle write in a later block. With source-time checks enabled, the underlying observation must also be newer than the arming time. Relaying an old observation in a new block does not satisfy that second test. A constant dollar leg has no new observation to wait for.

Editing a condition can arm it again. A no-op edit leaves the stamp alone. This is why looking at price keys alone cannot tell us which orders are ready.

## Follow a Long Through Three Blocks

![The limit becomes an open long, then a later quote triggers its take-profit.](/publications/conditional-orders/life.png)

Assume new source observations, sufficient collateral and no competing orders. The participants act in this order.

| Block | Transactions | EndBlock plan and result |
| --- | --- | --- |
| 1 | Trader sets a long limit at 95 and a target at 105. | Pulse schedules Perp. The existing quote predates the order. |
| 2 | Oracle writes 95. | Perp checks the stamp, opens the trade and indexes its exit. |
| 3 | Oracle writes 105. | Perp computes the close. The Vault processes the required payout. |

If the trader cancels before the fill, the pending entry key disappears. If the position opens and the trader later closes it manually, both exit keys disappear. Perp changes the index in the same transaction as the trade. An unsuccessful transaction cannot leave the old position with the new keys.

## What Can an Observer Verify?

An external Keeper can still submit trigger transactions. Those have transaction hashes. A scheduled attempt belongs to the block's EndBlock events. Look for `wasm-sai/perp/conditional_outcome` and match the trader and trade index. The event reports a status and order type. A failed attempt can report the type as unknown. Lack of an outcome alone cannot distinguish an untouched order from a reverted sweep.

## Where Do Liquidations Fit?

A long without a stop can still run out of collateral. Perp finds those positions through a separate liquidation price index. A trade that appears in both searches consumes one attempt. Perp checks the actual close reason again at execution.

![Ordinary and liquidation searches have separate inspection budgets but share 128 attempts.](/publications/conditional-orders/queues.png)

At launch each search could inspect 256 keys. With both queues full each could use 64 attempts. With 20 ordinary matches, up to 108 attempts remained for liquidations. A deferred match must qualify again. If the market recovers in the meantime, the opportunity can disappear.
