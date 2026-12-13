import app from "../src/index.ts";
import {
  fetchClinicalTrials,
  fetchFederalRegister,
  fetchGdeltRiskMonitor,
  fetchOpenAlexWorks,
  fetchOpenFdaRecalls,
  fetchSecFilings,
  fetchWorldBankMacro,
} from "../src/providers.ts";

const ENV = {
  X402_GATEWAY_NETWORKS: "eip155:5042,eip155:137,eip155:10,eip155:43114",
  CIRCLE_GATEWAY_URL: "https://gateway-api.circle.com",
  X402_ONCHAIN_NETWORKS: "eip155:8453,eip155:42161",
  X402_FACILITATOR_URL: "https://facilitator.payai.network",
  PAY_TO_ADDRESS: "0xEb3fd321635A09e9e86269598edffA4e66997bEc",
  SERVICE_PUBLIC_URL: "https://x402-macrofin-intel.xtladf8.workers.dev",
};

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function req(method, path) {
  return await app.fetch(new Request(`https://x402-govfin-intel.xtladf8.workers.dev${path}`, { method }), ENV);
}

console.log("=== PART A: Discovery (9) & x402 v2 6-Chain + Nanopayments + Bazaar Schema-in-402 (10) ===");

const freePaths = [
  "/",
  "/docs",
  "/health",
  "/favicon.ico",
  "/openapi.json",
  "/.well-known/x402",
  "/.well-known/x402.json",
  "/.well-known/agent-card.json",
  "/llms.txt",
];

for (const path of freePaths) {
  const res = await req("GET", path);
  assert(res.status === 200, `GET ${path} expected 200, got ${res.status}`);
  console.log(`PASS [200 == 200] GET ${path}`);
  if (path === "/openapi.json") {
    const spec = await res.json();
    assert(spec.openapi === "3.1.0", "OpenAPI must be 3.1.0");
    assert(Boolean(spec.info["x-guidance"]), "Missing info.x-guidance");
    assert(Boolean(spec.info.contact?.email), "Missing info.contact.email");
    assert(Boolean(spec.externalDocs?.url), "Missing externalDocs.url");
    assert(Array.isArray(spec.paths["/health"]?.get?.security) && spec.paths["/health"].get.security.length === 0, "/health must declare security: []");
    console.log(`  OpenAPI ${spec.openapi} | paths: ${Object.keys(spec.paths).length} | /health security: []`);
  }
}

const paidPaths = [
  "/v1/sec/filings?ticker=AAPL",
  "/v1/sec/financials?ticker=NVDA",
  "/v1/macro/us-treasury?limit=3",
  "/v1/macro/worldbank?country=USA",
  "/v1/reg/federal-register?query=tariff",
  "/v1/geo/risk-monitor?query=tariffs",
  "/v1/health/fda-recalls?category=drug",
  "/v1/health/clinical-trials?condition=diabetes",
  "/v1/science/openalex?query=agents",
  "/v1/hazards/global-alerts?minMagnitude=4.5",
];

let decodedSample = null;
for (const path of paidPaths) {
  const res = await req("GET", path);
  assert(res.status === 402, `GET ${path} expected 402, got ${res.status}`);
  const header = res.headers.get("PAYMENT-REQUIRED");
  assert(Boolean(header), `GET ${path} missing PAYMENT-REQUIRED header`);
  const parsed = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  assert(parsed.x402Version === 2, `GET ${path} x402Version != 2`);
  assert(Array.isArray(parsed.accepts) && parsed.accepts.length === 6, `GET ${path} accepts length != 6`);
  assert(Boolean(parsed.extensions?.bazaar), `GET ${path} missing Bazaar schema extension`);
  if (!decodedSample) decodedSample = parsed;
  console.log(`PASS [402 == 402] GET ${path.split("?")[0]} -> 402 | PAYMENT-REQUIRED (${header.length}b)`);
}

console.log(
  `\n  Decoded x402 v2 | accepts (${decodedSample.accepts.length}):`,
  decodedSample.accepts.map((a) => `${a.network}(${a.extra?.name || "USDC"})`).join(", ")
);
console.log(
  `  Nanopayments (GatewayWalletBatched): ${decodedSample.accepts.some((a) => a.extra?.name === "GatewayWalletBatched")} | Schema-in-402 (extensions.bazaar): ${Boolean(decodedSample.extensions?.bazaar)}`
);

console.log("\n=== PART B: Local Validation & Live Smoke Test ===");

const oa = await fetchOpenAlexWorks("autonomous agents", "cited_by_count:desc", 2);
assert(oa.count > 0 && oa.works[0].title.length > 0, "openalex failed");
console.log(`PASS OpenAlex live: ${oa.count} works | "${oa.works[0].title.slice(0, 60)}" (citations=${oa.works[0].citedByCount})`);

async function expectReject(label, fn) {
  try {
    await fn();
    throw new Error(`Expected rejection for ${label}`);
  } catch (err) {
    if (String(err.message).startsWith("Expected rejection")) throw err;
    console.log(`PASS [rejected cleanly] ${label} -> ${err.message}`);
  }
}

await expectReject("Invalid SEC ticker", () => fetchSecFilings("BAD TICKER!!"));
await expectReject("Invalid WorldBank country", () => fetchWorldBankMacro("12345"));
await expectReject("Invalid Federal Register type", () => fetchFederalRegister("ai", "INVALID"));
await expectReject("Empty GDELT query", () => fetchGdeltRiskMonitor(""));
await expectReject("Invalid OpenFDA category", () => fetchOpenFdaRecalls("weapons"));
await expectReject("Empty ClinicalTrials params", () => fetchClinicalTrials("", ""));

console.log("\nALL GOVFIN LOCAL CHECKS PASSED! (Full 10/10 upstream live verification runs on Cloudflare Edge /_internal/self-test)");
