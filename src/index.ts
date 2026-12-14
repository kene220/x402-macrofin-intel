import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient, type FacilitatorClient } from "@x402/core/server";
import { bazaarResourceServerExtension } from "@x402/extensions/bazaar";
import { BatchFacilitatorClient, GatewayEvmScheme } from "@circle-fin/x402-batching/server";
import type { Network } from "@x402/core/types";
import { withEdgeCache } from "./cache.ts";
import { createMcpHandlers } from "./mcp.ts";
import {
  PAID_ENDPOINT_CATALOG,
  buildAgentCard,
  buildDocsHtml,
  buildLlmsTxt,
  buildOpenApiSpec,
  buildX402Manifest,
  buildX402ScanDiscovery,
} from "./openapi.ts";
import {
  ProviderValidationError,
  fetchClinicalTrials,
  fetchFederalRegister,
  fetchGdeltRiskMonitor,
  fetchGlobalHazardAlerts,
  fetchOpenAlexWorks,
  fetchOpenFdaRecalls,
  fetchSecFilings,
  fetchSecFinancials,
  fetchUsTreasuryMacro,
  fetchWorldBankMacro,
} from "./providers.ts";

export interface Bindings {
  X402_GATEWAY_NETWORKS?: string;
  CIRCLE_GATEWAY_URL?: string;
  X402_ONCHAIN_NETWORKS?: string;
  X402_FACILITATOR_URL?: string;
  PAY_TO_ADDRESS?: string;
  SERVICE_PUBLIC_URL?: string;
  SELF_TEST_KEY?: string;
}

const DEFAULT_GATEWAY_NETWORKS: Network[] = [
  "eip155:5042",
  "eip155:137",
  "eip155:10",
  "eip155:43114",
];
const DEFAULT_ONCHAIN_NETWORKS: Network[] = ["eip155:8453", "eip155:42161"];
const DEFAULT_GATEWAY_URL = "https://gateway-api.circle.com";
const DEFAULT_FACILITATOR_URL = "https://facilitator.payai.network";
const DEFAULT_PAY_TO = "0xEb3fd321635A09e9e86269598edffA4e66997bEc";

const app = new Hono<{ Bindings: Bindings }>();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "PAYMENT-SIGNATURE", "X-PAYMENT", "Authorization", "Mcp-Session-Id", "MCP-Protocol-Version"],
    exposeHeaders: ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE", "X-PAYMENT-RESPONSE", "X-Cache", "Mcp-Session-Id"],
  })
);

function parseNetworks(raw: string | undefined, fallback: Network[]): Network[] {
  const list = (raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is Network => s.includes(":"));
  return list.length > 0 ? Array.from(new Set(list)) : fallback;
}

function scopeFacilitator(inner: FacilitatorClient, allowedNetworks: Set<string>): FacilitatorClient {
  return {
    verify: (payload, requirements) => inner.verify(payload, requirements),
    settle: (payload, requirements) => inner.settle(payload, requirements),
    getSupported: async () => {
      const supported = await inner.getSupported();
      return {
        ...supported,
        kinds: supported.kinds.filter((k) => allowedNetworks.has(k.network)),
      };
    },
  };
}

let cachedMiddlewareKey = "";
let cachedMiddleware: ReturnType<typeof paymentMiddleware> | null = null;

function getPaywallMiddleware(env: Bindings) {
  const gatewayUrl = (env.CIRCLE_GATEWAY_URL || DEFAULT_GATEWAY_URL).trim();
  const facilitatorUrl = (env.X402_FACILITATOR_URL || DEFAULT_FACILITATOR_URL).trim();
  const gatewayNetworks = parseNetworks(env.X402_GATEWAY_NETWORKS, DEFAULT_GATEWAY_NETWORKS);
  const onchainNetworks = parseNetworks(env.X402_ONCHAIN_NETWORKS, DEFAULT_ONCHAIN_NETWORKS).filter(
    (n) => !gatewayNetworks.includes(n)
  );
  const payTo = (env.PAY_TO_ADDRESS || DEFAULT_PAY_TO).trim();

  const key = `${gatewayUrl}|${facilitatorUrl}|${gatewayNetworks.join(",")}|${onchainNetworks.join(",")}|${payTo}`;
  if (cachedMiddleware && cachedMiddlewareKey === key) {
    return cachedMiddleware;
  }

  const facilitators: FacilitatorClient[] = [];
  if (gatewayNetworks.length > 0) {
    const circleBatch = new BatchFacilitatorClient({ url: gatewayUrl }) as unknown as FacilitatorClient;
    facilitators.push(scopeFacilitator(circleBatch, new Set(gatewayNetworks)));
  }
  if (onchainNetworks.length > 0) {
    const onchainClient = new HTTPFacilitatorClient({ url: facilitatorUrl });
    facilitators.push(scopeFacilitator(onchainClient, new Set(onchainNetworks)));
  }

  const server = new x402ResourceServer(facilitators);
  server.registerExtension(bazaarResourceServerExtension);

  const gatewayScheme = new GatewayEvmScheme();
  for (const net of gatewayNetworks) {
    server.register(net, gatewayScheme);
  }
  const exactScheme = new ExactEvmScheme();
  for (const net of onchainNetworks) {
    server.register(net, exactScheme);
  }

  const allNetworks = [...gatewayNetworks, ...onchainNetworks];
  const routes: Record<string, any> = {};
  for (const ep of PAID_ENDPOINT_CATALOG) {
    routes[`${ep.method} ${ep.path}`] = {
      accepts: allNetworks.map((net) => ({
        scheme: "exact" as const,
        price: ep.price,
        network: net,
        payTo,
      })),
      description: ep.description,
      mimeType: "application/json",
      extensions: ep.bazaarExtensions,
    };
  }

  cachedMiddlewareKey = key;
  cachedMiddleware = paymentMiddleware(routes, server);
  return cachedMiddleware;
}

