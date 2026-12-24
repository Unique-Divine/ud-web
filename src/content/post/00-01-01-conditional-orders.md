---
excerpt: >-
  A price crosses a limit. Which block can fill it, and what happens if the last
  of 128 trades asks the Vault for more than it can pay?
category: Coding
author: Unique Divine
tags:
  - sai
  - blockchain
  - research
  - nibiru-bft
  - conditional-orders
image: /publications/conditional-orders/cover.png
title: Executing Conditional Orders on Sai
kind: article
format: chaptered
chapterCollection: conditional-orders
draft: true
stickyToc: true
publishDate: 2000-01-01T00:00:00.000Z
---

Suppose I place a limit order to go long at $95. In the next block the Oracle publishes $94. By the following block the price is back at $96. How much time does Sai have to act?

If an external service waits for the $94 block to finish before sending a trigger transaction, the earliest that transaction can land is the next block. By then the price can be wrong for my order. Sending the transaction faster helps with inclusion. It cannot put the transaction back in the block the service just observed.

Sai now makes this decision during block execution. After transactions run, Nibiru asks Sai Pulse what work is due. Pulse schedules a call to the trading contract, Perp. In the example, Perp can see the $94 quote in the same block that wrote it. It can open my position before the rebound.

![An order armed at 95 opens on a fresh quote of 95 and closes on a later quote of 105.](/publications/conditional-orders/life.png)

The figure uses equality at both ends. Suppose I also requested a take-profit at $105. Once the entry fills, the pending buy disappears from the price index. Perp adds the exit condition for the live long. When a fresh quote reaches $105, Perp has a different problem. Closing a profitable position can require money from a Vault.

## Why Can a Match Remain Open?

A quote can qualify on price and still be too old. A trade can qualify on both counts but wait behind other orders. And a selected trade can fail during settlement. Knowing which of those happened matters to anyone reconstructing a fill from block events.

Consider the last of 128 closes. The other 127 can settle, but the Vault has paused payouts. An early version learned this by trying the last transfer. It lost the work of the first 127 and repeated each close in isolation. We could recover the same 127 fills more cheaply by projecting the transfer before accepting the trade.

In [one controlled replay](/blog/00-01-01-conditional-orders/performance#what-did-removing-retries-save), the daily window had expired and payouts were paused. Median EndBlock time fell from **464.4 to 189.8 milliseconds** on the same one-market workload. Those are local Wasm measurements. The improvement depended on avoiding a retry path. In another trial we forced a failure after all checks passed. The new executor lost the whole sweep.

## Which Work Belongs Together?

Perp shares the market quote across orders. It cannot share the opening balance as if each order were first in line. The second payout sees what the first one left. The distinction between fixed inputs and changing balances explains both the speedup and the failure boundary.

That decision also governs how automatic liquidations compete with ordinary orders. A stop-loss and a liquidation can point to the same position. The contract has to resolve it once, even though the searches use different keys.

## What Changed on Mainnet?

The [December 19 migration](https://sai.fun/explore/tx/BB2F800CBB63802D40B17705DF50E13F3BFF8C026C8123C5E9955104C1524ECD) put conditional scheduling on Nibiru Mainnet. It took 55 calls to scan the existing trade history. The [final page](https://sai.fun/explore/tx/B1C84009457F5DB14EC87CB362089BA15B47B46A980034C2BA10BB8A21BA0171) held just 554 rows. Four days later the [liquidation upgrade](https://sai.fun/explore/tx/4E071CD7D5AFF3237A05139710F97291E54430B673E53AEA03C05F9204C44955) brought both searches into one scheduled sweep.

See [Automatic Liquidations on Sai](/blog/00-01-01-automatic-liquidations) for the first 17 observed closes and the limits of that evidence.
