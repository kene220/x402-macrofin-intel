const SEC_USER_AGENT = "GovFin-x402-Intel/1.0 (xtladf8@gmail.com)";

export class ProviderValidationError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = "ProviderValidationError";
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = new Headers(init.headers);
    if (!headers.has("User-Agent")) {
      headers.set("User-Agent", SEC_USER_AGENT);
    }
    return await fetch(url, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 12000): Promise<T> {
  const res = await fetchWithTimeout(
    url,
    {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.headers as Record<string, string> | undefined),
      },
    },
    timeoutMs
  );
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status} for ${new URL(url).hostname}`);
  }
  return (await res.json()) as T;
}

function clampInt(raw: string | number | undefined, fallback: number, min: number, max: number): number {
  const parsed = typeof raw === "number" ? Math.trunc(raw) : Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

// ============================================================================
// SEC EDGAR Ticker -> 10-digit CIK Resolution (Fast Built-in + Live Fallback)
// ============================================================================

const FAST_CIK_MAP: Record<string, string> = {
  AAPL: "0000320193",
  MSFT: "0000789019",
  NVDA: "0001045810",
  AMZN: "0001018724",
  GOOGL: "0001652044",
  GOOG: "0001652044",
  META: "0001326801",
  TSLA: "0001318605",
  BRK: "0001067983",
  "BRK-B": "0001067983",
  JPM: "0000019617",
  V: "0001403161",
  MA: "0001141391",
  UNH: "0000731766",
  XOM: "0000034088",
  LLY: "0000059478",
  AVGO: "0001730168",
  JNJ: "0000200406",
  WMT: "0000104169",
  PG: "0000080424",
  ORCL: "0001341439",
  COST: "0000909832",
  HD: "0000354950",
  NFLX: "0001065280",
  AMD: "0000002488",
  INTC: "0000050863",
  CRM: "0001108524",
  ADBE: "0000796343",
  PYPL: "0001633917",
  COIN: "0001679788",
  PLTR: "0001321655",
  UBER: "0001543151",
  ABNB: "0001559720",
  BABA: "0001577552",
  PDD: "0001737806",
  JD: "0001549802",
  TSM: "0001046179",
  ASML: "0000937966",
  NVO: "0000353278",
  DIS: "0001744489",
  BA: "0000012927",
  GS: "0000886982",
  MS: "0000895421",
  BLK: "0002012383",
  SQ: "0001512673",
  XYZ: "0001512673",
  SPOT: "0001639920",
  SHOP: "0001594805",
  SNOW: "0001640147",
  CRWD: "0001535527",
  NET: "0001477333",
};

let cachedSecTickers: Map<string, string> | null = null;

async function resolveCik(tickerOrCikRaw: string): Promise<{ cik: string; ticker: string }> {
  const raw = (tickerOrCikRaw || "").trim().toUpperCase();
  if (!raw || !/^[A-Z0-9.-]{1,12}$/.test(raw)) {
    throw new ProviderValidationError("Invalid ticker or CIK (e.g. AAPL, NVDA, MSFT, or 0000320193)");
  }
  if (/^\d{1,10}$/.test(raw)) {
    return { cik: raw.padStart(10, "0"), ticker: raw };
  }
  if (FAST_CIK_MAP[raw]) {
    return { cik: FAST_CIK_MAP[raw], ticker: raw };
  }
  if (!cachedSecTickers) {
    const rawMap = await fetchJson<Record<string, { cik_str?: number; ticker?: string }>>(
      "https://www.sec.gov/files/company_tickers.json",
      {},
      12000
    );
    const map = new Map<string, string>();
    for (const item of Object.values(rawMap)) {
      if (item.ticker && item.cik_str !== undefined) {
        map.set(item.ticker.toUpperCase(), String(item.cik_str).padStart(10, "0"));
      }
    }
    cachedSecTickers = map;
  }
  const found = cachedSecTickers.get(raw);
  if (!found) {
    throw new ProviderValidationError(`SEC ticker '${raw}' not found`);
  }
  return { cik: found, ticker: raw };
}

// ============================================================================
// 1. SEC EDGAR Company Filings (10-K, 10-Q, 8-K, Form 4, etc.)
// ============================================================================

export async function fetchSecFilings(tickerRaw: string, formFilterRaw?: string, limitRaw?: string | number) {
  const { cik, ticker } = await resolveCik(tickerRaw);
  const formFilter = (formFilterRaw || "").trim().toUpperCase();
  const limit = clampInt(limitRaw, 12, 1, 30);

  const sub = await fetchJson<{
    cik?: string;
    name?: string;
    tickers?: string[];
    exchanges?: string[];
    sic?: string;
    sicDescription?: string;
    fiscalYearEnd?: string;
    stateOfIncorporation?: string;
    filings?: {
      recent?: {
        accessionNumber?: string[];
        filingDate?: string[];
        reportDate?: string[];
        form?: string[];
        primaryDocument?: string[];
        primaryDocDescription?: string[];
      };
    };
  }>(`https://data.sec.gov/submissions/CIK${cik}.json`, {}, 12000);

  const recent = sub.filings?.recent ?? {};
  const forms = recent.form ?? [];
  const accs = recent.accessionNumber ?? [];
  const filingDates = recent.filingDate ?? [];
  const reportDates = recent.reportDate ?? [];
  const docs = recent.primaryDocument ?? [];
  const descs = recent.primaryDocDescription ?? [];

  const cikInt = String(Number.parseInt(cik, 10));
  const items: Array<{
    form: string;
    filingDate: string;
    reportDate: string | null;
    accessionNumber: string;
    description: string;
    documentUrl: string;
  }> = [];

  for (let i = 0; i < forms.length && items.length < limit; i++) {
    const form = forms[i] ?? "";
    if (formFilter && form.toUpperCase() !== formFilter) continue;
    const acc = accs[i] ?? "";
    const accClean = acc.replace(/-/g, "");
    const doc = docs[i] ?? "";
    items.push({
      form,
      filingDate: filingDates[i] ?? "",
      reportDate: reportDates[i] || null,
      accessionNumber: acc,
      description: descs[i] || form,
      documentUrl: doc
        ? `https://www.sec.gov/Archives/edgar/data/${cikInt}/${accClean}/${doc}`
        : `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}`,
    });
  }

  return {
    source: "sec-edgar-submissions",
    ticker: sub.tickers?.[0] ?? ticker,
    cik,
    companyName: sub.name ?? "",
    exchanges: sub.exchanges ?? [],
    sic: sub.sic ?? null,
    industry: sub.sicDescription ?? null,
    fiscalYearEnd: sub.fiscalYearEnd ?? null,
    formFilter: formFilter || "ALL",
    count: items.length,
    filings: items,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 2. SEC EDGAR XBRL Structured Financials
// ============================================================================

interface XbrlPoint {
  val?: number;
  fy?: number;
  fp?: string;
  form?: string;
  end?: string;
  filed?: string;
}

function extractMetricSeries(
  usGaap: Record<string, { units?: Record<string, XbrlPoint[]> }>,
  candidateTags: string[],
  unitKey = "USD",
  maxPoints = 6
) {
  for (const tag of candidateTags) {
    const concept = usGaap[tag];
    const points = concept?.units?.[unitKey];
    if (!points || points.length === 0) continue;

    // Keep latest unique (form, end) entries from 10-K / 10-Q
    const filtered = points
      .filter((p) => (p.form === "10-K" || p.form === "10-Q") && typeof p.val === "number" && p.end)
      .sort((a, b) => String(b.end).localeCompare(String(a.end)) || String(b.filed ?? "").localeCompare(String(a.filed ?? "")));

    const seen = new Set<string>();
    const deduped: Array<{
      end: string;
      form: string;
      fiscalYear: number | null;
      fiscalPeriod: string | null;
      value: number;
      filed: string | null;
    }> = [];

    for (const p of filtered) {
      const k = `${p.form}:${p.end}`;
      if (seen.has(k)) continue;
      seen.add(k);
      deduped.push({
        end: p.end!,
        form: p.form!,
        fiscalYear: p.fy ?? null,
        fiscalPeriod: p.fp ?? null,
        value: p.val!,
        filed: p.filed ?? null,
      });
      if (deduped.length >= maxPoints) break;
    }

    if (deduped.length > 0) {
      return { tag, unit: unitKey, periods: deduped };
    }
  }
  return null;
}

export async function fetchSecFinancials(tickerRaw: string) {
  const { cik, ticker } = await resolveCik(tickerRaw);
  const facts = await fetchJson<{
    cik?: number;
    entityName?: string;
    facts?: { "us-gaap"?: Record<string, { units?: Record<string, XbrlPoint[]> }> };
  }>(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, {}, 15000);

  const usGaap = facts.facts?.["us-gaap"] ?? {};

  const metrics = {
    revenue: extractMetricSeries(usGaap, [
      "RevenueFromContractWithCustomerExcludingAssessedTax",
      "Revenues",
      "SalesRevenueNet",
      "RevenueFromContractWithCustomerIncludingAssessedTax",
    ]),
    netIncome: extractMetricSeries(usGaap, ["NetIncomeLoss", "ProfitLoss"]),
    operatingIncome: extractMetricSeries(usGaap, ["OperatingIncomeLoss"]),
    operatingCashFlow: extractMetricSeries(usGaap, ["NetCashProvidedByUsedInOperatingActivities"]),
    totalAssets: extractMetricSeries(usGaap, ["Assets"]),
    totalLiabilities: extractMetricSeries(usGaap, ["Liabilities"]),
    cashAndEquivalents: extractMetricSeries(usGaap, [
      "CashAndCashEquivalentsAtCarryingValue",
      "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
    ]),
    epsDiluted: extractMetricSeries(usGaap, ["EarningsPerShareDiluted"], "USD/shares"),
  };

  return {
    source: "sec-edgar-xbrl-companyfacts",
    ticker,
    cik,
    entityName: facts.entityName ?? "",
    metrics,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 3. US Treasury Fiscal Data (National Debt + Treasury Avg Interest Rates)
// ============================================================================

export async function fetchUsTreasuryMacro(limitRaw?: string | number) {
  const limit = clampInt(limitRaw, 5, 1, 20);

  const [debtRes, ratesRes] = await Promise.all([
    fetchJson<{
      data?: Array<{
        record_date?: string;
        debt_held_public_amt?: string;
        intragov_hold_amt?: string;
        tot_pub_debt_out_amt?: string;
      }>;
    }>(
      `https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=${limit}`,
      {},
      11000
    ),
    fetchJson<{
      data?: Array<{
        record_date?: string;
        security_desc?: string;
        avg_interest_rate_amt?: string;
      }>;
    }>(
      `https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates?sort=-record_date&page[size]=15`,
      {},
      11000
    ).catch(() => ({ data: [] })),
  ]);

  const debtHistory = (debtRes.data ?? []).map((d) => ({
    recordDate: d.record_date ?? "",
    totalPublicDebtUsd: Number(d.tot_pub_debt_out_amt ?? 0),
    debtHeldByPublicUsd: Number(d.debt_held_public_amt ?? 0),
    intragovernmentalUsd: Number(d.intragov_hold_amt ?? 0),
  }));

  const latestRateDate = ratesRes.data?.[0]?.record_date ?? null;
  const interestRates = (ratesRes.data ?? [])
    .filter((r) => !latestRateDate || r.record_date === latestRateDate)
    .map((r) => ({
      security: r.security_desc ?? "",
      avgInterestRatePct: Number(r.avg_interest_rate_amt ?? 0),
    }));

  return {
    source: "us-treasury-fiscal-data",
    latestDebtDate: debtHistory[0]?.recordDate ?? null,
    latestTotalDebtTrillionsUsd: debtHistory[0]
      ? Number((debtHistory[0].totalPublicDebtUsd / 1e12).toFixed(4))
      : null,
    debtHistory,
    latestRateDate,
    treasuryAvgInterestRates: interestRates,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 4. World Bank Country Macro Profile (GDP, Growth, CPI Inflation, Unemployment)
// ============================================================================

async function fetchWbIndicator(iso: string, indicator: string, years = 5) {
  const res = await fetchJson<
    [unknown, Array<{ date?: string; value?: number | null; country?: { value?: string }; indicator?: { value?: string } }>]
  >(
    `https://api.worldbank.org/v2/country/${encodeURIComponent(iso)}/indicator/${indicator}?format=json&per_page=${years + 4}`,
    {},
    11000
  );
  const rows = Array.isArray(res) && Array.isArray(res[1]) ? res[1] : [];
  const valid = rows
    .filter((r) => r.value !== null && r.value !== undefined)
    .slice(0, years)
    .map((r) => ({
      year: r.date ?? "",
      value: Number(Number(r.value).toFixed(4)),
    }));
  return {
    countryName: rows[0]?.country?.value ?? iso,
    indicatorName: rows[0]?.indicator?.value ?? indicator,
    series: valid,
  };
}

export async function fetchWorldBankMacro(countryRaw: string, yearsRaw?: string | number) {
  const country = (countryRaw || "USA").trim().toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(country)) {
    throw new ProviderValidationError("Invalid country code. Use ISO-2 or ISO-3 code (e.g. USA, CHN, JPN, DEU, IND, GBR)");
  }
  const years = clampInt(yearsRaw, 5, 1, 10);

  const [gdp, gdpGrowth, inflation, unemployment] = await Promise.all([
    fetchWbIndicator(country, "NY.GDP.MKTP.CD", years),
    fetchWbIndicator(country, "NY.GDP.MKTP.KD.ZG", years),
    fetchWbIndicator(country, "FP.CPI.TOTL.ZG", years),
    fetchWbIndicator(country, "SL.UEM.TOTL.ZS", years),
  ]);

  if (gdp.series.length === 0 && gdpGrowth.series.length === 0) {
    throw new ProviderValidationError(`No World Bank macro data found for country '${country}'`);
  }

  return {
    source: "worldbank-v2-api",
    countryCode: country,
    countryName: gdp.countryName,
    indicators: {
      gdpCurrentUsd: gdp.series,
      gdpGrowthAnnualPct: gdpGrowth.series,
      cpiInflationAnnualPct: inflation.series,
      unemploymentPct: unemployment.series,
    },
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 5. US Federal Register Live Rules, Tariffs & Executive Orders
// ============================================================================

export async function fetchFederalRegister(queryRaw?: string, typeRaw?: string, limitRaw?: string | number) {
  const query = (queryRaw || "").trim();
  const docType = (typeRaw || "").trim().toUpperCase();
  const limit = clampInt(limitRaw, 10, 1, 25);

  const params = new URLSearchParams({ per_page: String(limit) });
  if (query) params.set("conditions[term]", query);
  if (docType && ["RULE", "PRORULE", "NOTICE", "PRESDOCU"].includes(docType)) {
    params.set("conditions[type][]", docType);
  } else if (docType) {
    throw new ProviderValidationError("Invalid document type. Use one of: RULE, PRORULE, NOTICE, PRESDOCU");
  }

  const data = await fetchJson<{
    count?: number;
    results?: Array<{
      document_number?: string;
      title?: string;
      type?: string;
      abstract?: string | null;
      publication_date?: string;
      html_url?: string;
      pdf_url?: string;
      agencies?: Array<{ name?: string; raw_name?: string }>;
    }>;
  }>(`https://www.federalregister.gov/api/v1/documents.json?${params.toString()}`, {}, 11000);

  const documents = (data.results ?? []).slice(0, limit).map((d) => ({
    documentNumber: d.document_number ?? "",
    type: d.type ?? "",
    title: d.title ?? "",
    publicationDate: d.publication_date ?? "",
    agencies: (d.agencies ?? []).map((a) => a.name || a.raw_name || "").filter(Boolean).slice(0, 5),
    abstract: (d.abstract ?? "").slice(0, 420),
    htmlUrl: d.html_url ?? "",
    pdfUrl: d.pdf_url ?? "",
  }));

  return {
    source: "us-federal-register-v1",
    query: query || null,
    typeFilter: docType || "ALL",
    totalMatching: data.count ?? documents.length,
    count: documents.length,
    documents,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 6. Global Geopolitical & Supply-Chain Risk News Monitor (Google News RSS)
// ============================================================================

const NEGATIVE_RISK_WORDS = [
  "tariff", "tariffs", "sanction", "sanctions", "embargo", "ban", "banned", "conflict",
  "war", "strike", "shortage", "disruption", "crisis", "blockade", "retaliation",
  "crackdown", "restriction", "restrictions", "default", "recession", "tension", "attack",
];
const POSITIVE_EASING_WORDS = [
  "agreement", "deal", "truce", "easing", "lifted", "exemption", "recovery", "ceasefire", "approval", "growth",
];

function decodeXmlEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

export async function fetchGdeltRiskMonitor(queryRaw: string, timespanRaw?: string, limitRaw?: string | number) {
  const query = (queryRaw || "").trim();
  if (!query || query.length < 2 || query.length > 160) {
    throw new ProviderValidationError("Provide a geopolitical/macro risk query (2-160 chars, e.g. 'semiconductor tariffs')");
  }
  const timespan = /^(24h|3d|7d|14d|30d)$/i.test((timespanRaw || "").trim())
    ? timespanRaw!.trim().toLowerCase()
    : "7d";
  const limit = clampInt(limitRaw, 10, 1, 25);

  let sourceLabel = "bing-news-risk-monitor";
  let articles: Array<{
    title: string;
    source: string;
    domain: string;
    publishedAt: string | null;
    url: string;
  }> = [];

  // Primary: Bing News RSS (fast, global, zero-key)
  try {
    const bingUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&mkt=en-US`;
    const res = await fetchWithTimeout(
      bingUrl,
      { headers: { Accept: "application/rss+xml, application/xml, text/xml" } },
      8000
    );
    if (res.ok) {
      const xml = await res.text();
      const rawItems = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
      articles = rawItems.slice(0, limit).map((item) => {
        const title = decodeXmlEntities(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "");
        const link = decodeXmlEntities(item.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? "");
        const pubDate = decodeXmlEntities(item.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? "");
        const src = decodeXmlEntities(item.match(/<news:Source>([\s\S]*?)<\/news:Source>/i)?.[1] ?? "");
        return {
          title,
          source: src || "Global News",
          domain: link.replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
          publishedAt: pubDate ? new Date(pubDate).toISOString() : null,
          url: link,
        };
      });
    }
  } catch {
    // Fallback below
  }

  // Secondary: UN OCHA ReliefWeb Global Crisis & Policy Reports API
  if (articles.length === 0) {
    sourceLabel = "un-reliefweb-crisis-monitor";
    const rw = await fetchJson<{
      data?: Array<{
        id?: string;
        fields?: {
          title?: string;
          url?: string;
          date?: { created?: string };
          source?: Array<{ name?: string }>;
        };
      }>;
    }>(
      `https://api.reliefweb.int/v1/reports?appname=macrofin-x402&query[value]=${encodeURIComponent(query)}&limit=${limit}&preset=latest&fields[include][]=title&fields[include][]=url&fields[include][]=date.created&fields[include][]=source.name`,
      {},
      9000
    );
    articles = (rw.data ?? []).slice(0, limit).map((d) => ({
      title: d.fields?.title ?? "",
      source: d.fields?.source?.[0]?.name ?? "UN ReliefWeb",
      domain: "reliefweb.int",
      publishedAt: d.fields?.date?.created ?? null,
      url: d.fields?.url ?? `https://reliefweb.int/node/${d.id ?? ""}`,
    }));
  }

  let riskHits = 0;
  let easingHits = 0;
  for (const a of articles) {
    const lower = a.title.toLowerCase();
    for (const w of NEGATIVE_RISK_WORDS) if (lower.includes(w)) riskHits++;
    for (const w of POSITIVE_EASING_WORDS) if (lower.includes(w)) easingHits++;
  }

  const denom = Math.max(1, articles.length);
  const riskScore = Number(((easingHits - riskHits) / denom).toFixed(3));
  const sentimentSignal =
    riskScore <= -1.0 ? "high-negative-risk" : riskScore < 0 ? "mild-negative" : "neutral-positive";

  return {
    source: sourceLabel,
    query,
    timespan,
    averageTone: riskScore,
    sentimentSignal,
    count: articles.length,
    articles,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 7. OpenFDA Drug / Food / Medical Device Recall & Enforcement Intelligence
// ============================================================================

export async function fetchOpenFdaRecalls(categoryRaw?: string, queryRaw?: string, limitRaw?: string | number) {
  const cat = (categoryRaw || "drug").trim().toLowerCase();
  if (!["drug", "food", "device"].includes(cat)) {
    throw new ProviderValidationError("Invalid category. Use one of: drug, food, device");
  }
  const query = (queryRaw || "").trim();
  const limit = clampInt(limitRaw, 8, 1, 25);

  const params = new URLSearchParams({
    sort: "report_date:desc",
    limit: String(limit),
  });
  if (query) {
    const cleanQ = query.replace(/["\\]/g, "");
    params.set("search", `reason_for_recall:"${cleanQ}"+OR+product_description:"${cleanQ}"+OR+recalling_firm:"${cleanQ}"`);
  }

  const res = await fetchWithTimeout(
    `https://api.fda.gov/${cat}/enforcement.json?${params.toString()}`,
    { headers: { Accept: "application/json" } },
    11000
  );
  if (res.status === 404) {
    return {
      source: "openfda-enforcement-api",
      category: cat,
      query: query || null,
      count: 0,
      recalls: [],
      fetchedAt: new Date().toISOString(),
    };
  }
  if (!res.ok) {
    throw new Error(`OpenFDA HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    results?: Array<{
      recall_number?: string;
      classification?: string;
      status?: string;
      recalling_firm?: string;
      product_description?: string;
      reason_for_recall?: string;
      report_date?: string;
      state?: string;
      country?: string;
      voluntary_mandated?: string;
    }>;
  };

  const recalls = (data.results ?? []).slice(0, limit).map((r) => ({
    recallNumber: r.recall_number ?? "",
    classification: r.classification ?? "",
    status: r.status ?? "",
    reportDate: r.report_date ?? "",
    recallingFirm: r.recalling_firm ?? "",
    location: [r.state, r.country].filter(Boolean).join(", "),
    voluntaryOrMandated: r.voluntary_mandated ?? "",
    productDescription: (r.product_description ?? "").slice(0, 260),
    reasonForRecall: (r.reason_for_recall ?? "").slice(0, 320),
  }));

  return {
    source: "openfda-enforcement-api",
    category: cat,
    query: query || null,
    count: recalls.length,
    recalls,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 8. ClinicalTrials.gov v2 Structured Biotech & Pharma Trial Intelligence
// ============================================================================

export async function fetchClinicalTrials(
  conditionRaw?: string,
  interventionRaw?: string,
  statusRaw?: string,
  limitRaw?: string | number
) {
  const condition = (conditionRaw || "").trim();
  const intervention = (interventionRaw || "").trim();
  if (!condition && !intervention) {
    throw new ProviderValidationError("Provide at least 'condition' (e.g. 'lung cancer') or 'intervention' (e.g. 'semaglutide')");
  }
  const status = (statusRaw || "").trim().toUpperCase();
  const limit = clampInt(limitRaw, 8, 1, 20);

  const params = new URLSearchParams({ pageSize: String(limit) });
  if (condition) params.set("query.cond", condition);
  if (intervention) params.set("query.intr", intervention);
  if (status) params.set("filter.overallStatus", status);

  const data = await fetchJson<{
    studies?: Array<{
      protocolSection?: {
        identificationModule?: { nctId?: string; briefTitle?: string; organization?: { fullName?: string } };
        statusModule?: { overallStatus?: string; startDateStruct?: { date?: string }; primaryCompletionDateStruct?: { date?: string } };
        sponsorCollaboratorsModule?: { leadSponsor?: { name?: string; class?: string } };
        designModule?: { phases?: string[]; enrollmentInfo?: { count?: number; type?: string } };
        conditionsModule?: { conditions?: string[] };
      };
    }>;
  }>(`https://clinicaltrials.gov/api/v2/studies?${params.toString()}`, {}, 12000);

  const studies = (data.studies ?? []).slice(0, limit).map((s) => {
    const p = s.protocolSection ?? {};
    const nctId = p.identificationModule?.nctId ?? "";
    return {
      nctId,
      title: p.identificationModule?.briefTitle ?? "",
      status: p.statusModule?.overallStatus ?? "",
      phases: p.designModule?.phases ?? [],
      enrollment: p.designModule?.enrollmentInfo?.count ?? null,
      leadSponsor: p.sponsorCollaboratorsModule?.leadSponsor?.name ?? null,
      sponsorClass: p.sponsorCollaboratorsModule?.leadSponsor?.class ?? null,
      conditions: (p.conditionsModule?.conditions ?? []).slice(0, 5),
      startDate: p.statusModule?.startDateStruct?.date ?? null,
      primaryCompletionDate: p.statusModule?.primaryCompletionDateStruct?.date ?? null,
      url: nctId ? `https://clinicaltrials.gov/study/${nctId}` : "",
    };
  });

  return {
    source: "clinicaltrials-gov-v2",
    condition: condition || null,
    intervention: intervention || null,
    statusFilter: status || "ALL",
    count: studies.length,
    studies,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 9. Crossref + Europe PMC Scholarly Works & Citation Graph (150M+ DOIs)
// ============================================================================

export async function fetchOpenAlexWorks(queryRaw: string, sortRaw?: string, limitRaw?: string | number) {
  const query = (queryRaw || "").trim();
  if (!query || query.length < 2) {
    throw new ProviderValidationError("Provide a scholarly search 'query' (e.g. 'solid state battery', 'LLM reasoning')");
  }
  const sortKey =
    sortRaw === "cited_by_count:desc"
      ? "is-referenced-by-count"
      : sortRaw === "publication_date:desc"
        ? "published"
        : "relevance";
  const limit = clampInt(limitRaw, 8, 1, 20);

  try {
    const data = await fetchJson<{
      message?: {
        "total-results"?: number;
        items?: Array<{
          DOI?: string;
          title?: string[];
          "container-title"?: string[];
          "is-referenced-by-count"?: number;
          URL?: string;
          published?: { "date-parts"?: number[][] };
          author?: Array<{ given?: string; family?: string }>;
          type?: string;
        }>;
      };
    }>(
      `https://api.crossref.org/works?query=${encodeURIComponent(query)}&sort=${encodeURIComponent(sortKey)}&order=desc&rows=${limit}&mailto=xtladf8@gmail.com`,
      {},
      10000
    );

    const items = data.message?.items ?? [];
    const works = items.slice(0, limit).map((w) => {
      const dp = w.published?.["date-parts"]?.[0];
      return {
        doi: w.DOI ?? null,
        title: w.title?.[0] ?? "",
        type: w.type ?? null,
        publicationYear: dp?.[0] ?? null,
        citedByCount: w["is-referenced-by-count"] ?? 0,
        venue: w["container-title"]?.[0] ?? null,
        authors: (w.author ?? [])
          .map((a) => [a.given, a.family].filter(Boolean).join(" ").trim())
          .filter(Boolean)
          .slice(0, 6),
        url: w.URL ?? (w.DOI ? `https://doi.org/${w.DOI}` : null),
      };
    });

    return {
      source: "crossref-scholarly-api",
      query,
      sort: sortKey,
      totalMatching: data.message?.["total-results"] ?? works.length,
      count: works.length,
      works,
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    // Fallback: Europe PMC REST API (biomedical & multidisciplinary scholarly works)
    const epmc = await fetchJson<{
      hitCount?: number;
      resultList?: {
        result?: Array<{
          doi?: string;
          title?: string;
          pubYear?: string;
          citedByCount?: number;
          journalTitle?: string;
          authorString?: string;
          pmid?: string;
        }>;
      };
    }>(
      `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&pageSize=${limit}&format=json`,
      {},
      10000
    );
    const works = (epmc.resultList?.result ?? []).slice(0, limit).map((w) => ({
      doi: w.doi ?? null,
      title: w.title ?? "",
      type: "journal-article",
      publicationYear: w.pubYear ? Number.parseInt(w.pubYear, 10) : null,
      citedByCount: w.citedByCount ?? 0,
      venue: w.journalTitle ?? null,
      authors: (w.authorString ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6),
      url: w.doi ? `https://doi.org/${w.doi}` : w.pmid ? `https://europepmc.org/article/MED/${w.pmid}` : null,
    }));
    return {
      source: "europepmc-scholarly-api",
      query,
      sort: sortKey,
      totalMatching: epmc.hitCount ?? works.length,
      count: works.length,
      works,
      fetchedAt: new Date().toISOString(),
    };
  }
}

// ============================================================================
// 10. Global Natural Hazards Feed (USGS Earthquakes + NASA EONET Disasters)
// ============================================================================

export async function fetchGlobalHazardAlerts(minMagnitudeRaw?: string | number, limitRaw?: string | number) {
  const minMag = Math.max(2.5, Math.min(8.5, Number.parseFloat(String(minMagnitudeRaw ?? "4.5")) || 4.5));
  const limit = clampInt(limitRaw, 10, 1, 25);

  const [usgsRes, eonetRes] = await Promise.allSettled([
    fetchJson<{
      features?: Array<{
        id?: string;
        properties?: { mag?: number; place?: string; time?: number; tsunami?: number; alert?: string | null; url?: string };
        geometry?: { coordinates?: [number, number, number] };
      }>;
    }>(
      `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&limit=${limit}&minmagnitude=${minMag}&orderby=time`,
      {},
      11000
    ),
    fetchJson<{
      events?: Array<{
        id?: string;
        title?: string;
        categories?: Array<{ id?: string; title?: string }>;
        geometry?: Array<{ date?: string; coordinates?: unknown }>;
        link?: string;
      }>;
    }>(`https://eonet.gsfc.nasa.gov/api/v3/events?limit=${limit}&status=open`, {}, 11000),
  ]);

  const earthquakes =
    usgsRes.status === "fulfilled"
      ? (usgsRes.value.features ?? []).slice(0, limit).map((f) => ({
          id: f.id ?? "",
          magnitude: f.properties?.mag ?? null,
          place: f.properties?.place ?? "",
          timeUtc: f.properties?.time ? new Date(f.properties.time).toISOString() : null,
          tsunamiAlert: Boolean(f.properties?.tsunami),
          pagerAlert: f.properties?.alert ?? null,
          coordinates: f.geometry?.coordinates
            ? { lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], depthKm: f.geometry.coordinates[2] }
            : null,
          url: f.properties?.url ?? "",
        }))
      : [];

  const activeNaturalEvents =
    eonetRes.status === "fulfilled"
      ? (eonetRes.value.events ?? []).slice(0, limit).map((e) => ({
          id: e.id ?? "",
          title: e.title ?? "",
          categories: (e.categories ?? []).map((c) => c.title || c.id || "").filter(Boolean),
          latestDate: e.geometry?.[e.geometry.length - 1]?.date ?? null,
          url: e.link ?? "",
        }))
      : [];

  if (earthquakes.length === 0 && activeNaturalEvents.length === 0) {
    throw new Error("Both USGS and NASA EONET hazard feeds failed");
  }

  return {
    source: "usgs-earthquake-nasa-eonet",
    minMagnitude: minMag,
    earthquakeCount: earthquakes.length,
    activeEventCount: activeNaturalEvents.length,
    earthquakes,
    activeNaturalEvents,
    fetchedAt: new Date().toISOString(),
  };
}
