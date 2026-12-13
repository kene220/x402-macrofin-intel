#!/usr/bin/env node
import readline from "node:readline";

const BASE_URL = (process.env.MACROFIN_API_URL || "https://x402-macrofin-intel.xtladf8.workers.dev").replace(/\/+$/, "");
const GATEWAY_CHAIN = process.env.CIRCLE_GATEWAY_CHAIN || "polygon";
const PRIVATE_KEY = process.env.CIRCLE_GATEWAY_PRIVATE_KEY || "";

let gatewayClientPromise = null;
async function getGatewayClient() {
  if (!PRIVATE_KEY) return null;
  if (!gatewayClientPromise) {
    gatewayClientPromise = (async () => {
      const { GatewayClient } = await import("@circle-fin/x402-batching/client");
      return new GatewayClient({ chain: GATEWAY_CHAIN, privateKey: PRIVATE_KEY });
    })();
  }
  return gatewayClientPromise;
}

const TOOLS = [
  {
    name: "govfin_service_info",
    description: "Free health check and pricing catalog for GovFin & Regulatory Risk Intelligence x402 API (10 endpoints, 6 chains, Circle Nanopayments).",
    inputSchema: { type: "object", properties: {} },
    path: "/",
    free: true,
  },
  {
    name: "sec_edgar_filings",
    description: "SEC EDGAR company filings (10-K, 10-Q, 8-K, Form 4) by ticker or CIK ($0.008 USDC).",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: {
        ticker: { type: "string", description: "Ticker or CIK (e.g. AAPL, NVDA)" },
        form: { type: "string", description: "Optional form filter (10-K, 10-Q, 8-K, 4)" },
        limit: { type: "integer", minimum: 1, maximum: 30 },
      },
    },
    path: "/v1/sec/filings",
  },
  {
    name: "sec_edgar_financials",
    description: "SEC EDGAR XBRL structured financials: Revenue, Net Income, Cash Flow, Assets, Cash & Diluted EPS ($0.010 USDC).",
    inputSchema: {
      type: "object",
      required: ["ticker"],
      properties: { ticker: { type: "string", description: "Ticker or CIK (e.g. NVDA, AAPL)" } },
    },
    path: "/v1/sec/financials",
  },
  {
    name: "macro_us_treasury",
    description: "US Treasury live national debt to the penny & average Treasury interest rates ($0.004 USDC).",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "integer", minimum: 1, maximum: 20 } },
    },
    path: "/v1/macro/us-treasury",
  },
  {
    name: "macro_worldbank",
    description: "World Bank multi-year country macro indicators: GDP, GDP growth, CPI inflation, unemployment ($0.004 USDC).",
    inputSchema: {
      type: "object",
      required: ["country"],
      properties: {
        country: { type: "string", description: "ISO-2 or ISO-3 country code (e.g. USA, CHN, JPN)" },
        years: { type: "integer", minimum: 1, maximum: 10 },
      },
    },
    path: "/v1/macro/worldbank",
  },
  {
    name: "reg_federal_register",
    description: "US Federal Register live rules, proposed rules, tariffs, export controls & executive orders ($0.005 USDC).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        type: { type: "string", enum: ["RULE", "PRORULE", "NOTICE", "PRESDOCU"] },
        limit: { type: "integer", minimum: 1, maximum: 25 },
      },
    },
    path: "/v1/reg/federal-register",
  },
  {
    name: "geo_risk_monitor",
    description: "GDELT global geopolitical & supply-chain news + sentiment tone monitor ($0.006 USDC).",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string" },
        timespan: { type: "string", enum: ["24h", "3d", "7d", "14d", "30d"] },
        limit: { type: "integer", minimum: 1, maximum: 25 },
      },
    },
    path: "/v1/geo/risk-monitor",
  },
  {
    name: "health_fda_recalls",
    description: "OpenFDA live drug, food & medical device recall and enforcement reports ($0.005 USDC).",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", enum: ["drug", "food", "device"] },
        query: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 25 },
      },
    },
    path: "/v1/health/fda-recalls",
  },
  {
    name: "health_clinical_trials",
    description: "ClinicalTrials.gov v2 structured biotech & pharma trial intelligence ($0.006 USDC).",
    inputSchema: {
      type: "object",
      properties: {
        condition: { type: "string" },
        intervention: { type: "string" },
        status: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 20 },
      },
    },
    path: "/v1/health/clinical-trials",
  },
  {
    name: "science_openalex",
    description: "OpenAlex 250M+ peer-reviewed scholarly works, citation counts & open-access PDFs ($0.004 USDC).",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string" },
        sort: { type: "string", enum: ["relevance_score:desc", "cited_by_count:desc", "publication_date:desc"] },
        limit: { type: "integer", minimum: 1, maximum: 20 },
      },
    },
    path: "/v1/science/openalex",
  },
  {
    name: "hazards_global_alerts",
    description: "USGS real-time earthquakes & NASA EONET wildfires/storms/volcanoes global alert feed ($0.004 USDC).",
    inputSchema: {
      type: "object",
      properties: {
        minMagnitude: { type: "number", minimum: 2.5, maximum: 8.5 },
        limit: { type: "integer", minimum: 1, maximum: 25 },
      },
    },
    path: "/v1/hazards/global-alerts",
  },
];

async function callTool(name, args = {}) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { isError: true, content: [{ type: "text", text: `Unknown tool: ${name}` }] };

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(args || {})) {
    if (v !== undefined && v !== null && String(v).trim() !== "") qs.set(k, String(v));
  }
  const url = `${BASE_URL}${tool.path}${qs.toString() ? `?${qs.toString()}` : ""}`;
  const init = { method: "GET", headers: { Accept: "application/json" } };

  if (!tool.free) {
    const client = await getGatewayClient();
    if (client) {
      const paid = await client.pay(url, init);
      return {
        content: [{ type: "text", text: JSON.stringify({ status: paid.status, settledVia: `Circle Gateway (${GATEWAY_CHAIN})`, data: paid.data }, null, 2) }],
      };
    }
  }

  const res = await fetch(url, init);
  if (res.status === 402) {
    const header = res.headers.get("PAYMENT-REQUIRED");
    const decoded = header ? JSON.parse(Buffer.from(header, "base64").toString("utf8")) : null;
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              status: 402,
              paymentRequired: true,
              hint: "Set CIRCLE_GATEWAY_PRIVATE_KEY (funded on Arc/Polygon/Optimism/Avalanche) for gasless settlement.",
              chains: decoded?.accepts?.map((a) => ({ network: a.network, amount: a.amount, mode: a.extra?.name || "exact" })) ?? [],
              bazaarSchemaAvailable: Boolean(decoded?.extensions?.bazaar),
            },
            null,
            2
          ),
        },
      ],
    };
  }
  return { isError: !res.ok, content: [{ type: "text", text: await res.text() }] };
}

function writeMsg(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }
  const { id, method, params } = req;
  if (method === "notifications/initialized") return;
  try {
    if (method === "initialize") {
      writeMsg({ jsonrpc: "2.0", id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "govfin-intel-mcp", version: "1.0.0" } } });
    } else if (method === "tools/list") {
      writeMsg({ jsonrpc: "2.0", id, result: { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) } });
    } else if (method === "tools/call") {
      writeMsg({ jsonrpc: "2.0", id, result: await callTool(params?.name, params?.arguments) });
    } else if (id !== undefined) {
      writeMsg({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (id !== undefined) writeMsg({ jsonrpc: "2.0", id, error: { code: -32603, message: err instanceof Error ? err.message : String(err) } });
  }
});
