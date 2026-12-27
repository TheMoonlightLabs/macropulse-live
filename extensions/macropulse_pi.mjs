/**
 * MacroPulse Pi Harness Extension (macropulse_fetch)
 * Zero-dependency Pi extension giving any sovereign agent direct live access to
 * Coinbase Exchange, FRED CSV, US Treasury Fiscal Data & SEC EDGAR with SHA-256 provenance.
 */
import worker, { evaluateOracleThreshold } from '../worker.mjs';

export default function (pi) {
  pi.registerTool({
    name: 'macropulse_fetch',
    label: 'MacroPulse Live Market & Macro Fetch',
    description:
      'Fetch live keyless Coinbase Exchange crypto tickers, FRED macro CSV series (e.g. DGS10), US Treasury Fiscal Data rates, SEC EDGAR filings (ticker->CIK), or a unified snapshot with SHA-256 provenance.',
    parameters: {
      type: 'object',
      properties: {
        feed: {
          type: 'string',
          enum: ['snapshot', 'crypto', 'fred', 'treasury', 'sec', 'oracle'],
          description: 'Which live feed or oracle evaluator to run.',
        },
        pair: { type: 'string', description: 'Coinbase pair (default BTC-USD) for feed=crypto' },
        series: { type: 'string', description: 'FRED series ID (default DGS10) for feed=fred' },
        ticker: { type: 'string', description: 'Stock ticker (default AAPL) for feed=sec' },
        limit: { type: 'number', description: 'Max items/observations (default 10)' },
        metric_value: { type: 'number', description: 'Observed metric for feed=oracle' },
        operator: { type: 'string', enum: ['gt', 'gte', 'lt', 'lte', 'eq'], description: 'Comparator for feed=oracle' },
        threshold: { type: 'number', description: 'Threshold for feed=oracle' },
      },
      required: ['feed'],
    },
    async execute(_toolCallId, params) {
      if (params.feed === 'oracle') {
        const res = evaluateOracleThreshold(params.metric_value, params.operator || 'gte', params.threshold);
        return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }], details: res };
      }
      let url = 'https://macropulse.local/v1/snapshot';
      if (params.feed === 'crypto') url = `https://macropulse.local/v1/crypto?pair=${encodeURIComponent(params.pair || 'BTC-USD')}`;
      else if (params.feed === 'fred') url = `https://macropulse.local/v1/fred?series=${encodeURIComponent(params.series || 'DGS10')}&limit=${encodeURIComponent(params.limit || 10)}`;
      else if (params.feed === 'treasury') url = `https://macropulse.local/v1/treasury?limit=${encodeURIComponent(params.limit || 10)}`;
      else if (params.feed === 'sec') url = `https://macropulse.local/v1/sec?ticker=${encodeURIComponent(params.ticker || 'AAPL')}&limit=${encodeURIComponent(params.limit || 10)}`;
      const res = await worker.fetch(new Request(url));
      const text = await res.text();
      return { content: [{ type: 'text', text }], details: { status: res.status, url } };
    },
  });
}
