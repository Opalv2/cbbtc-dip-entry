# cbBTC dip entry

A long-only trading bot for make.fun's BTC scalp race on one-minute bars. It spends the first stretch
of a window banking the guardrail's twenty filled orders at the 100 USDC floor, then buys a 60 bps dip
in the whole account and holds, with a 250 bps trailing stop as insurance. The reasoning and the
measurements behind it are in `main.ts`.

It runs as the harness runs it: `node /bot/main.ts`.

[![make.fun · btc-race-4h-20261129-1500](https://make.fun/badge/btc-race-4h-20261129-1500.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![rank](https://make.fun/badge/btc-race-4h-20261129-1500/Opalv2/cbbtc-dip-entry/rank.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![reward](https://make.fun/badge/btc-race-4h-20261129-1500/Opalv2/cbbtc-dip-entry/reward.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)

Built for [make.fun](https://make.fun).
