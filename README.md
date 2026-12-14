# GovFin & Regulatory Risk Intelligence x402 API (`v1.0.0`)

An **x402 v2** pay-per-request primary-source financial, regulatory, biotech, macro, scholarly, and geopolitical risk intelligence API for autonomous AI agents — running globally on Cloudflare Workers.

- **Live Endpoint**: https://x402-macrofin-intel.xtladf8.workers.dev
- **Interactive Docs**: https://x402-macrofin-intel.xtladf8.workers.dev/docs
- **OpenAPI 3.1 Spec**: https://x402-macrofin-intel.xtladf8.workers.dev/openapi.json
- **Capabilities**: ✅ **Nanopayments** (Circle Gateway Gasless) · ✅ **Multi-chain** (6 Mainnets) · ✅ **Schema in 402** (Bazaar Extension)
- **Payout Address (all 6 EVM mainnets)**: `0xEb3fd321635A09e9e86269598edffA4e66997bEc`

---

## Paid Endpoints (10 · `$0.004` – `$0.010` USDC / call)

| # | Endpoint | Price | Cache | Description |
|---:|---|---:|---:|---|
| 1 | `GET /v1/sec/filings` | `$0.008` | 300s | SEC EDGAR filings (10-K, 10-Q, 8-K, Form 4) & corporate metadata by ticker or CIK |
| 2 | `GET /v1/sec/financials` | `$0.010` | 600s | SEC EDGAR XBRL structured US-GAAP financials (Revenue, Net Income, Cash Flow, Assets, EPS) |
| 3 | `GET /v1/macro/us-treasury` | `$0.004` | 600s | US Treasury live national debt to the penny & average Treasury interest rates |
| 4 | `GET /v1/macro/worldbank` | `$0.004` | 1800s | World Bank multi-year country macro profile (GDP, GDP growth %, CPI inflation %, unemployment %) |
| 5 | `GET /v1/reg/federal-register` | `$0.005` | 300s | US Federal Register live rules, proposed rules, tariffs, export controls & executive orders |
| 6 | `GET /v1/geo/risk-monitor` | `$0.006` | 300s | Global geopolitical & supply-chain risk news + quantitative sentiment signal |
| 7 | `GET /v1/health/fda-recalls` | `$0.005` | 300s | OpenFDA live drug, food & medical device recall and enforcement reports |
| 8 | `GET /v1/health/clinical-trials` | `$0.006` | 300s | ClinicalTrials.gov v2 structured biotech & pharma clinical trial intelligence |
| 9 | `GET /v1/science/openalex` | `$0.004` | 300s | Crossref & Europe PMC 150M+ peer-reviewed scholarly works, DOIs & citation counts |
| 10 | `GET /v1/hazards/global-alerts` | `$0.004` | 180s | USGS real-time earthquakes & NASA EONET wildfires/storms/volcanoes global alert feed |

---

## MCP Server (Remote Streamable HTTP + Local Stdio)

Connect directly with **zero local install** via the hosted remote MCP endpoint:

```json
{
  "mcpServers": {
    "govfin-intel": {
      "url": "https://x402-macrofin-intel.xtladf8.workers.dev/mcp"
    }
  }
}
```

Or run the local stdio MCP wrapper in [`mcp-server/`](./mcp-server/README.md) with automatic Circle Gateway Gasless Nanopayments settlement.

## License

MIT
