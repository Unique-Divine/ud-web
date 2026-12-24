# Settling Multiple Orders

Two traders can both buy at the same quoted price in the same block. Their orders still have an execution order. The first can change open interest, and the second has to pay for the exposure it adds to that new market.

## What Can Two Fills Share?

The host asks Pulse for the EndBlock plan after delivering transactions. A scheduled `SweepConditionalOrders` call enters Perp. The selector reads the market quotes, checks freshness and constructs a bounded list of distinct trades. The executor takes that list as input.

A second Oracle call for the same market would observe the same price. Perp carries the selected quote into execution. For a nonempty selection it requests the USDC price once. It can also cache successful lookups for other collateral tokens by token ID. Configurations and prices have a different lifetime from balances.

Suppose a market starts with 900 units of long exposure and accepts two entries of 80 each. For the sake of the example, suppose a hard limit permits 1,000 units. Both orders would pass against 900. With serial execution the second sees 980, and the proposed total of 1,060 would exceed the limit. A cache that preserved the first reading of exposure would give the wrong answer.

## Why Did One Failure Cost So Much?

The first batch executor used a call from Perp to itself. The parent recorded the candidates and let the child try all of them. The child could return a list of transfers, but returning that list did not mean the transfers succeeded.

![One failed child batch led to 128 individual calls. One refused payout left 127 fills.](/publications/conditional-orders/cost.png)

CosmWasm discarded the child changes when the final Vault call rejected a payout. The parent still had the candidate list. Its reply handler could try each trade as an independent child call. That recovered the first 127 successes. It also repeated the pricing and accounting work for trades that had already passed once.

Sharing quotes reduced the cost of those retries. It left the number of calls unchanged. Predicting the payout failure removed the need to retry in the first place.

## How Does One Pass Handle a Rejection?

Perp resolves each trade against temporary storage. A close calculates what is owed to the trader, applies fees and derives the actual Vault movements. The executor projects those movements against the state left by earlier accepted trades.

| Step | On acceptance | On rejection |
| --- | --- | --- |
| Trade storage | Keep the changes for later attempts | Discard the temporary writes |
| Vault projection | Advance all affected balances | Leave every projection unchanged |
| Transfers | Append the approved operations | Add none |
| Outcome | Record the fill | Record the failure |

The executor writes the final value of each changed key once. A failed attempt still consumes a slot. At an attempt limit of 128, rejecting trade 128 does not let trade 129 jump into the selection.

## Which Changes Survive a Downstream Error?

After Perp finishes, the host executes the grouped Vault operations and bank sends. A failure here is outside the temporary storage boundary for one trade. All of the sweep's proposed changes still depend on this last step.

In the failure injection trial, we made the final transfer fail after it passed projection. The retry version recovered 127 fills. The one-pass version committed none. The block could still contain the transactions that preceded the scheduled call. The rollback boundary was the sweep.

In the next block the selector starts again from current prices and trade state. There is no promise to run yesterday's candidate list or to use the price that first crossed the trigger.
