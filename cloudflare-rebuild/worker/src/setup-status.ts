import { canServe } from "./environment.ts";
import { verifyStaff, type AuthDatabase } from "./auth.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface Database extends AuthDatabase {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
}
interface Env {
  APP_ENV: string;
  ENABLE_PREVIEW_AUTH?: string;
  ENABLE_PREVIEW_STAFF?: string;
  ENABLE_PREVIEW_DELIVERY?: string;
  DB?: Database;
}
type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });

type Counts = {
  admins: number; agents: number; partners: number; missing_login: number; missing_prices: number;
  bank: number; contact: number; prices: number; insurers: number;
};
type Band = { kind: "direct" | "partner" | "year1" | "year2"; lo: number; hi: number };

// A single read-only D1 batch. Neither the credentials nor the setting values leave the database.
const countsQuery = `
  WITH accounts AS (
    SELECT a.id, a.role FROM auth_identities a JOIN auth_credentials c ON c.user_id=a.id WHERE a.is_active=1
  )
  SELECT
    (SELECT count(*) FROM accounts WHERE role='admin') AS admins,
    (SELECT count(*) FROM accounts WHERE role='agent') AS agents,
    count(*) AS partners,
    count(*) FILTER (WHERE NOT EXISTS (
      SELECT 1 FROM accounts a WHERE a.id=p.auth_user_id AND a.role='partner'
    )) AS missing_login,
    count(*) FILTER (WHERE NOT EXISTS (
      SELECT 1 FROM partner_price_ranges r WHERE r.partner_id=p.id AND r.is_active=1 AND r.minimum_age<=120
        AND typeof(r.minimum_age)='integer' AND typeof(r.maximum_age)='integer'
    )) AS missing_prices,
    EXISTS (SELECT 1 FROM service_settings WHERE kind='bank'
      AND length(trim(json_extract(value_json,'$.beneficiary')))>0
      AND length(trim(json_extract(value_json,'$.bankName')))>0
      AND length(trim(json_extract(value_json,'$.iban'))) BETWEEN 15 AND 34) AS bank,
    EXISTS (SELECT 1 FROM service_settings WHERE kind='contact'
      AND length(json_extract(value_json,'$.whatsappCountryCode')) BETWEEN 1 AND 5
      AND length(json_extract(value_json,'$.whatsappNumber')) BETWEEN 4 AND 20
      AND json_extract(value_json,'$.whatsappCountryCode') NOT GLOB '*[^0-9]*'
      AND json_extract(value_json,'$.whatsappNumber') NOT GLOB '*[^0-9]*') AS contact,
    (SELECT count(*) FROM insurance_price_ranges WHERE is_active=1 AND minimum_age<=120) AS prices,
    (SELECT count(*) FROM insurance_companies WHERE is_active=1) AS insurers
  FROM partners p WHERE p.is_active=1`;

// Only the union of the ages matters. Grouping by start age bounds the result to 4 × 121 rows.
const bandsQuery = `
  SELECT kind, lo, min(120, max(hi)) AS hi FROM (
    SELECT 'direct' AS kind, minimum_age AS lo, maximum_age AS hi
      FROM insurance_price_ranges WHERE is_active=1
    UNION ALL
    SELECT 'partner', r.minimum_age, r.maximum_age
      FROM partner_price_ranges r JOIN partners p ON p.id=r.partner_id
      WHERE r.is_active=1 AND p.is_active=1
        AND typeof(r.minimum_age)='integer' AND typeof(r.maximum_age)='integer'
    UNION ALL
    SELECT CASE WHEN r.duration_years=1 THEN 'year1' ELSE 'year2' END, r.min_age, r.max_age
      FROM insurance_cost_rates r JOIN insurance_companies c ON c.id=r.insurance_company_id
      WHERE r.is_active=1 AND c.is_active=1 AND r.effective_from<=?
        AND typeof(r.min_age)='integer' AND typeof(r.max_age)='integer'
  ) WHERE lo<=120 GROUP BY kind, lo`;

function ranges(covered: boolean[]): [number, number][] {
  const result: [number, number][] = [];
  for (let age = 0; age < covered.length; age++) {
    if (!covered[age]) continue;
    const start = age;
    while (covered[age + 1]) age++;
    result.push([start, age]);
  }
  return result;
}

export async function handleSetupStatus(request: Request, env: Env): Promise<Reply | null> {
  if (new URL(request.url).pathname !== "/api/admin/setup-status") return null;
  if (!canServe(env) || env.ENABLE_PREVIEW_AUTH !== "true" || env.ENABLE_PREVIEW_STAFF !== "true") return fail(404, "not_found");
  if (request.method !== "GET") return fail(405, "method_not_allowed");
  const db = env.DB;
  if (!db) return fail(503, "service_unavailable");
  try {
    const user = await verifyStaff(request, db, true);
    if (!user) return fail(401, "unauthenticated");
    if (user.role !== "admin") return fail(403, "forbidden");

    const asOf = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10); // Istanbul
    const [counts, bands] = await db.batch([
      db.prepare(countsQuery), db.prepare(bandsQuery).bind(asOf),
    ]) as [{ results: [Counts] }, { results: Band[] }];
    const c = counts.results[0];
    const mask = () => Array<boolean>(121).fill(false);
    const ages = { direct: mask(), partner: mask(), year1: mask(), year2: mask() };
    for (const band of bands.results) ages[band.kind].fill(true, band.lo, band.hi + 1);
    const offered = ages.direct.map((direct, age) => direct || ages.partner[age]);
    const costs = (covered: boolean[]) => ({
      covered: ranges(covered),
      missing: ranges(offered.map((sold, age) => sold && !covered[age])),
    });
    return { status: 200, body: {
      success: true, asOf,
      accounts: { admins: c.admins, agents: c.agents },
      settings: { bank: c.bank === 1, whatsapp: c.contact === 1 },
      publicPrices: { count: c.prices, covered: ranges(ages.direct) },
      partners: { active: c.partners, withoutAccount: c.missing_login, withoutPrices: c.missing_prices },
      insurers: { active: c.insurers, year1: costs(ages.year1), year2: costs(ages.year2) },
      deliveryEnabled: env.ENABLE_PREVIEW_DELIVERY === "true",
    } };
  } catch { return fail(503, "service_unavailable"); }
}
