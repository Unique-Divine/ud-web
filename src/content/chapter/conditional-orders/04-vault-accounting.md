# Vault Accounting and Failure Isolation

A trader closes with a profit of 60 units. The Vault has 40 units of daily payout capacity left. Can another trade in the same block make the payout possible?

## Start With the Actual Transfer

Perp first calculates the trader's proceeds after fees and borrowing. Some collateral is already available to Perp. The difference between what it owes and what it holds determines whether the Vault must send funds or receive them. A change in the quoted price alone cannot tell us that amount.

Take a simplified close with 100 units available after fees and 160 owed to the trader. The Vault must supply 60. If the trader were owed 75, Perp could instead return 25 to the Vault. Only the actual receipt affects that Vault's capacity. A fee waiting for a later distribution cannot fund this close.

## Why Does Transfer Order Matter?

Suppose a positive gross cap gives one Vault 100 units of allowance at the start of the example. Assume the other limits permit every operation.

![After paying 60, receiving 25 and paying another 60, the Vault has five units of gross capacity left.](/publications/conditional-orders/capacity.png)

| Incoming request | Decision | Room after the decision |
| --- | --- | ---: |
| Pay A 60 | Accept | 40 |
| Pay B 60 | Reject | 40 |
| Receive 25 from C | Accept | 65 |
| Pay D 60 | Accept | 5 |

B and D requested identical amounts. Only D benefited from C's loss. The executor does not go back to B. Moving every receipt to the front would change which traders get paid.

A positive percentage and an explicit pause behave differently. A zero limit pauses positive payouts under that rule. Adding a receipt does not lift a pause.

## What Else Can Block the Payout?

The gross balance check is only one constraint. The Vault tracks net payout per share, accumulated profit and loss, and available collateral. Each transfer has its own division and rounding. A loss receipt can increase gross room by the entire amount while only the portion left after a burn deduction offsets net payouts per share.

Perp queries `payout_window` at most once per participating Vault during the sweep. It applies the same rounding rules as the Vault when projecting each operation. If a trade needs two pools and the second rejects it, neither projection advances.

The first transfer after the daily boundary needs special care. A read-only query can project a new opening balance and share price with daily usage reset to zero. It cannot persist that reset. The actual Vault takes the snapshot when it executes. If no transfer survives admission, no transfer triggers the reset.

## How Can One Transfer Represent Three Closes?

Start a Vault with $1,000. Trader A loses $100. B earns $40 and C earns $30. Ignore fees and assume all three can settle.

| Operation | Change in Vault cash | Balance |
| --- | ---: | ---: |
| A | +$100 | $1,100 |
| B | -$40 | $1,060 |
| C | -$30 | $1,030 |

Perp can attach $30 to one `SettleBatch { ops }` message. CosmWasm credits the funds before calling the Vault. The Vault subtracts the attached $30 to reconstruct the opening $1,000, then accounts for the three operations individually. Recording just $30 of income would lose both payouts and their per-share effects.

Perp also checks its own cash in the original movement order. Starting with $50, it cannot pay $100 and count on receiving $80 later. The net cost of $20 hides a temporary shortfall.

After admission, Vault batches that pay Perp or require no net funding run first. Batches that require funding follow. External bank sends keep their relative order. To reconstruct a trade, read the financial events. A net bank transfer cannot identify the three contributions.

## Where Does Isolation End?

A predictable limit failure can leave one position open while the other trades settle. A late error in the actual Vault call or a bank transfer can still revert the entire sweep. The Vault remains responsible for enforcing its own limits. The next chapter measures both outcomes.
