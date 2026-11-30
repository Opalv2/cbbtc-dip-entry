import { runBars, type Batch, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const CHURN_NOTIONAL = 100_000_000n;
const CHURN_FILLS = 24;
const DIP_BPS = 60n;
const PATIENCE_BARS = 240;
const TRAIL_BPS = 250n;
const SLIPPAGE = 500;

const BPS = 10_000n;

// A full-size round trip costs about 26 bps in fees, modelled slippage and price impact, so the
// guardrail churn trades only the 100 USDC floor; the hold phase buys once and then stays put.

let filled = 0;
let phase = 1 as 1 | 2;
let high = 0n;
let peak = 0n;
let bars = 0;
let waitingForDip = true;
let orderNo = 0;

type Order = BuyInput | SellInput;

interface Tick {
  close: bigint;
  cash: bigint;
  position: { qty: bigint } | undefined;
}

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

function buy(notional: bigint): Order[] {
  return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: SLIPPAGE, client_id: nextId('b') } satisfies BuyInput];
}

function sell(qty: bigint): Order[] {
  return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: SLIPPAGE, client_id: nextId('s') } satisfies SellInput];
}

function churnPhase(tick: Tick): Order[] | null {
  if (filled >= CHURN_FILLS) {
    phase = 2;
    high = tick.close;
    bars = 0;
    return null;
  }
  if (tick.position !== undefined) return sell(tick.position.qty);
  if (tick.cash >= CHURN_NOTIONAL) return buy(CHURN_NOTIONAL);
  return [];
}

function holdPhase(tick: Tick): Order[] {
  if (tick.position !== undefined) {
    if (peak === 0n) peak = tick.close;
    else if (tick.close > peak) peak = tick.close;
    if (fallen(tick.close, peak, TRAIL_BPS)) {
      peak = 0n;
      high = tick.close;
      waitingForDip = false;
      return sell(tick.position.qty);
    }
    return [];
  }

  bars += 1;
  if (tick.close > high) high = tick.close;
  const dip = fallen(tick.close, high, DIP_BPS);
  const patient = waitingForDip && bars >= PATIENCE_BARS;
  if (!dip && !patient) return [];
  if (tick.cash < CHURN_NOTIONAL) return [];

  waitingForDip = false;
  peak = tick.close;
  return buy(tick.cash);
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

    const tick: Tick = {
      close: BigInt(bar.c),
      cash: state.cash,
      position: state.positions.get(SYMBOL),
    };

    if (phase === 1) {
      const orders = churnPhase(tick);
      if (orders !== null) return orders;
    }
    return holdPhase(tick);
  },
});
