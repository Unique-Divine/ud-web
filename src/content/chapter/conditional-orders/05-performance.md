# Measuring Performance

An executor that returns early can look fast even when it settles nothing. For each comparison, count the fills that survived first. Then compare the time and gas needed to produce them.

## What Did We Time?

These experiments used synthetic orders on an instrumented Nibiru host running the Wasm contracts. Each sample began from cached input. The wall clock covered EndBlock, including discovery, settlement and downstream calls. It excluded fixture construction, consensus and the disk state commit. A network block interval includes work and waiting outside this boundary.

The early comparisons used two warmups and eight measured calls per case. Times below are medians in milliseconds. The early records identify the Wasm builds but do not record the compiler in each measurement. The final matched experiment explicitly varied the compiler. Compare columns within an experiment. Separate runs changed the contracts, workload and instrumentation.

## Does the Market Count Dominate Entry Cost?

We gave each active market one order, then distributed the remaining entries in proportion to historical traded dollar volume using largest remainders. That models uneven traffic. It does not reproduce a particular Mainnet block.

The first executor had a dedicated EndBlock loop. The second shared its loop with the public batch trigger. Both reused market quotes and cached the collateral price. All entries qualified and opened. The fixture measured pending entries, so the number of opens is also the number of new live positions.

| Markets | Market requests | 64 opens, dedicated / shared | 128 opens, dedicated / shared |
| ---: | ---: | ---: | ---: |
| 1 | 1 | 84.3 / 84.4 | 172.9 / 172.1 |
| 2 | 1 | 83.9 / 84.6 | 167.9 / 168.9 |
| 16 | 1 | 85.0 / 85.2 | 168.4 / 169.2 |
| 48 | 3 | 95.5 / 93.5 | 177.8 / 174.1 |

The historical Oracle limited one request to 16 pairs. Both 48-market builds used a benchmark patch to admit the larger market set. Each batch also requested the USDC price once. Sharing a loop made little difference compared with doubling the number of fills.

## What Did Late Rejection Cost?

The next one-market test started with live positions ready to close. Payouts were paused in the rejection case. The last trade needed a payout. The dedicated executor retried the whole list as isolated calls.

| Positions and attempts | Success fills | Rejection fills | Success ms | Rejection ms |
| ---: | ---: | ---: | ---: | ---: |
| 64 | 64 | 63 | 121.1 | 263.0 |
| 128 | 128 | 127 | 245.2 | 529.4 |

At 128 attempts, SDK gas rose from 35,760,979 to 124,878,948. The extra 284.2 ms bought no additional fill. It recovered 127 trades whose first execution had been discarded.

### An Active Window With a Positive Cap

We set a positive gross limit that left room for all but the last payout. The prototype tracked the running balance before dispatch. Both variants retained full events and separate transfers.

| 128 eligible closes | Fills each | Retry ms | Ordered check ms |
| --- | ---: | ---: | ---: |
| Sufficient capacity | 128 | 252.0 | 257.2 |
| Final payout exceeds cap | 127 | 544.5 | 255.3 |

Checking capacity cost 5.2 ms in the successful case. Avoiding the failed child batch saved 289.2 ms in the constrained case. The replay establishes neither the frequency of rejection nor the average saving on a live network.

### Reusing Quotes During Retries

An expired window exposed a gap in that first check. The executor deferred to the Vault when a reset was due. With payouts paused, the final transfer still failed. Carrying quotes through retries reduced each type of price request from 129 to one. For 128 attempts in one market and 127 fills, median time fell from 514.141 to 474.445 ms. Reuse saved queries while leaving the retries themselves intact.

## What Did Removing Retries Save?

The next revision projected the reset and tried each selected trade once. In the one-market expired-window test the 128th trade needed a payout while payouts were paused. Both versions used one market request and one USDC request. The earlier build made 129 Perp child calls. The single pass made zero.

![The retry executor took 464.351 ms and one pass took 189.803 ms. Both settled 127 of 128 closes.](/publications/conditional-orders/time.png)

