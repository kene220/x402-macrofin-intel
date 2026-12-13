import { declareDiscoveryExtension } from "@x402/extensions/bazaar";

export interface PaidEndpointSpec {
  method: "GET" | "POST";
  path: string;
  price: string;
  cacheTtlSec: number;
  description: string;
  bazaarExtensions: Record<string, unknown>;
}

export const PAID_ENDPOINT_CATALOG: PaidEndpointSpec[] = [
  {
    method: "GET",
    path: "/v1/sec/filings",
    price: "$0.008",
    cacheTtlSec: 300,
    description: "SEC EDGAR company filings (10-K, 10-Q, 8-K, Form 4) & corporate metadata by ticker or CIK",
    bazaarExtensions: declareDiscoveryExtension({
      input: { ticker: "AAPL", form: "10-K", limit: 5 },
      inputSchema: {
        type: "object",
        required: ["ticker"],
        properties: {
          ticker: { type: "string", description: "US stock ticker or CIK (e.g. AAPL, NVDA, MSFT, TSLA)" },
          form: { type: "string", description: "Optional SEC form filter (e.g. 10-K, 10-Q, 8-K, 4)" },
          limit: { type: "integer", minimum: 1, maximum: 30, description: "Max filings (1-30)" },
        },
      },
      output: {
        example: {
          source: "sec-edgar-submissions",
          ticker: "AAPL",
          cik: "0000320193",
          companyName: "Apple Inc.",
          count: 1,
          filings: [{ form: "10-K", filingDate: "2025-11-01", accessionNumber: "0000320193-25-000079" }],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "ticker", "cik", "companyName", "count", "filings", "fetchedAt"],
          properties: {
            source: { type: "string" },
            ticker: { type: "string" },
            cik: { type: "string" },
            companyName: { type: "string" },
            count: { type: "integer" },
            filings: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/sec/financials",
    price: "$0.010",
    cacheTtlSec: 600,
    description: "SEC EDGAR XBRL structured financials: Revenue, Net Income, Operating Cash Flow, Assets, Cash & Diluted EPS",
    bazaarExtensions: declareDiscoveryExtension({
      input: { ticker: "NVDA" },
      inputSchema: {
        type: "object",
        required: ["ticker"],
        properties: {
          ticker: { type: "string", description: "US public company ticker or CIK (e.g. NVDA, AAPL, MSFT)" },
        },
      },
      output: {
        example: {
          source: "sec-edgar-xbrl-companyfacts",
          ticker: "NVDA",
          cik: "0001045810",
          entityName: "NVIDIA CORP",
          metrics: { revenue: { tag: "Revenues", unit: "USD", periods: [] } },
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "ticker", "cik", "entityName", "metrics", "fetchedAt"],
          properties: {
            source: { type: "string" },
            ticker: { type: "string" },
            cik: { type: "string" },
            entityName: { type: "string" },
            metrics: { type: "object" },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/macro/us-treasury",
    price: "$0.004",
    cacheTtlSec: 600,
    description: "US Treasury Fiscal Data: live US national debt to the penny & average Treasury interest rates (Bills/Notes/Bonds/TIPS)",
    bazaarExtensions: declareDiscoveryExtension({
      input: { limit: 5 },
      inputSchema: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 20, description: "Number of recent daily debt records (1-20)" },
        },
      },
      output: {
        example: {
          source: "us-treasury-fiscal-data",
          latestDebtDate: "2026-12-11",
          latestTotalDebtTrillionsUsd: 38.2,
          debtHistory: [],
          treasuryAvgInterestRates: [],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "latestDebtDate", "debtHistory", "treasuryAvgInterestRates", "fetchedAt"],
          properties: {
            source: { type: "string" },
            latestDebtDate: { type: ["string", "null"] },
            debtHistory: { type: "array", items: { type: "object" } },
            treasuryAvgInterestRates: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/macro/worldbank",
    price: "$0.004",
    cacheTtlSec: 1800,
    description: "World Bank multi-year country macro indicators: GDP, GDP growth %, CPI inflation % & unemployment %",
    bazaarExtensions: declareDiscoveryExtension({
      input: { country: "USA", years: 5 },
      inputSchema: {
        type: "object",
        required: ["country"],
        properties: {
          country: { type: "string", description: "ISO-2 or ISO-3 country code (e.g. USA, CHN, JPN, DEU, IND)" },
          years: { type: "integer", minimum: 1, maximum: 10, description: "Recent years to return (1-10)" },
        },
      },
      output: {
        example: {
          source: "worldbank-v2-api",
          countryCode: "USA",
          countryName: "United States",
          indicators: { gdpCurrentUsd: [], gdpGrowthAnnualPct: [] },
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "countryCode", "countryName", "indicators", "fetchedAt"],
          properties: {
            source: { type: "string" },
            countryCode: { type: "string" },
            countryName: { type: "string" },
            indicators: { type: "object" },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/reg/federal-register",
    price: "$0.005",
    cacheTtlSec: 300,
    description: "US Federal Register live rules, proposed rules, tariffs, export controls & presidential executive orders",
    bazaarExtensions: declareDiscoveryExtension({
      input: { query: "semiconductor", type: "RULE", limit: 5 },
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Regulatory search query (e.g. tariff, AI, semiconductor, FDA)" },
          type: { type: "string", enum: ["RULE", "PRORULE", "NOTICE", "PRESDOCU"], description: "Document type filter" },
          limit: { type: "integer", minimum: 1, maximum: 25, description: "Max documents (1-25)" },
        },
      },
      output: {
        example: {
          source: "us-federal-register-v1",
          query: "semiconductor",
          count: 1,
          documents: [{ documentNumber: "2026-00001", type: "RULE", title: "Export Control Update" }],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "count", "documents", "fetchedAt"],
          properties: {
            source: { type: "string" },
            count: { type: "integer" },
            documents: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/geo/risk-monitor",
    price: "$0.006",
    cacheTtlSec: 300,
    description: "Global geopolitical & supply-chain risk news intelligence with quantitative risk sentiment signal",
    bazaarExtensions: declareDiscoveryExtension({
      input: { query: "semiconductor tariffs", timespan: "7d", limit: 8 },
      inputSchema: {
        type: "object",
        required: ["query"],
        properties: {
          query: { type: "string", description: "Geopolitical or supply-chain topic (e.g. 'Red Sea shipping', 'tariffs')" },
          timespan: { type: "string", enum: ["24h", "3d", "7d", "14d", "30d"], description: "Lookback window" },
          limit: { type: "integer", minimum: 1, maximum: 25, description: "Max articles (1-25)" },
        },
      },
      output: {
        example: {
          source: "gdelt-v2-doc-api",
          query: "semiconductor tariffs",
          timespan: "7d",
          averageTone: -2.4,
          sentimentSignal: "mild-negative",
          count: 1,
          articles: [{ title: "Trade policy update", domain: "reuters.com" }],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "query", "timespan", "sentimentSignal", "count", "articles", "fetchedAt"],
          properties: {
            source: { type: "string" },
            query: { type: "string" },
            timespan: { type: "string" },
            sentimentSignal: { type: "string" },
            count: { type: "integer" },
            articles: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/health/fda-recalls",
    price: "$0.005",
    cacheTtlSec: 300,
    description: "OpenFDA live drug, food & medical device recall and enforcement reports with severity class",
    bazaarExtensions: declareDiscoveryExtension({
      input: { category: "drug", limit: 5 },
      inputSchema: {
        type: "object",
        properties: {
          category: { type: "string", enum: ["drug", "food", "device"], description: "FDA enforcement category" },
          query: { type: "string", description: "Optional product, firm, or recall reason keyword" },
          limit: { type: "integer", minimum: 1, maximum: 25, description: "Max recalls (1-25)" },
        },
      },
      output: {
        example: {
          source: "openfda-enforcement-api",
          category: "drug",
          count: 1,
          recalls: [{ recallNumber: "D-0001-2026", classification: "Class II", recallingFirm: "Pharma Inc." }],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "category", "count", "recalls", "fetchedAt"],
          properties: {
            source: { type: "string" },
            category: { type: "string" },
            count: { type: "integer" },
            recalls: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/health/clinical-trials",
    price: "$0.006",
    cacheTtlSec: 300,
    description: "ClinicalTrials.gov v2 biotech & pharma clinical trial intelligence (Phase, Status, Enrollment, Sponsor)",
    bazaarExtensions: declareDiscoveryExtension({
      input: { condition: "diabetes", status: "RECRUITING", limit: 5 },
      inputSchema: {
        type: "object",
        properties: {
          condition: { type: "string", description: "Disease or medical condition (e.g. diabetes, lung cancer)" },
          intervention: { type: "string", description: "Drug or therapy name (e.g. semaglutide, pembrolizumab)" },
          status: { type: "string", description: "Optional status filter (RECRUITING, COMPLETED, ACTIVE_NOT_RECRUITING)" },
          limit: { type: "integer", minimum: 1, maximum: 20, description: "Max studies (1-20)" },
        },
      },
      output: {
        example: {
          source: "clinicaltrials-gov-v2",
          condition: "diabetes",
          count: 1,
          studies: [{ nctId: "NCT00000001", status: "RECRUITING", phases: ["PHASE3"] }],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "count", "studies", "fetchedAt"],
          properties: {
            source: { type: "string" },
            count: { type: "integer" },
            studies: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/science/openalex",
    price: "$0.004",
    cacheTtlSec: 300,
    description: "Crossref & Europe PMC 150M+ peer-reviewed scholarly works search with DOIs, venues & citation counts",
    bazaarExtensions: declareDiscoveryExtension({
      input: { query: "autonomous agents", sort: "cited_by_count:desc", limit: 5 },
      inputSchema: {
        type: "object",
        required: ["query"],
        properties: {
          query: { type: "string", description: "Scholarly research query (e.g. 'solid state battery', 'LLM agents')" },
          sort: {
            type: "string",
            enum: ["relevance_score:desc", "cited_by_count:desc", "publication_date:desc"],
            description: "Sort order",
          },
          limit: { type: "integer", minimum: 1, maximum: 20, description: "Max works (1-20)" },
        },
      },
      output: {
        example: {
          source: "openalex-works-api",
          query: "autonomous agents",
          count: 1,
          works: [{ title: "Autonomous LLM Agents", citedByCount: 1200, isOpenAccess: true }],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "query", "count", "works", "fetchedAt"],
          properties: {
            source: { type: "string" },
            query: { type: "string" },
            count: { type: "integer" },
            works: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/hazards/global-alerts",
    price: "$0.004",
    cacheTtlSec: 180,
    description: "USGS real-time earthquakes & NASA EONET wildfires/storms/volcanoes global supply-chain & risk alert feed",
    bazaarExtensions: declareDiscoveryExtension({
      input: { minMagnitude: 4.5, limit: 8 },
      inputSchema: {
        type: "object",
        properties: {
          minMagnitude: { type: "number", minimum: 2.5, maximum: 8.5, description: "Minimum earthquake magnitude (2.5-8.5)" },
          limit: { type: "integer", minimum: 1, maximum: 25, description: "Max items per feed (1-25)" },
        },
      },
      output: {
        example: {
          source: "usgs-earthquake-nasa-eonet",
          minMagnitude: 4.5,
          earthquakeCount: 1,
          activeEventCount: 1,
          earthquakes: [{ magnitude: 5.2, place: "Pacific Ring" }],
          activeNaturalEvents: [{ title: "Tropical Cyclone", categories: ["Severe Storms"] }],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "earthquakeCount", "activeEventCount", "earthquakes", "activeNaturalEvents", "fetchedAt"],
          properties: {
            source: { type: "string" },
            earthquakeCount: { type: "integer" },
            activeEventCount: { type: "integer" },
            earthquakes: { type: "array", items: { type: "object" } },
            activeNaturalEvents: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
];

const PAYMENT_REQUIRED_RESPONSE = {
  description:
    "x402 v2 Payment Required — Base64 PAYMENT-REQUIRED header supporting gasless Circle Gateway Nanopayments (Arc, Polygon, Optimism, Avalanche) and standard on-chain USDC (Base, Arbitrum), with embedded Bazaar input/output JSON schemas",
  headers: {
    "PAYMENT-REQUIRED": {
      description: "Base64-encoded x402 v2 payment challenge payload with embedded discovery schema",
      schema: { type: "string" },
    },
  },
};

export function buildOpenApiSpec(
  baseUrl: string,
  allNetworks: string[],
  gatewayNetworks: string[]
) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    openapi: "3.1.0",
    info: {
      title: "GovFin & Regulatory Risk Intelligence x402 API",
      version: "1.0.0",
      description:
        "Pay-per-call x402 v2 multi-chain USDC & Circle Gateway Gasless Nanopayments API delivering authoritative government, financial, regulatory, biotech, scholarly, and geopolitical risk data. Covers SEC EDGAR filings & XBRL financials, US Treasury debt & interest rates, World Bank macro indicators, US Federal Register rules & tariffs, global geopolitical risk news & sentiment, OpenFDA recalls, ClinicalTrials.gov v2 studies, Crossref/Europe PMC scholarly citations, and USGS/NASA natural hazard alerts.",
      "x-guidance":
        "Returns authoritative SEC EDGAR company filings and XBRL financials, US Treasury fiscal & World Bank macro series, Federal Register rules/tariffs/executive orders, global geopolitical risk news & tone, OpenFDA recalls, ClinicalTrials.gov biotech trials, Crossref/Europe PMC scholarly citations, and USGS/NASA global disaster feeds. Call when an agent needs primary-source financial, compliance, biotech, macro, or supply-chain risk intelligence. Priced $0.004-$0.010 USDC via gasless Circle Gateway Nanopayments (Arc, Polygon, Optimism, Avalanche) or standard x402 on-chain USDC (Base, Arbitrum).",
      contact: {
        email: "xtladf8@gmail.com",
      },
    },
    externalDocs: {
      description: "API Documentation, Multi-Chain x402 & Circle Nanopayments Usage Guide",
      url: `${cleanBase}/docs`,
    },
    servers: [{ url: cleanBase }],
    "x-x402": {
      protocol: "x402",
      version: 2,
      asset: "USDC",
      networks: allNetworks,
      nanopayments: {
        provider: "Circle Gateway",
        gasless: true,
        networks: gatewayNetworks,
      },
    },
    paths: {
      "/health": {
        get: {
          operationId: "healthCheck",
          summary: "Free health and readiness probe",
          security: [],
          responses: {
            "200": {
              description: "Service healthy",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["status", "protocol", "version", "networks", "nanopayments", "timestamp"],
                    properties: {
                      status: { type: "string", example: "ok" },
                      protocol: { type: "string", example: "x402" },
                      version: { type: "string", example: "1.0.0" },
                      networks: { type: "array", items: { type: "string" } },
                      nanopayments: { type: "boolean", example: true },
                      timestamp: { type: "string", format: "date-time" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/v1/sec/filings": {
        get: {
          operationId: "getSecFilings",
          summary: "SEC EDGAR company filings (10-K, 10-Q, 8-K, Form 4) & corporate metadata",
          "x-payment": { protocol: "x402", price: "$0.008", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "ticker", in: "query", required: true, description: "US stock ticker or CIK (e.g. AAPL, NVDA, MSFT)", schema: { type: "string", example: "AAPL" } },
            { name: "form", in: "query", required: false, description: "Optional SEC form type filter (10-K, 10-Q, 8-K, 4)", schema: { type: "string", example: "10-K" } },
            { name: "limit", in: "query", required: false, description: "Max filings (1-30)", schema: { type: "integer", minimum: 1, maximum: 30, default: 12 } },
          ],
          responses: { "200": { description: "Structured SEC EDGAR filings JSON" }, "400": { description: "Invalid ticker or CIK" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
      "/v1/sec/financials": {
        get: {
          operationId: "getSecFinancials",
          summary: "SEC EDGAR XBRL structured financials (Revenue, Net Income, Cash Flow, Assets, EPS)",
          "x-payment": { protocol: "x402", price: "$0.010", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "ticker", in: "query", required: true, description: "US public company ticker or CIK (e.g. NVDA, AAPL)", schema: { type: "string", example: "NVDA" } },
          ],
          responses: { "200": { description: "Structured XBRL US-GAAP financial series JSON" }, "400": { description: "Invalid ticker or CIK" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
      "/v1/macro/us-treasury": {
        get: {
          operationId: "getUsTreasuryMacro",
          summary: "US Treasury live national debt to the penny & average interest rates",
          "x-payment": { protocol: "x402", price: "$0.004", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "limit", in: "query", required: false, description: "Number of recent daily records (1-20)", schema: { type: "integer", minimum: 1, maximum: 20, default: 5 } },
          ],
          responses: { "200": { description: "US Treasury debt & interest rate series JSON" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
      "/v1/macro/worldbank": {
        get: {
          operationId: "getWorldBankMacro",
          summary: "World Bank multi-year country macro indicators (GDP, Growth, CPI Inflation, Unemployment)",
          "x-payment": { protocol: "x402", price: "$0.004", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "country", in: "query", required: true, description: "ISO-2 or ISO-3 country code (USA, CHN, JPN, DEU, IND)", schema: { type: "string", example: "USA" } },
            { name: "years", in: "query", required: false, description: "Recent years (1-10)", schema: { type: "integer", minimum: 1, maximum: 10, default: 5 } },
          ],
          responses: { "200": { description: "World Bank macro indicator time series JSON" }, "400": { description: "Invalid country code" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
      "/v1/reg/federal-register": {
        get: {
          operationId: "getFederalRegister",
          summary: "US Federal Register live rules, proposed rules, tariffs & executive orders",
          "x-payment": { protocol: "x402", price: "$0.005", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "query", in: "query", required: false, description: "Search term (e.g. tariff, semiconductor, AI)", schema: { type: "string", example: "semiconductor" } },
            { name: "type", in: "query", required: false, description: "Document type: RULE, PRORULE, NOTICE, PRESDOCU", schema: { type: "string", enum: ["RULE", "PRORULE", "NOTICE", "PRESDOCU"] } },
            { name: "limit", in: "query", required: false, description: "Max documents (1-25)", schema: { type: "integer", minimum: 1, maximum: 25, default: 10 } },
          ],
          responses: { "200": { description: "Federal Register regulatory documents JSON" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
      "/v1/geo/risk-monitor": {
        get: {
          operationId: "getGdeltRiskMonitor",
          summary: "GDELT global geopolitical & supply-chain news + sentiment tone monitor",
          "x-payment": { protocol: "x402", price: "$0.006", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "query", in: "query", required: true, description: "Geopolitical or supply-chain query (e.g. 'semiconductor tariffs')", schema: { type: "string", example: "semiconductor tariffs" } },
            { name: "timespan", in: "query", required: false, description: "Lookback window (24h, 3d, 7d, 14d, 30d)", schema: { type: "string", enum: ["24h", "3d", "7d", "14d", "30d"], default: "7d" } },
            { name: "limit", in: "query", required: false, description: "Max articles (1-25)", schema: { type: "integer", minimum: 1, maximum: 25, default: 10 } },
          ],
          responses: { "200": { description: "Geopolitical news & quantitative tone signal JSON" }, "400": { description: "Missing or invalid query" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
      "/v1/health/fda-recalls": {
        get: {
          operationId: "getOpenFdaRecalls",
          summary: "OpenFDA live drug, food & medical device recall and enforcement feed",
          "x-payment": { protocol: "x402", price: "$0.005", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "category", in: "query", required: false, description: "Category: drug, food, or device", schema: { type: "string", enum: ["drug", "food", "device"], default: "drug" } },
            { name: "query", in: "query", required: false, description: "Optional keyword filter (firm, product, reason)", schema: { type: "string" } },
            { name: "limit", in: "query", required: false, description: "Max recalls (1-25)", schema: { type: "integer", minimum: 1, maximum: 25, default: 8 } },
          ],
          responses: { "200": { description: "OpenFDA enforcement & recall records JSON" }, "400": { description: "Invalid category" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
      "/v1/health/clinical-trials": {
        get: {
          operationId: "getClinicalTrials",
          summary: "ClinicalTrials.gov v2 biotech & pharma trial intelligence",
          "x-payment": { protocol: "x402", price: "$0.006", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "condition", in: "query", required: false, description: "Medical condition (e.g. diabetes, oncology)", schema: { type: "string", example: "diabetes" } },
            { name: "intervention", in: "query", required: false, description: "Drug or therapy (e.g. semaglutide)", schema: { type: "string" } },
            { name: "status", in: "query", required: false, description: "Overall status (RECRUITING, COMPLETED)", schema: { type: "string" } },
            { name: "limit", in: "query", required: false, description: "Max studies (1-20)", schema: { type: "integer", minimum: 1, maximum: 20, default: 8 } },
          ],
          responses: { "200": { description: "Structured clinical trials JSON" }, "400": { description: "Missing condition and intervention" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
      "/v1/science/openalex": {
        get: {
          operationId: "getOpenAlexWorks",
          summary: "OpenAlex 250M+ peer-reviewed scholarly works, citations & open-access PDFs",
          "x-payment": { protocol: "x402", price: "$0.004", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "query", in: "query", required: true, description: "Research search query (e.g. 'autonomous agents')", schema: { type: "string", example: "autonomous agents" } },
            { name: "sort", in: "query", required: false, description: "Sort order", schema: { type: "string", enum: ["relevance_score:desc", "cited_by_count:desc", "publication_date:desc"], default: "relevance_score:desc" } },
            { name: "limit", in: "query", required: false, description: "Max works (1-20)", schema: { type: "integer", minimum: 1, maximum: 20, default: 8 } },
          ],
          responses: { "200": { description: "Structured OpenAlex scholarly works JSON" }, "400": { description: "Missing query" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
      "/v1/hazards/global-alerts": {
        get: {
          operationId: "getGlobalHazardAlerts",
          summary: "USGS real-time earthquakes & NASA EONET wildfires/storms/volcanoes feed",
          "x-payment": { protocol: "x402", price: "$0.004", currency: "USDC", networks: allNetworks },
          parameters: [
            { name: "minMagnitude", in: "query", required: false, description: "Minimum earthquake magnitude (2.5-8.5)", schema: { type: "number", minimum: 2.5, maximum: 8.5, default: 4.5 } },
            { name: "limit", in: "query", required: false, description: "Max items per feed (1-25)", schema: { type: "integer", minimum: 1, maximum: 25, default: 10 } },
          ],
          responses: { "200": { description: "Global earthquakes & active natural events JSON" }, "402": PAYMENT_REQUIRED_RESPONSE },
        },
      },
    },
  };
}

export function buildX402ScanDiscovery(baseUrl: string) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    version: 1,
    resources: PAID_ENDPOINT_CATALOG.map((ep) => `${cleanBase}${ep.path}`),
  };
}

export function buildX402Manifest(
  baseUrl: string,
  allNetworks: string[],
  gatewayNetworks: string[],
  onchainNetworks: string[],
  payTo: string
) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    protocol: "x402",
    version: 2,
    name: "GovFin & Regulatory Risk Intelligence x402 API",
    description:
      "Multi-chain x402 v2 & Circle Gateway Gasless Nanopayments API for SEC EDGAR filings & XBRL financials, US Treasury & World Bank macro, Federal Register regulations, global geopolitical risk news & sentiment, OpenFDA recalls, ClinicalTrials.gov, Crossref/Europe PMC citations, and USGS/NASA natural hazard alerts.",
    contact: "xtladf8@gmail.com",
    docsUrl: `${cleanBase}/docs`,
    openapiUrl: `${cleanBase}/openapi.json`,
    llmsUrl: `${cleanBase}/llms.txt`,
    agentCardUrl: `${cleanBase}/.well-known/agent-card.json`,
    payTo,
    asset: "USDC",
    networks: allNetworks,
    capabilities: {
      nanopayments: {
        supported: true,
        provider: "Circle Gateway",
        gasless: true,
        networks: gatewayNetworks,
      },
      onchainExact: {
        supported: true,
        facilitator: "https://facilitator.payai.network",
        networks: onchainNetworks,
      },
      schemaIn402: true,
      multiChain: allNetworks.length >= 2,
    },
    endpoints: PAID_ENDPOINT_CATALOG.map((ep) => ({
      method: ep.method,
      url: `${cleanBase}${ep.path}`,
      price: ep.price,
      currency: "USDC",
      cacheTtlSec: ep.cacheTtlSec,
      description: ep.description,
    })),
  };
}

export function buildAgentCard(baseUrl: string, allNetworks: string[]) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    name: "GovFin & Regulatory Risk Intelligence x402 API",
    description:
      "Authoritative primary-source SEC EDGAR, US Treasury, World Bank, Federal Register, global geopolitical risk, OpenFDA, ClinicalTrials.gov, Crossref/Europe PMC & USGS/NASA hazard intelligence over x402 v2.",
    url: cleanBase,
    version: "1.0.0",
    documentationUrl: `${cleanBase}/docs`,
    provider: {
      organization: "Claud Agent Services",
      url: cleanBase,
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
    },
    defaultInputModes: ["application/json"],
    defaultOutputModes: ["application/json"],
    authentication: {
      schemes: ["x402"],
      credentials: "Pay-per-request USDC via x402 v2 (Circle Gateway Nanopayments or on-chain Base/Arbitrum)",
    },
    "x-x402": {
      version: 2,
      networks: allNetworks,
      nanopayments: true,
      schemaIn402: true,
    },
    skills: PAID_ENDPOINT_CATALOG.map((ep) => ({
      id: ep.path.replace(/^\/v1\//, "").replace(/\//g, "-"),
      name: `${ep.method} ${ep.path}`,
      description: `${ep.description} (${ep.price} USDC)`,
      tags: ["x402", "usdc", "nanopayments", "regulatory-intel", "sec-edgar"],
    })),
  };
}

export function buildLlmsTxt(baseUrl: string, allNetworks: string[], gatewayNetworks: string[]) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return [
    "# GovFin & Regulatory Risk Intelligence x402 API",
    "",
    "> Authoritative primary-source SEC EDGAR, macro, regulatory, geopolitical risk, FDA, clinical trials, scholarly citation & hazard alert API over x402 v2.",
    "",
    `- Base URL: ${cleanBase}`,
    `- OpenAPI 3.1: ${cleanBase}/openapi.json`,
    `- Docs: ${cleanBase}/docs`,
    `- x402 Discovery: ${cleanBase}/.well-known/x402`,
    `- Networks (${allNetworks.length}): ${allNetworks.join(", ")}`,
    `- Circle Gateway Gasless Nanopayments: ${gatewayNetworks.join(", ")}`,
    "",
    "## Paid Endpoints (USDC per request)",
    ...PAID_ENDPOINT_CATALOG.map(
      (ep) => `- ${ep.method} ${cleanBase}${ep.path} (${ep.price} USDC): ${ep.description}`
    ),
  ].join("\n");
}

export function buildDocsHtml(baseUrl: string, allNetworks: string[], gatewayNetworks: string[]) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const rows = PAID_ENDPOINT_CATALOG.map(
    (ep) => `<tr>
      <td><code>${ep.method}</code></td>
      <td><code>${ep.path}</code></td>
      <td><strong>${ep.price}</strong></td>
      <td>${ep.cacheTtlSec}s</td>
      <td>${ep.description}</td>
    </tr>`
  ).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GovFin & Regulatory Risk Intelligence x402 API</title>
  <link rel="icon" href="/favicon.ico" />
  <style>
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:980px;margin:2rem auto;padding:0 1.25rem;color:#0f172a;line-height:1.6}
    h1{margin-bottom:.25rem}
    .badges{display:flex;gap:.5rem;flex-wrap:wrap;margin:.75rem 0 1.5rem}
    .badge{background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;padding:.2rem .6rem;border-radius:999px;font-size:.82rem;font-weight:600}
    table{width:100%;border-collapse:collapse;margin:1rem 0;font-size:.92rem}
    th,td{border:1px solid #e2e8f0;padding:.55rem .7rem;text-align:left}
    th{background:#f8fafc}
    code{background:#f1f5f9;padding:.12rem .32rem;border-radius:4px;font-size:.86em}
    pre{background:#0f172a;color:#e2e8f0;padding:1rem;border-radius:8px;overflow:auto;font-size:.85rem}
  </style>
</head>
<body>
  <h1>GovFin &amp; Regulatory Risk Intelligence x402 API</h1>
  <p>Authoritative primary-source financial, regulatory, biotech, macro, and geopolitical risk data for autonomous AI agents over <strong>x402 v2</strong>. Zero API keys, zero subscriptions.</p>
  <div class="badges">
    <span class="badge">Circle Gateway Gasless Nanopayments</span>
    <span class="badge">Multi-chain (${allNetworks.length} Mainnets)</span>
    <span class="badge">Bazaar Schema-in-402</span>
    <span class="badge">OpenAPI 3.1</span>
  </div>
  <h2>Supported Networks</h2>
  <ul>
    <li><strong>Circle Gateway Gasless Nanopayments (<code>GatewayWalletBatched</code>)</strong>: <code>${gatewayNetworks.join(", ")}</code></li>
    <li><strong>Standard On-Chain USDC (<code>exact</code>)</strong>: <code>${allNetworks.filter((n) => !gatewayNetworks.includes(n)).join(", ")}</code></li>
  </ul>
  <h2>Paid Endpoints (10)</h2>
  <table>
    <thead><tr><th>Method</th><th>Path</th><th>Price (USDC)</th><th>Cache</th><th>Description</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <h2>Machine Discovery Links</h2>
  <ul>
    <li><a href="${cleanBase}/openapi.json">${cleanBase}/openapi.json</a> (OpenAPI 3.1)</li>
    <li><a href="${cleanBase}/.well-known/x402">${cleanBase}/.well-known/x402</a> (x402scan Discovery)</li>
    <li><a href="${cleanBase}/.well-known/x402.json">${cleanBase}/.well-known/x402.json</a> (x402 v2 Manifest)</li>
    <li><a href="${cleanBase}/.well-known/agent-card.json">${cleanBase}/.well-known/agent-card.json</a> (A2A v1.0 Agent Card)</li>
    <li><a href="${cleanBase}/llms.txt">${cleanBase}/llms.txt</a> (LLM Index)</li>
  </ul>
  <h2>Quick Test (Inspect 402 Payment Challenge)</h2>
  <pre>curl -i "${cleanBase}/v1/sec/filings?ticker=AAPL&amp;form=10-K&amp;limit=3"</pre>
</body>
</html>`;
}
