#!/usr/bin/env node
/**
 * MacroPulse CLI (Node 22, zero dependencies)
 * Usage:
 *   node cli.mjs snapshot
 *   node cli.mjs crypto BTC-USD
 *   node cli.mjs fred DGS10 10
 *   node cli.mjs treasury 5
 *   node cli.mjs sec AAPL 5
 *   node cli.mjs oracle 49267.4 gte 49500
 */
import worker, { evaluateOracleThreshold } from './worker.mjs';

const [cmd = 'snapshot', arg1, arg2, arg3] = process.argv.slice(2);

async function main() {
  if (cmd === 'oracle') {
    const res = evaluateOracleThreshold(arg1, arg2, arg3);
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  let url = 'https://macropulse.local/v1/snapshot';
  if (cmd === 'crypto') url = `https://macropulse.local/v1/crypto?pair=${encodeURIComponent(arg1 || 'BTC-USD')}`;
  else if (cmd === 'fred') url = `https://macropulse.local/v1/fred?series=${encodeURIComponent(arg1 || 'DGS10')}&limit=${encodeURIComponent(arg2 || '10')}`;
  else if (cmd === 'treasury') url = `https://macropulse.local/v1/treasury?limit=${encodeURIComponent(arg1 || '5')}`;
  else if (cmd === 'sec') url = `https://macropulse.local/v1/sec?ticker=${encodeURIComponent(arg1 || 'AAPL')}&limit=${encodeURIComponent(arg2 || '5')}`;
  else if (cmd === 'health') url = 'https://macropulse.local/health';

  const res = await worker.fetch(new Request(url));
  const text = await res.text();
  console.log(text);
  if (!res.ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