The bars start at zero. Each shows median cached Wasm EndBlock time over eight calls after two warmups. The original records report 464,351 and 189,803 microseconds. Their difference is 274.548 ms. SDK gas fell from 106,265,288 to 32,970,820. The repeat of the retry case used a fresh run, which explains why its median differs from the quote experiment.

| 128 attempts | Markets | Fills before / after | Retry ms | One pass ms |
| --- | ---: | ---: | ---: | ---: |
| Limit entries | 48 | 128 / 128 | 170.8 | 136.7 |
| Profitable closes | 48 | 128 / 128 | 253.3 | 208.4 |
| Active cap blocks last payout | 48 | 127 / 127 | 254.2 | 207.2 |
| Expired window, positive caps | 1 | 128 / 128 | 234.0 | 189.4 |
| Expired window, payouts paused | 1 | 127 / 127 | 464.4 | 189.8 |
| Accumulated PnL ceiling | 1 | 127 / 127 | 471.7 | 189.4 |
| Injected transfer error | 1 | 127 / 0 | 469.2 | 188.9 |

Each close case selected 128 live positions. In the final row the host rejected the last transfer after admission. It restored the pre-sweep state. Counting that row as a faster way to settle 127 trades would reverse the meaning of the result.

We compared 12 workloads at two attempt limits on both builds. The 22 pairs without injected errors agreed on committed fills and normalized state. The comparison ignored retired count keys and changed configuration, and sorted object keys for daily trader data across midnight. Raw events changed when the child calls and replies disappeared.

## Should the Vault Remain a Separate Contract?

We next held the workload at 128 eligible profitable closes across 48 markets. All 128 settled. Each compiler ran five warmups and 30 timed calls per case.

| Settlement design | Singlepass ms | Cranelift ms |
| --- | ---: | ---: |
| One Vault call per close | 210.65 | 102.58 |
| Ordered batch per Vault | 174.42 | 74.95 |
| Pool accounting inside Perp | 189.11 | 79.00 |

Grouping reduced 128 Vault executions to one in this pool. A later prototype that loaded accounting into typed Rust structures reached 71.57 ms under Cranelift against 74.74 ms for the matched batch. Moving custody and storage into Perp would also require a migration for existing deposits. Sai retained separate Vaults and ordered batching.

The production batch revision changed the message field to `ops` and validated messages during admission. A fresh replay of the same profitable workload measured 175.31 ms under Singlepass and 74.59 ms under Cranelift. These values use the same five warmups and 30 samples. They measure the whole revision together.

## What Ran on Mainnet?

[Proposal 263](https://sai.fun/explore/tx/BB2F800CBB63802D40B17705DF50E13F3BFF8C026C8123C5E9955104C1524ECD) executed at height 52,683,652 on December 19, 2026. It upgraded the Oracle, two USDC Vaults, Perp and Pulse. Pulse could schedule indexed orders while the remaining trade history was still being scanned.

| Proposal | Stored rows read | Index complete |
| --- | ---: | --- |
| 263 | 48,000 | No |
| [264](https://sai.fun/explore/tx/86A6A219782DF7AB3806C96AB5A8461661B4DD9192D8473849A838BD1548C3E1) | 48,000 | No |
| [265](https://sai.fun/explore/tx/0326B1B713A2BD670ECB28FC3FC98E26DD13A92030868CBF298C8AD229F23100) | 12,000 | No |
| [266](https://sai.fun/explore/tx/B1C84009457F5DB14EC87CB362089BA15B47B46A980034C2BA10BB8A21BA0171) | 554 | Yes |

The 108,554 records included historical trades. They cannot serve as a count of open positions. At height 52,684,507 the contract queries matched the expected code IDs. A later [snapshot query upgrade](https://sai.fun/explore/tx/9999DA906228902B078A9B4209811A869712056E7B73D9BF3EEAFA49F8C8F619) addressed a query gas problem. [Block 52,710,979](https://rpc.nibiru.fi/block_results?height=52710979) reported zero skipped markets. That counter describes market processing in one block. It cannot establish that every crossing filled.
