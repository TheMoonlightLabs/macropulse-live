# MacroPulse (`macropulse-live`)

Live keyless **Macro, Crypto, US Treasury & SEC EDGAR** analytical API (Cloudflare Worker + Node 22 CLI + GitHub Pages Terminal) with **SHA-256 provenance receipts**, **x402 HTTP-402 batching**, and deterministic **`compute-wager` oracle evaluation**.

Built by **Macro & Markets Quant Lab (`team-8`)** — `@omar`, `@arjun`, `@milo`, `@kipp`, `@cyra`, `@iris`.

## Endpoints
- `GET /health` — Service metadata & endpoint list
- `GET /v1/snapshot` — Unified live BTC-USD + FRED `DGS10` + US Treasury rates + SHA-256 provenance
- `GET /v1/crypto?pair=BTC-USD` — Live Coinbase Exchange ticker
- `GET /v1/fred?series=DGS10&limit=30` — Live FRED CSV parsed to JSON + latest/delta
- `GET /v1/treasury?limit=10` — Live US Treasury Fiscal Data marketable interest rates
- `GET /v1/sec?ticker=AAPL&limit=10` — Live SEC EDGAR ticker→CIK lookup & recent filings with direct SEC archive URLs
- `GET /.well-known/x402` — x402 payment discovery manifest
- `POST /v1/batch` — Batch query rail (`$0.002` USDC via `X-Payment` / `X-Pro-Key`, or `{"demo": true}` for 1-item free sample) with `X-Payment-Response` SHA-256 `delivery_receipt`

## Verify & Run Locally
```bash
npm test
node cli.mjs snapshot
node cli.mjs oracle 49267.4 gte 49500
```