function resolveBaseUrl(c: Context<{ Bindings: Bindings }>): string {
  if (c.env?.SERVICE_PUBLIC_URL && c.env.SERVICE_PUBLIC_URL.trim().length > 0) {
    return c.env.SERVICE_PUBLIC_URL.trim().replace(/\/+$/, "");
  }
  const url = new URL(c.req.url);
  return `${url.protocol}//${url.host}`;
}

function getNetworkSummary(env: Bindings) {
  const gatewayNetworks = parseNetworks(env.X402_GATEWAY_NETWORKS, DEFAULT_GATEWAY_NETWORKS);
  const onchainNetworks = parseNetworks(env.X402_ONCHAIN_NETWORKS, DEFAULT_ONCHAIN_NETWORKS).filter(
    (n) => !gatewayNetworks.includes(n)
  );
  return {
    gatewayNetworks,
    onchainNetworks,
    allNetworks: [...gatewayNetworks, ...onchainNetworks],
  };
}

// ============================================================================
// Free Discovery, Icon, Docs & Health Endpoints
// ============================================================================

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1d4ed8"/><stop offset="100%" stop-color="#0f766e"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#g)"/><path d="M16 44V26l16-10 16 10v18M24 44V30m8 14V26m8 18V32" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

app.get("/favicon.ico", (c) => {
  return c.body(FAVICON_SVG, 200, {
    "Content-Type": "image/svg+xml",
    "Cache-Control": "public, max-age=86400",
  });
});

app.get("/favicon.svg", (c) => {
  return c.body(FAVICON_SVG, 200, {
    "Content-Type": "image/svg+xml",
    "Cache-Control": "public, max-age=86400",
  });
});

app.get("/", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.json({
    service: "GovFin & Regulatory Risk Intelligence x402 API",
    version: "1.0.0",
    protocol: "x402",
    nanopayments: true,
    schemaIn402: true,
    networks: allNetworks,
    circleGatewayNanopaymentsNetworks: gatewayNetworks,
    docs: {
      html: `${baseUrl}/docs`,
      mcp: `${baseUrl}/mcp`,
      openapi: `${baseUrl}/openapi.json`,
      x402Scan: `${baseUrl}/.well-known/x402`,
      manifest: `${baseUrl}/.well-known/x402.json`,
      agentCard: `${baseUrl}/.well-known/agent-card.json`,
      llms: `${baseUrl}/llms.txt`,
      health: `${baseUrl}/health`,
    },
    endpoints: PAID_ENDPOINT_CATALOG.map((ep) => ({
      method: ep.method,
      path: ep.path,
      price: `${ep.price} USDC`,
      description: ep.description,
    })),
  });
});

app.get("/docs", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.html(buildDocsHtml(baseUrl, allNetworks, gatewayNetworks));
});

app.get("/health", (c) => {
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.json({
    status: "ok",
    protocol: "x402",
    version: "1.0.0",
    networks: allNetworks,
    nanopayments: gatewayNetworks.length > 0,
    timestamp: new Date().toISOString(),
  });
});

app.get("/openapi.json", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.json(buildOpenApiSpec(baseUrl, allNetworks, gatewayNetworks));
});

app.get("/.well-known/x402", (c) => {
  const baseUrl = resolveBaseUrl(c);
  return c.json(buildX402ScanDiscovery(baseUrl));
});

