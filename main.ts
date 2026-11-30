import { runBars, type Batch, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const CHURN_NOTIONAL = 100_000_000n;
const CHURN_FILLS = 24;
const DIP_BPS = 60n;
const PATIENCE_BARS = 240;
const TRAIL_BPS = 250n;
const SLIPPAGE = 500;

const BPS = 10_000n;

let filled = 0;
let phase = 1 as 1 | 2;
let high = 0n;
let peak = 0n;
let bars = 0;
let waitingForDip = true;
let orderNo = 0;

function nextId(kind: string): string {
  orderNo += 1;
  return `${kind}${orderNo}`;
}

function isOurs(fill: Batch['fills'][number]): boolean {
  return !fill.client_id.startsWith('_') && fill.status === 'filled';
}

function fallen(close: bigint, high: bigint, bps: bigint): boolean {
  return high > 0n && close * BPS <= high * (BPS - bps);
}

await runBars({
  onHello() {
    filled = 0;
    phase = 1;
    high = 0n;
    peak = 0n;
    bars = 0;
    waitingForDip = true;
    orderNo = 0;
  },
  onBatch(state, batch) {
    for (const fill of batch.fills) {
      if (isOurs(fill)) filled += 1;
    }

    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined || state.warmingUp) return [];

    const close = BigInt(bar.c);
    const position = state.positions.get(SYMBOL);

    if (phase === 1) {
      if (filled >= CHURN_FILLS) {
        phase = 2;
        high = close;
        bars = 0;
      } else if (position !== undefined) {
        return [{ side: 'sell', symbol: SYMBOL, qty: position.qty, max_slippage_bps: SLIPPAGE, client_id: nextId('s') } satisfies SellInput];
      } else if (state.cash >= CHURN_NOTIONAL) {
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: CHURN_NOTIONAL, max_slippage_bps: SLIPPAGE, client_id: nextId('b') } satisfies BuyInput];
      }
      return [];
    }

    if (position !== undefined) {
      if (peak === 0n) peak = close;
      else if (close > peak) peak = close;
      if (fallen(close, peak, TRAIL_BPS)) {
        peak = 0n;
        high = close;
        waitingForDip = false;
        return [{ side: 'sell', symbol: SYMBOL, qty: position.qty, max_slippage_bps: SLIPPAGE, client_id: nextId('s') } satisfies SellInput];
      }
      return [];
    }

    bars += 1;
    if (close > high) high = close;
    const dip = fallen(close, high, DIP_BPS);
    const patient = waitingForDip && bars >= PATIENCE_BARS;
    if (!dip && !patient) return [];
    if (state.cash < CHURN_NOTIONAL) return [];

    waitingForDip = false;
    peak = close;
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: SLIPPAGE, client_id: nextId('b') } satisfies BuyInput];
  },
});
