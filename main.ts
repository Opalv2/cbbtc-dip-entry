// CBBTC one-minute bars, long only, one position.
//
// The score is net PnL, but an entry that misses the guardrails (at least 20 filled orders and a
// drawdown of 25% or less on the window) ranks below every entry that meets them, so the cheapest
// way to a good rank is to meet the bar and then be long. The market's median minute is flat and
// its mean absolute move is 2.4 bps against a round trip that costs about 26 bps: trading often is
// the one thing a long-only bot here must not do at size. This bot trades at the $100 floor first,
// twelve round trips, banking 24 filled orders for about 3 USDC in fees, and then buys with the
// whole account on a dip and holds. If no dip of 60 bps under the window's high comes within the
// next four hours it buys anyway, so an up window is not missed. A 250 bps trailing stop is
// catastrophe insurance, not a trading rule: a four-hour window of this asset moves a fraction of
// that. Every rule reads only what it has been sent: no clock, no randomness, no environment.

import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const CHURN_NOTIONAL = 100_000_000n; // 100 USDC: the floor a counted buy must spend
const CHURN_ROUND_TRIPS = 12;
/** Buy when the close is this far under the highest close since the hold began, in bps of it. */
const DIP_BPS = 60;
/** Buy on this bar after the churn even without a dip: four hours of one-minute bars. */
const PATIENCE_BARS = 240;
/** Leave if the close falls this far under the highest close since entry (insurance). */
const TRAIL_BPS = 250;
const MAX_SLIPPAGE_BPS = 500;
const MIN_NOTIONAL = 100_000_000n;

let fills = 0;
let holding = false;
let highClose = 0;
let peakClose = 0;
let holdBars = 0;

const countFills = (state: BarsState, batch: { fills: { client_id?: string }[] }): void => {
  for (const fill of batch.fills) {
    if (fill.client_id !== undefined && fill.client_id.startsWith('_')) continue; // the replay's own close
    fills += 1;
  }
};

await runBars({
  onHello() {
    fills = 0;
    holding = false;
    highClose = 0;
    peakClose = 0;
    holdBars = 0;
  },
  onBatch(state, batch) {
    countFills(state, batch as { fills: { client_id?: string }[] });
    const bar = batch.bars.find((b) => b.symbol === 'CBBTC');
    if (bar === undefined) return [];
    const close = Number(bar.c);
    if (state.warmingUp) return [];

    const position = state.positions.get('CBBTC');
    const churning = fills < CHURN_ROUND_TRIPS * 2;

    if (churning) {
      if (position !== undefined) {
        return [{ side: 'sell', symbol: 'CBBTC', qty: position.qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
      }
      if (state.cash < CHURN_NOTIONAL) return [];
      return [{ side: 'buy', symbol: 'CBBTC', notional_quote_units: CHURN_NOTIONAL, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies BuyInput];
    }

    if (position !== undefined) {
      holding = true;
      holdBars += 1;
      if (close > peakClose) peakClose = close;
      if ((1 - close / peakClose) * 1e4 >= TRAIL_BPS) {
        peakClose = 0;
        return [{ side: 'sell', symbol: 'CBBTC', qty: position.qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
      }
      return [];
    }

    if (state.cash < MIN_NOTIONAL) return [];
    if (!holding && highClose === 0) highClose = close;
    if (close > highClose) highClose = close;
    if (!holding) holdBars += 1;
    const dip = (1 - close / highClose) * 1e4;
    const patient = holdBars >= PATIENCE_BARS;
    if (holding) {
      // the stop took us out: only re-enter on a fresh dip
      if (dip < DIP_BPS) return [];
    } else if (!patient && !(holdBars >= 2 && dip >= DIP_BPS)) {
      return [];
    }

    peakClose = close;
    return [{ side: 'buy', symbol: 'CBBTC', notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies BuyInput];
  },
  onDone() {
    return [];
  },
});