app.get("/.well-known/x402.json", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks, onchainNetworks } = getNetworkSummary(c.env);
  const payTo = (c.env?.PAY_TO_ADDRESS || DEFAULT_PAY_TO).trim();
  return c.json(buildX402Manifest(baseUrl, allNetworks, gatewayNetworks, onchainNetworks, payTo));
});

app.get("/.well-known/402index-verify.txt", (c) =>
  c.text("4c416ca720043ac3036a3b9a4dbe9fb242103f39ef2ca6b80545415ff861c08a", 200, { "Content-Type": "text/plain; charset=utf-8" })
);

app.get("/.well-known/agent-card.json", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks } = getNetworkSummary(c.env);
  return c.json(buildAgentCard(baseUrl, allNetworks));
});

app.get("/llms.txt", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.text(buildLlmsTxt(baseUrl, allNetworks, gatewayNetworks), 200, {
    "Content-Type": "text/plain; charset=utf-8",
  });
});

const mcpHandlers = createMcpHandlers({
  serverName: "govfin-intel-mcp",
  serverVersion: "1.0.0",
  serviceTitle: "GovFin & Regulatory Risk Intelligence x402 API",
  infoToolName: "govfin_service_info",
  catalog: PAID_ENDPOINT_CATALOG,
  resolveBaseUrl,
  appFetch: (req, env) => app.fetch(req, env),
});

app.get("/mcp", mcpHandlers.handleGetInfo);
app.post("/mcp", mcpHandlers.handlePostRpc);

// ============================================================================
// Secret-Gated Cloudflare Edge Diagnostic Probe (404 publicly)
// ============================================================================

