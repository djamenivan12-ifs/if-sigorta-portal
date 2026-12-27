// Period receipts and refunds are distinct from today's cumulative insurer funds.
// Integer minor units, in a single read snapshot, using Istanbul dates throughout.
interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
interface Database { prepare(sql: string): Statement }
const fail = (status: number, error: string) => ({status,body:{success:false,error}});
const summaryQuery = `
WITH filter AS (SELECT ? AS start,? AS end,? AS today,? AS company),
selected AS (
  SELECT r.id,r.status,r.insurance_company_id,r.actual_insurance_cost_minor AS cost,
         date(r.insurance_company_selected_at,'+3 hours') AS cost_day,
         p.id AS payment_id,p.expected_amount_minor AS amount,date(p.verified_at,'+3 hours') AS paid_day
  FROM insurance_requests r CROSS JOIN filter
  LEFT JOIN payments p ON p.request_id=r.id AND p.status='confirmed'
  WHERE filter.company='' OR r.insurance_company_id=filter.company
),
returns_by_payment AS (
  SELECT f.payment_id,
         sum(CASE WHEN f.refund_date BETWEEN filter.start AND filter.end
           AND (v.refund_id IS NULL OR date(v.voided_at,'+3 hours')>filter.end) THEN f.amount_minor ELSE 0 END) AS refunded,
         sum(CASE WHEN v.refund_id IS NULL THEN f.amount_minor ELSE 0 END) AS active
  FROM client_refunds f CROSS JOIN filter LEFT JOIN client_refund_voids v ON v.refund_id=f.id
  GROUP BY f.payment_id
),
cash AS (
  SELECT coalesce(sum(e.amount_minor) FILTER (WHERE e.kind='deposit'),0) AS deposits,
         coalesce(sum(e.amount_minor) FILTER (WHERE e.kind='withdrawal' AND v.entry_id IS NULL),0) AS withdrawals
  FROM insurer_cash_entries e CROSS JOIN filter
  LEFT JOIN insurer_withdrawal_cancellations v ON v.entry_id=e.id
  WHERE e.entry_date<=filter.today AND (filter.company='' OR e.company_id=filter.company)
),
totals AS (
  SELECT coalesce(sum(CASE WHEN s.paid_day BETWEEN filter.start AND filter.end THEN s.amount ELSE 0 END),0) AS collected,
         coalesce(sum(f.refunded),0) AS refunds,
         coalesce(sum(CASE WHEN s.status='policy_available' THEN
           (CASE WHEN s.paid_day BETWEEN filter.start AND filter.end THEN s.amount ELSE 0 END)-coalesce(f.refunded,0)
           ELSE 0 END),0) AS policyRevenue,
         coalesce(sum(s.cost) FILTER (WHERE s.status='policy_available' AND s.paid_day BETWEEN filter.start AND filter.end),0) AS policyCost,
         coalesce(sum(s.cost) FILTER (WHERE s.status='policy_available' AND s.cost_day<=filter.today),0) AS consumed,
         coalesce(sum(s.cost) FILTER (WHERE s.status='policy_preparation'),0) AS committed,
         count(*) FILTER (WHERE s.status='policy_preparation' AND typeof(s.cost)<>'integer') AS incompleteCommitments,
         count(*) FILTER (WHERE s.status='policy_available' AND (s.insurance_company_id IS NULL
           OR s.cost_day IS NULL OR typeof(s.cost)<>'integer')) AS incompleteCosts,
         count(*) FILTER (WHERE s.status='policy_available' AND s.payment_id IS NULL) AS unpaidPolicies,
         count(*) FILTER (WHERE s.payment_id IS NOT NULL AND s.paid_day IS NULL) AS undatedPayments,
         count(*) FILTER (WHERE s.status='cancelled' AND s.amount>coalesce(f.active,0)) AS cancelledWithBalance
  FROM selected s CROSS JOIN filter LEFT JOIN returns_by_payment f ON f.payment_id=s.payment_id
)
SELECT totals.*,cash.*,
       (filter.company='' OR EXISTS(SELECT 1 FROM insurance_companies c WHERE c.id=filter.company)) AS found
FROM filter CROSS JOIN totals CROSS JOIN cash`;

const validDay = (v:string) => /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;

// Called only after handleAccounting has checked the active administrator session.
export async function summary(db:Database,params:URLSearchParams) {
  const today=new Date(Date.now()+10800000).toISOString().slice(0,10);
  const from=params.get("from")??today.slice(0,8)+"01",to=params.get("to")??today;
  const company=params.get("company")??"";
  if(!validDay(from)||!validDay(to)||from>to||to>today||!/^[-a-zA-Z0-9_]{0,128}$/.test(company))return fail(400,"invalid_filter");
  const totals=await db.prepare(summaryQuery).bind(from,to,today,company).first<Record<string,number>>();
  if(!totals||!Object.values(totals).every(Number.isSafeInteger))return fail(503,"invalid_totals");
  if(!totals.found)return fail(404,"company_not_found");
  const {collected,refunds,policyRevenue,policyCost,deposits,withdrawals,committed,consumed,
    incompleteCosts,incompleteCommitments,unpaidPolicies,undatedPayments,cancelledWithBalance}=totals;
  const net=collected-refunds,margin=policyRevenue-policyCost,available=deposits-withdrawals-consumed;
  if(![net,margin,available].every(Number.isSafeInteger))return fail(503,"invalid_totals");
  return {status:200,body:{
    success:true,from,to,today,company,
    period:{collected:undatedPayments?null:collected,refunds,net:undatedPayments?null:net,
      policyRevenue:undatedPayments||unpaidPolicies?null:policyRevenue,
      policyCost:incompleteCosts||undatedPayments||unpaidPolicies?null:policyCost,
      margin:incompleteCosts||undatedPayments||unpaidPolicies?null:margin},
    current:{deposits,withdrawals,consumed:incompleteCosts?null:consumed,committed:incompleteCommitments?null:committed,
      available:incompleteCosts?null:available},
    checks:{incompleteCosts,incompleteCommitments,unpaidPolicies,undatedPayments,cancelledWithBalance}
  }};
}

export async function refundable(db:Database,params:URLSearchParams) {
  const code=(params.get("code")??"").trim().toUpperCase();
  if(code&&!/^[A-Z0-9_-]{1,64}$/.test(code))return fail(400,"invalid_code");
  const raw=params.get("offset")??"0";
  if(!/^\d{1,6}$/.test(raw))return fail(400,"invalid_pagination");
  const {results}=await db.prepare(
    "SELECT p.id AS paymentId,r.request_code AS requestCode,date(p.verified_at,'+3 hours') AS paidOn,"+
    "p.expected_amount_minor-coalesce(sum(f.amount_minor) FILTER (WHERE v.refund_id IS NULL),0) AS remaining "+
    "FROM payments p JOIN insurance_requests r ON r.id=p.request_id "+
    "LEFT JOIN client_refunds f ON f.payment_id=p.id LEFT JOIN client_refund_voids v ON v.refund_id=f.id "+
    "WHERE p.status='confirmed' AND p.verified_at IS NOT NULL AND "+(code?"r.request_code=?":"r.status='cancelled'")+
    " GROUP BY p.id HAVING remaining>0 ORDER BY p.verified_at DESC,p.id LIMIT 51 OFFSET ?"
  ).bind(...(code?[code]:[]),Number(raw)).all<{remaining:number;paidOn:string|null}>();
  if(results.some(r=>!r.paidOn||!Number.isSafeInteger(r.remaining)))return fail(503,"invalid_totals");
  return {status:200,body:{success:true,rows:results.slice(0,50),more:results.length>50}};
}