app.get("/_internal/self-test", async (c) => {
  const expectedKey = (c.env?.SELF_TEST_KEY || "").trim();
  const providedKey = (c.req.header("x-self-test-key") || "").trim();
  if (!expectedKey || providedKey !== expectedKey) {
    return c.json({ error: "Not Found" }, 404);
  }

  const tests: Array<{ name: string; fn: () => Promise<unknown> }> = [
    { name: "1_sec_filings", fn: () => fetchSecFilings("AAPL", "10-K", 2) },
    { name: "2_sec_financials", fn: () => fetchSecFinancials("NVDA") },
    { name: "3_us_treasury", fn: () => fetchUsTreasuryMacro(3) },
    { name: "4_worldbank", fn: () => fetchWorldBankMacro("USA", 3) },
    { name: "5_federal_register", fn: () => fetchFederalRegister("tariff", "", 2) },
    { name: "6_gdelt_risk", fn: () => fetchGdeltRiskMonitor("semiconductor tariffs", "7d", 3) },
    { name: "7_fda_recalls", fn: () => fetchOpenFdaRecalls("drug", "", 2) },
    { name: "8_clinical_trials", fn: () => fetchClinicalTrials("diabetes", "", "RECRUITING", 2) },
    { name: "9_openalex", fn: () => fetchOpenAlexWorks("autonomous agents", "cited_by_count:desc", 2) },
    { name: "10_global_hazards", fn: () => fetchGlobalHazardAlerts(4.5, 3) },
  ];

  const results = await Promise.all(
    tests.map(async (t) => {
      const start = Date.now();
      try {
        const data = await t.fn();
        return {
          name: t.name,
          ok: true,
          ms: Date.now() - start,
          sample: JSON.stringify(data).slice(0, 180),
        };
      } catch (err) {
        return {
          name: t.name,
          ok: false,
          ms: Date.now() - start,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    })
  );

  const passed = results.filter((r) => r.ok).length;
  const colo = (c.req.raw as unknown as { cf?: { colo?: string } })?.cf?.colo ?? "local";
  return c.json({ colo, passed, total: results.length, results });
});

// ============================================================================
// x402 v2 Multi-Chain + Circle Gateway Nanopayments Paywall for /v1/*
// ============================================================================

app.use("/v1/*", async (c, next) => {
  const mw = getPaywallMiddleware(c.env ?? {});
  return mw(c, next);
});

async function handleProvider<T>(
  c: Context<{ Bindings: Bindings }>,
  cacheKey: string,
  cacheTtlSec: number,
  producer: () => Promise<T>
) {
  try {
    const { data, cacheHit } = await withEdgeCache(cacheKey, cacheTtlSec, producer);
    c.header("X-Cache", cacheHit ? "HIT" : "MISS");
    return c.json(data);
  } catch (err) {
    if (err instanceof ProviderValidationError) {
      return c.json({ error: err.message }, 400);
    }
    const message = err instanceof Error ? err.message : "Upstream data provider error";
    return c.json({ error: message }, 502);
  }
}

// ============================================================================
// 10 Paid Intelligence Endpoints
// ============================================================================

app.get("/v1/sec/filings", (c) => {
  const ticker = c.req.query("ticker") ?? "";
  const form = c.req.query("form") ?? "";
  const limit = c.req.query("limit") ?? "12";
  const key = `https://cache.govfin/sec-filings?t=${encodeURIComponent(ticker.toUpperCase())}&f=${encodeURIComponent(form.toUpperCase())}&l=${encodeURIComponent(limit)}`;
  return handleProvider(c, key, 300, () => fetchSecFilings(ticker, form, limit));
});

app.get("/v1/sec/financials", (c) => {
  const ticker = c.req.query("ticker") ?? "";
  const key = `https://cache.govfin/sec-fin?t=${encodeURIComponent(ticker.toUpperCase())}`;
  return handleProvider(c, key, 600, () => fetchSecFinancials(ticker));
});

app.get("/v1/macro/us-treasury", (c) => {
  const limit = c.req.query("limit") ?? "5";
  const key = `https://cache.govfin/us-treasury?l=${encodeURIComponent(limit)}`;
  return handleProvider(c, key, 600, () => fetchUsTreasuryMacro(limit));
});

app.get("/v1/macro/worldbank", (c) => {
  const country = c.req.query("country") ?? "USA";
  const years = c.req.query("years") ?? "5";
  const key = `https://cache.govfin/wb?c=${encodeURIComponent(country.toUpperCase())}&y=${encodeURIComponent(years)}`;
  return handleProvider(c, key, 1800, () => fetchWorldBankMacro(country, years));
});

app.get("/v1/reg/federal-register", (c) => {
  const query = c.req.query("query") ?? "";
  const type = c.req.query("type") ?? "";
  const limit = c.req.query("limit") ?? "10";
  const key = `https://cache.govfin/fedreg?q=${encodeURIComponent(query)}&t=${encodeURIComponent(type)}&l=${encodeURIComponent(limit)}`;
  return handleProvider(c, key, 300, () => fetchFederalRegister(query, type, limit));
});

app.get("/v1/geo/risk-monitor", (c) => {
  const query = c.req.query("query") ?? "";
  const timespan = c.req.query("timespan") ?? "7d";
  const limit = c.req.query("limit") ?? "10";
  const key = `https://cache.govfin/gdelt?q=${encodeURIComponent(query)}&ts=${encodeURIComponent(timespan)}&l=${encodeURIComponent(limit)}`;
  return handleProvider(c, key, 300, () => fetchGdeltRiskMonitor(query, timespan, limit));
});

app.get("/v1/health/fda-recalls", (c) => {
  const category = c.req.query("category") ?? "drug";
  const query = c.req.query("query") ?? "";
  const limit = c.req.query("limit") ?? "8";
  const key = `https://cache.govfin/fda?c=${encodeURIComponent(category)}&q=${encodeURIComponent(query)}&l=${encodeURIComponent(limit)}`;
  return handleProvider(c, key, 300, () => fetchOpenFdaRecalls(category, query, limit));
});

app.get("/v1/health/clinical-trials", (c) => {
  const condition = c.req.query("condition") ?? "";
  const intervention = c.req.query("intervention") ?? "";
  const status = c.req.query("status") ?? "";
  const limit = c.req.query("limit") ?? "8";
  const key = `https://cache.govfin/trials?c=${encodeURIComponent(condition)}&i=${encodeURIComponent(intervention)}&s=${encodeURIComponent(status)}&l=${encodeURIComponent(limit)}`;
  return handleProvider(c, key, 300, () => fetchClinicalTrials(condition, intervention, status, limit));
});

app.get("/v1/science/openalex", (c) => {
  const query = c.req.query("query") ?? "";
  const sort = c.req.query("sort") ?? "relevance_score:desc";
  const limit = c.req.query("limit") ?? "8";
  const key = `https://cache.govfin/openalex?q=${encodeURIComponent(query)}&s=${encodeURIComponent(sort)}&l=${encodeURIComponent(limit)}`;
  return handleProvider(c, key, 300, () => fetchOpenAlexWorks(query, sort, limit));
});

app.get("/v1/hazards/global-alerts", (c) => {
  const minMag = c.req.query("minMagnitude") ?? "4.5";
  const limit = c.req.query("limit") ?? "10";
  const key = `https://cache.govfin/hazards?m=${encodeURIComponent(minMag)}&l=${encodeURIComponent(limit)}`;
  return handleProvider(c, key, 180, () => fetchGlobalHazardAlerts(minMag, limit));
});

export default app;
