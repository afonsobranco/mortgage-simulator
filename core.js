/* Mortgage Simulator: pure calculation logic (no DOM). */
import { RULES } from './rules.js';
export { RULES };

/* ---------- Numbers and formatting (pt-PT) ---------- */
const NBSP = ' ';
export const round2 = x => Math.round((x + Number.EPSILON * Math.sign(x)) * 100) / 100;

/** Parse "1 234,56", "1.234,56", "1234.56", "3,15 %"... `money` treats a lone dot followed by
    exactly three digits as a thousands separator ("250.000" = 250 000). */
export function parseNum(v, { money = false } = {}) {
  if (typeof v === 'number') return v;
  if (v == null) return NaN;
  let s = String(v).trim().replace(/[\s  €%]/g, '');
  if (!s) return NaN;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) {
    const dec = lc > ld ? ',' : '.';
    s = s.split(dec === ',' ? '.' : ',').join('').replace(dec, '.');
  } else if (lc >= 0) {
    s = s.match(/,/g).length > 1 ? s.split(',').join('') : s.replace(',', '.');
  } else if (ld >= 0) {
    const dots = s.match(/\./g).length;
    if (dots > 1 || (money && /^-?\d{1,3}\.\d{3}$/.test(s))) s = s.split('.').join('');
  }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  return Number(s);
}

/** pt-PT number with a non-breaking space as the thousands separator, also for 4-digit numbers. */
export function fmt(n, min = 2, max = min) {
  if (!Number.isFinite(n)) return '–';
  const neg = n < 0 && round2(Math.abs(n)) !== 0;
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: false });
  const [i, d] = s.split('.');
  const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return (neg ? '−' : '') + g + (d ? ',' + d : '');
}
export const eur = (n, d = 2) => fmt(n, d) + NBSP + '€';
export const eur0 = n => fmt(n, 0) + NBSP + '€';
export const pct = (x, d = 2) => fmt(x * 100, d) + NBSP + '%';  // x as a fraction
export const pp = (x, d = 3) => fmt(x, 0, d) + NBSP + '%';      // x already in percent (e.g. a rate input)

/* ---------- Dates (year-month only) ---------- */
export function ym(y, m) { return `${y}-${String(m).padStart(2, '0')}`; }
export function parseYm(s) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(s || ''));
  return m && +m[2] >= 1 && +m[2] <= 12 ? { y: +m[1], m: +m[2] } : null;
}
export function addMonths(s, k) {
  const p = parseYm(s); if (!p) return null;
  const t = p.y * 12 + (p.m - 1) + k;
  return ym(Math.floor(t / 12), (t % 12) + 1);
}
export function monthsBetween(a, b) { const p = parseYm(a), q = parseYm(b); return p && q ? (q.y - p.y) * 12 + (q.m - p.m) : NaN; }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function ymLabel(s) { const p = parseYm(s); return p ? `${MON[p.m - 1]} ${p.y}` : '–'; }
export function nextMonth(d = new Date()) { return addMonths(ym(d.getFullYear(), d.getMonth() + 1), 1); }

/* ---------- Taxes at purchase ---------- */
function tableTax(table, v) {
  if (!(v > 0)) return 0;
  for (const [lim, rate, ded] of table.rows) if (v <= lim) return Math.max(0, round2(v * rate - ded));
  for (const [lim, rate] of table.flat) if (v <= lim) return round2(v * rate);
  return 0;
}
/** IMT on value v. purpose: 'hpp' | 'secondary' | 'rental'. youngShare: share of the purchase made by buyers
    aged 35 or under (0, 0.5 or 1), only for a primary home. */
export function imt(v, purpose = 'hpp', youngShare = 0, R = RULES) {
  if (purpose !== 'hpp') return tableTax(R.imt.other, v);
  const s = Math.min(1, Math.max(0, youngShare || 0));
  return round2(s * tableTax(R.imt.young, v) + (1 - s) * tableTax(R.imt.hpp, v));
}
/** Imposto do Selo verba 1.1 on the purchase, with the young-buyer deduction (CIS art. 7.º-A). */
export function stampPurchase(v, purpose = 'hpp', youngShare = 0, R = RULES) {
  if (!(v > 0)) return 0;
  const full = v * R.stampDuty.purchase;
  let ded = 0;
  if (purpose === 'hpp' && youngShare > 0 && v <= R.young.partialLimit) ded = youngShare * Math.min(full, R.young.fullLimit * R.stampDuty.purchase);
  return round2(full - ded);
}
/** Imposto do Selo verba 17.1 on the loan amount, by term. */
export function stampLoan(amount, termMonths, R = RULES) {
  if (!(amount > 0) || !(termMonths > 0)) return 0;
  const sd = R.stampDuty;
  const rate = termMonths < 12 ? sd.loanPerMonthUnder1y * termMonths : termMonths < 60 ? sd.loan1to5y : sd.loan5yPlus;
  return round2(amount * rate);
}
export function interestStampApplies(purpose, R = RULES) { return !R.stampDuty.interestExemptPurposes.includes(purpose); }

/* ---------- Annuity maths ---------- */
/** French-method payment for balance b, monthly rate r, n payments. */
export function annuity(b, r, n) {
  if (!(n > 0)) return b;
  if (Math.abs(r) < 1e-12) return b / n;
  return b * r / (1 - Math.pow(1 + r, -n));
}
/** Number of payments of p needed to repay b at monthly rate r (fractional). */
export function nper(b, r, p) {
  if (!(b > 0)) return 0;
  if (Math.abs(r) < 1e-12) return b / p;
  const x = 1 - b * r / p;
  return x <= 0 ? Infinity : -Math.log(x) / Math.log(1 + r);
}

/* ---------- Rate paths ---------- */
/** Euribor (in %) for each contract year index (0 = first year). Year 1 always uses the value entered;
    scenarios apply from year 2. custom: array of values for years 2..; blank (null/NaN) repeats the year before. */
export function euriborPath(base, years, scenario = 'flat', custom = [], shockPp = 0) {
  const out = [];
  for (let y = 0; y < years; y++) {
    let v = base;
    if (y > 0) {
      if (scenario === 'up') v = base + 1;
      else if (scenario === 'down') v = base - 1;
      else if (scenario === 'custom') { const c = custom[y - 1]; v = Number.isFinite(c) ? c : out[y - 1] - shockPp; }
    }
    out.push(v + shockPp);
  }
  return out;
}

/** Shock (pp) for the DSTI stress test, by original term and rate type. */
export function stressShock(loan, R = RULES) {
  if (loan.type === 'fixed') return 0;
  const years = loan.termMonths / 12;
  for (const [lim, s] of R.bdp.shock) if (years <= lim) return s;
  return 0;
}

/* ---------- Schedule ---------- */
/**
 * loan: { amount, termMonths, type: 'variable'|'fixed'|'mixed', indexMonths: 3|6|12, euribor, spread,
 *         fixedRate, fixedYears, interestStamp: bool, start: 'YYYY-MM' (first payment), insurance: €/month }
 * opts: { path: Euribor % per contract year, extras: [{ month, amount }], mode: 'payment'|'term', waiveVariableFee: bool }
 * Rates in % (3.15 = 3,15 %). The rate is reviewed every indexMonths (variable) or, for mixed loans, from the end
 * of the fixed period on. On each review the payment is recalculated over the remaining months.
 */
export function schedule(loan, opts = {}, R = RULES) {
  const N = Math.max(1, Math.round(loan.termMonths));
  const years = Math.ceil(N / 12);
  const path = opts.path || euriborPath(loan.euribor, years);
  const P = [3, 6, 12].includes(+loan.indexMonths) ? +loan.indexMonths : 6;
  const fixedM = loan.type === 'fixed' ? Infinity : loan.type === 'mixed' ? Math.max(0, Math.round((loan.fixedYears || 0) * 12)) : 0;
  const extrasBy = new Map();
  for (const e of opts.extras || []) if (e.amount > 0 && e.month >= 0) extrasBy.set(e.month, (extrasBy.get(e.month) || 0) + e.amount);
  const stampRate = loan.interestStamp ? R.stampDuty.interest : 0;
  const ins = Math.max(0, loan.insurance || 0);
  const waiveFrom = opts.waiveVariableFee ? R.earlyRepayment.variableWaiverFrom : null;

  const rows = [];
  let bal = round2(loan.amount), n = N, pay = 0, rate = NaN, r = 0;
  const rateAt = m => {
    if (m < fixedM) return loan.fixedRate;
    const idx = path[Math.min(path.length - 1, Math.floor(m / 12))];
    return Math.max(0, idx + (loan.spread || 0));
  };
  const isReview = m => m === 0 || (m >= fixedM && (m - fixedM) % P === 0 && fixedM !== Infinity);
  for (let m = 0; bal > 0.004 && m < N + 600; m++) {
    let changed = false;
    if (isReview(m)) { const nr = rateAt(m); if (nr !== rate || m === 0) { rate = nr; r = rate / 1200; changed = true; } }
    if (changed || pay === 0) pay = round2(annuity(bal, r, n));
    const interest = round2(bal * r);
    let principal = n <= 1 ? bal : Math.min(bal, round2(pay - interest));
    if (principal < 0) principal = 0;
    const payment = round2(interest + principal);
    const stamp = round2(interest * stampRate);
    bal = round2(bal - principal);
    n -= 1;
    const row = { m, date: addMonths(loan.start, m), rate, fixed: m < fixedM, payment, interest, principal, stamp, insurance: ins, extra: 0, fee: 0, feeStamp: 0, balance: bal };
    const ex = extrasBy.get(m);
    if (ex && bal > 0) {
      const amt = round2(Math.min(ex, bal));
      const date = row.date;
      let feeRate = row.fixed ? R.earlyRepayment.fixed : R.earlyRepayment.variable;
      if (!row.fixed && waiveFrom && date >= waiveFrom) feeRate = 0;
      row.extra = amt; row.fee = round2(amt * feeRate); row.feeStamp = round2(row.fee * R.stampDuty.fees);
      bal = round2(bal - amt); row.balance = bal;
      if (bal > 0) {
        if (opts.mode === 'term') { n = Math.max(1, Math.ceil(nper(bal, r, pay) - 1e-9)); }
        else pay = round2(annuity(bal, r, n));
      }
    }
    rows.push(row);
    if (n <= 0 && bal > 0) n = 1; // rounding leftovers go into one more payment
  }
  return rows;
}

export function totals(rows, upfront = 0) {
  const t = { months: rows.length, interest: 0, stamp: 0, principal: 0, insurance: 0, extra: 0, fees: 0, payments: 0 };
  for (const x of rows) {
    t.interest += x.interest; t.stamp += x.stamp; t.principal += x.principal; t.insurance += x.insurance;
    t.extra += x.extra; t.fees += x.fee + x.feeStamp; t.payments += x.payment + x.stamp;
  }
  for (const k of Object.keys(t)) if (k !== 'months') t[k] = round2(t[k]);
  t.totalPaid = round2(t.payments + t.insurance + t.extra + t.fees);   // everything paid after signing
  t.totalCost = round2(t.totalPaid + upfront);                        // plus one-off fees and loan stamp duty
  t.end = rows.length ? rows[rows.length - 1].date : null;
  return t;
}

/** Group monthly rows by contract year. */
export function byYear(rows) {
  const out = [];
  for (const x of rows) {
    const y = Math.floor(x.m / 12);
    if (!out[y]) out[y] = { year: y + 1, from: x.date, to: x.date, payment: 0, interest: 0, principal: 0, stamp: 0, insurance: 0, extra: 0, fees: 0, balance: 0, rows: [] };
    const o = out[y];
    o.to = x.date; o.payment += x.payment; o.interest += x.interest; o.principal += x.principal; o.stamp += x.stamp;
    o.insurance += x.insurance; o.extra += x.extra; o.fees += x.fee + x.feeStamp; o.balance = x.balance; o.rows.push(x);
  }
  return out.filter(Boolean).map(o => { for (const k of ['payment', 'interest', 'principal', 'stamp', 'insurance', 'extra', 'fees']) o[k] = round2(o[k]); return o; });
}

/* ---------- TAEG (indicative) ---------- */
/** Annual rate X such that the amount drawn equals the present value of everything paid (DL 74-A/2017, annex),
    with time in years from signing (payment k at k/12). upfrontCosts are paid at signing. */
export function taeg(amount, upfrontCosts, rows) {
  const flows = rows.map((x, i) => ({ t: (i + 1) / 12, v: x.payment + x.stamp + x.insurance + x.extra + x.fee + x.feeStamp }));
  const net = amount - upfrontCosts;
  if (!(net > 0) || !flows.length) return NaN;
  const f = X => flows.reduce((s, c) => s + c.v * Math.pow(1 + X, -c.t), 0) - net;
  let lo = -0.99, hi = 1;
  if (f(lo) < 0 || f(hi) > 0) return NaN;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/* ---------- Purchase and loan summary ---------- */
/** Derive the loan amount and down payment from the inputs. */
export function loanAmounts(s) {
  const price = s.price > 0 ? s.price : 0;
  let amount, down;
  if (s.amountMode === 'loan') { amount = Math.max(0, s.loanAmount || 0); down = Math.max(0, price - amount); }
  else { down = Math.min(price, Math.max(0, s.down || 0)); amount = Math.max(0, price - down); }
  const base = s.appraisal > 0 ? Math.min(price, s.appraisal) : price;
  return { price, amount: round2(amount), down: round2(down), ltv: base > 0 ? amount / base : NaN, ltvBase: base };
}
export function loanFromState(s, overrides = {}) {
  const a = loanAmounts(s);
  return Object.assign({
    amount: a.amount, termMonths: Math.round((s.termYears || 0) * 12), type: s.type, indexMonths: +s.indexMonths,
    euribor: s.euribor, spread: s.spread, fixedRate: s.fixedRate, fixedYears: s.fixedYears,
    interestStamp: !!s.interestStamp, start: s.start, insurance: (s.insLife || 0) + (s.insHome || 0),
  }, overrides);
}
export function upfront(s, R = RULES) {
  const a = loanAmounts(s);
  const young = s.purpose === 'hpp' ? (s.youngShare || 0) : 0;
  const t = {
    down: a.down, imt: imt(a.price, s.purpose, young, R), stampPurchase: stampPurchase(a.price, s.purpose, young, R),
    stampLoan: stampLoan(a.amount, Math.round((s.termYears || 0) * 12), R),
    fees: round2((s.feeDossier || 0) + (s.feeValuation || 0) + (s.feeOther || 0)),
  };
  t.taxes = round2(t.imt + t.stampPurchase + t.stampLoan);
  t.cash = round2(t.down + t.taxes + t.fees);
  t.loanCosts = round2(t.fees + t.stampLoan); // the costs counted in the TAEG and total cost
  return t;
}

/** Monthly payment the DSTI test uses: index raised by the BdP shock (variable phase), constant-payment view =
    the highest payment over the life. Returns { shock, payment } with payment including stamp duty on interest. */
export function stressPayment(loan, R = RULES) {
  const shock = stressShock(loan, R);
  const years = Math.ceil(loan.termMonths / 12);
  const rows = schedule(loan, { path: euriborPath(loan.euribor, years, 'flat', [], shock) }, R);
  let max = 0;
  for (const x of rows.slice(0, -1).length ? rows.slice(0, -1) : rows) max = Math.max(max, x.payment + x.stamp);
  return { shock, payment: round2(max) };
}

/** Income used for the DSTI: reduced by incomeCut for the contract years after age 70. */
export function dstiIncome(income, age, termYears, R = RULES) {
  if (!(age > 0) || !(termYears > 0)) return income;
  const yearsUnder = Math.min(termYears, Math.max(0, R.bdp.incomeCutAge - age + 1));
  const x1 = yearsUnder / termYears;
  return income * (x1 + (1 - x1) * (1 - R.bdp.incomeCut));
}
export function maxMaturity(age, R = RULES) {
  if (!(age > 0)) return null;
  for (const [lim, yrs] of R.bdp.maturity) if (age <= lim) return yrs;
  return null;
}

/* ---------- Early repayment ---------- */
/** extras spec: { kind: 'once'|'yearly', amount, date: 'YYYY-MM', until?: 'YYYY-MM' } -> [{ month, amount }] */
export function extrasFrom(spec, start, termMonths) {
  if (!spec || !(spec.amount > 0)) return [];
  const m0 = monthsBetween(start, spec.date);
  if (!Number.isFinite(m0) || m0 < 0 || m0 >= termMonths) return [];
  if (spec.kind !== 'yearly') return [{ month: m0, amount: spec.amount }];
  const out = [];
  for (let m = m0; m < termMonths; m += 12) out.push({ month: m, amount: spec.amount });
  return out;
}
export function earlyRepayment(loan, spec, opts = {}, R = RULES) {
  const years = Math.ceil(loan.termMonths / 12);
  const path = opts.path || euriborPath(loan.euribor, years);
  const extras = extrasFrom(spec, loan.start, loan.termMonths);
  const base = schedule(loan, { path }, R);
  const bt = totals(base);
  const run = mode => {
    const rows = schedule(loan, { path, extras, mode, waiveVariableFee: opts.waiveVariableFee }, R);
    const t = totals(rows);
    const first = extras.length ? extras[0].month : -1;
    const after = rows[first + 1];
    const beforeRow = base[first + 1];
    return {
      rows, totals: t, end: t.end, months: rows.length,
      paymentAfter: after ? round2(after.payment + after.stamp) : 0,
      paymentBefore: beforeRow ? round2(beforeRow.payment + beforeRow.stamp) : 0,
      interestSaved: round2((bt.interest + bt.stamp) - (t.interest + t.stamp)),
      fee: t.fees, repaid: t.extra,
      monthsSaved: base.length - rows.length,
      netSaving: round2((bt.interest + bt.stamp) - (t.interest + t.stamp) - t.fees),
    };
  };
  return { base, baseTotals: bt, extras, payment: run('payment'), term: run('term') };
}

/* ---------- Compare offers ---------- */
/** offers: [{ name, type, spread, fixedRate, fixedYears, fees, insurance }] on the same amount, term and Euribor. */
export function compareOffers(s, offers, R = RULES) {
  const a = loanAmounts(s);
  const termMonths = Math.round((s.termYears || 0) * 12);
  const sl = stampLoan(a.amount, termMonths, R);
  const res = offers.map(o => {
    const loan = loanFromState(s, { type: o.type, spread: o.spread, fixedRate: o.fixedRate, fixedYears: o.fixedYears, insurance: o.insurance || 0 });
    if (!(loan.amount > 0) || !(termMonths > 0) || !validRates(loan) || Object.keys(validateOffer(o, s.termYears)).length) return { ...o, ok: false };
    const rows = schedule(loan, {}, R);
    const up = round2((o.fees || 0) + sl);
    const t = totals(rows, up);
    return { ...o, ok: true, first: round2(rows[0].payment + rows[0].stamp), firstTotal: round2(rows[0].payment + rows[0].stamp + rows[0].insurance),
      tan: rows[0].rate, interest: round2(t.interest + t.stamp), totalCost: t.totalCost, taeg: taeg(loan.amount, up, rows) };
  });
  const ok = res.filter(x => x.ok);
  const best = ok.length ? ok.reduce((b, x) => (x.totalCost < b.totalCost ? x : b)) : null;
  for (const x of res) { x.best = x === best; x.diff = best && x.ok ? round2(x.totalCost - best.totalCost) : NaN; }
  return res;
}
export function validRates(loan) {
  const fin = v => Number.isFinite(v);
  if (loan.type === 'fixed') return fin(loan.fixedRate) && loan.fixedRate >= 0;
  if (loan.type === 'mixed' && !(fin(loan.fixedRate) && loan.fixedRate >= 0 && loan.fixedYears > 0)) return false;
  return fin(loan.euribor) && fin(loan.spread);
}

/* ---------- Validation ---------- */
/** Ranges the inputs accept. Anything outside is an error shown under the field, never clamped. */
export const LIMITS = {
  price: [0, 50e6], term: [1, 50], fixedRate: [0, 25], euribor: [-2, 15], spread: [0, 15],
  insurance: [0, 10000], fee: [0, 10e6], income: [0, 1e6], debt: [0, 1e6], age: [18, 100],
};
const AMT_FIELDS = ['price', 'down', 'loanAmount', 'appraisal'];
/** Fields that only feed the affordability card: an error there does not block the payment. */
export const AFFORD_FIELDS = ['income', 'age', 'otherDebt'];
const isBlank = v => v === null || v === undefined || v === '';
/** One number check. opts: required, gt (must be above), min, max, int, blank (message when required and empty), fmtV (formatter for messages). */
function numCheck(v, o = {}) {
  const f = o.fmtV || (x => fmt(x, 0, 2));
  if (isBlank(v)) return o.required ? (o.blank || 'Enter a value.') : '';
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'Enter a number.';
  if (o.gt !== undefined && !(v > o.gt)) return o.gtMsg || `Must be above ${f(o.gt)}.`;
  if (o.min !== undefined && v < o.min) return o.min === 0 ? 'Can’t be negative.' : `Must be at least ${f(o.min)}.`;
  if (o.max !== undefined && v > o.max) return `Can’t be more than ${f(o.max)}.`;
  if (o.int && !Number.isInteger(v)) return 'Use a whole number.';
  return '';
}
const eurV = x => fmt(x, 0, 2) + NBSP + '€';
const pctV = x => fmt(x, 0, 2) + NBSP + '%';
/** Check every input of the loan. Returns { [stateKey]: message } with only the fields that are wrong (empty object = all fine).
    Only fields that are in use are checked (the down payment or the loan amount, the fixed rate for fixed and mixed...). */
export function validateState(s) {
  const e = {}, put = (k, m) => { if (m) e[k] = m; };
  const L = LIMITS;
  put('price', numCheck(s.price, { required: true, blank: 'Enter the property price.', gt: 0, gtMsg: 'The price must be above 0 €.', max: L.price[1], fmtV: eurV }));
  const priceOk = !e.price && s.price > 0;
  if (s.amountMode === 'loan') {
    put('loanAmount', numCheck(s.loanAmount, { required: true, blank: 'Enter the loan amount.', gt: 0, gtMsg: 'The loan must be above 0 €.', fmtV: eurV }));
    if (!e.loanAmount && priceOk && s.loanAmount > s.price) e.loanAmount = `Can’t be more than the price (${eurV(s.price)}).`;
  } else {
    put('down', numCheck(s.down, { required: true, blank: 'Enter the down payment, or 0.', min: 0, fmtV: eurV }));
    if (!e.down && priceOk) {
      if (s.down > s.price) e.down = `Can’t be more than the price (${eurV(s.price)}).`;
      else if (s.down === s.price) e.down = 'Must be below the price: nothing is left to borrow.';
    }
  }
  put('appraisal', numCheck(s.appraisal, { gt: 0, gtMsg: 'Must be above 0 €, or leave empty.', max: L.price[1], fmtV: eurV }));
  put('termYears', numCheck(s.termYears, { required: true, blank: 'Enter the term, 1 to 50 years.', min: L.term[0], max: L.term[1], fmtV: x => `${fmt(x, 0, 2)} years` }));
  if (e.termYears && !isBlank(s.termYears) && Number.isFinite(s.termYears)) e.termYears = 'Enter 1 to 50 years.';
  const termOk = !e.termYears && s.termYears >= 1;
  if (!parseYm(s.start)) e.start = 'Pick the month of the first payment.';
  if (s.type !== 'variable') {
    put('fixedRate', numCheck(s.fixedRate, { required: true, blank: 'Enter the fixed rate.', min: L.fixedRate[0], max: L.fixedRate[1], fmtV: pctV }));
  }
  if (s.type === 'mixed') {
    put('fixedYears', numCheck(s.fixedYears, { required: true, blank: 'Enter the fixed years.', gt: 0, gtMsg: 'Must be above 0 years.' }));
    if (!e.fixedYears && termOk && s.fixedYears >= s.termYears) e.fixedYears = `Must be shorter than the term (${fmt(s.termYears, 0, 2)} years).`;
  }
  if (s.type !== 'fixed') {
    put('euribor', numCheck(s.euribor, { required: true, blank: 'Enter the Euribor.', min: L.euribor[0], max: L.euribor[1], fmtV: pctV }));
    if (e.euribor && !isBlank(s.euribor) && Number.isFinite(s.euribor)) e.euribor = `Enter ${fmt(L.euribor[0], 0, 0)} to ${L.euribor[1]} %.`;
    put('spread', numCheck(s.spread, { required: true, blank: 'Enter the spread.', min: L.spread[0], max: L.spread[1], fmtV: pctV }));
  }
  for (const k of ['insLife', 'insHome']) put(k, numCheck(s[k], { min: 0, max: L.insurance[1], fmtV: x => `${eurV(x)} a month` }));
  for (const k of ['feeDossier', 'feeValuation', 'feeOther']) put(k, numCheck(s[k], { min: 0, max: L.fee[1], fmtV: eurV }));
  put('income', numCheck(s.income, { gt: 0, gtMsg: 'Must be above 0 €, or leave empty.', max: L.income[1], fmtV: eurV }));
  put('otherDebt', numCheck(s.otherDebt, { min: 0, max: L.debt[1], fmtV: eurV }));
  put('age', numCheck(s.age, { int: true, min: L.age[0], max: L.age[1] }));
  if (e.age && !isBlank(s.age) && Number.isFinite(s.age) && Number.isInteger(s.age)) e.age = `Enter an age from ${L.age[0]} to ${L.age[1]}.`;
  return e;
}
/** True when some field that feeds the payment is wrong (the affordability fields do not count). */
export const blockingErrors = e => Object.keys(e).filter(k => !AFFORD_FIELDS.includes(k));
/** The first field in the order the form shows them, for "go to the first error". */
export const FIELD_ORDER = ['price', 'down', 'loanAmount', 'appraisal', 'termYears', 'start', 'fixedRate', 'fixedYears', 'euribor', 'spread', 'insLife', 'insHome', 'feeDossier', 'feeValuation', 'feeOther', 'income', 'age', 'otherDebt'];
export const hasAmountError = e => AMT_FIELDS.some(k => e[k]);

/** Early repayment: amount and month. loanAmount and the contract's first and last payment bound them. */
export function validateEarly(er, loanAmount, start, termMonths) {
  const e = {};
  const a = er.amount;
  if (typeof a === 'number' && !Number.isFinite(a)) e.amount = 'Enter a number.';
  else if (isBlank(a) || !(a > 0)) e.amount = 'Enter an amount above 0 €.';
  else if (loanAmount > 0 && a > loanAmount + 0.005) e.amount = `Can’t be more than the loan (${eurV(loanAmount)}).`;
  const m0 = monthsBetween(start, er.date);
  if (!parseYm(er.date)) e.date = 'Pick a month.';
  else if (m0 < 0) e.date = `Can’t be before the first payment (${ymLabel(start)}).`;
  else if (termMonths > 0 && m0 >= termMonths) e.date = `Can’t be after the last payment (${ymLabel(addMonths(start, termMonths - 1))}).`;
  return e;
}

/** A bank offer on the Compare tab. Blank fees and insurance count as 0; a blank rate is an error. */
export function validateOffer(o, termYears) {
  const e = {}, L = LIMITS;
  const put = (k, m) => { if (m) e[k] = m; };
  if (o.type !== 'fixed') put('spread', numCheck(o.spread, { required: true, blank: 'Enter the spread.', min: L.spread[0], max: L.spread[1], fmtV: pctV }));
  if (o.type !== 'variable') put('fixedRate', numCheck(o.fixedRate, { required: true, blank: 'Enter the rate.', min: L.fixedRate[0], max: L.fixedRate[1], fmtV: pctV }));
  if (o.type === 'mixed') {
    put('fixedYears', numCheck(o.fixedYears, { required: true, blank: 'Enter the years.', gt: 0, gtMsg: 'Must be above 0.' }));
    if (!e.fixedYears && termYears > 0 && o.fixedYears >= termYears) e.fixedYears = `Must be under the term (${fmt(termYears, 0, 2)} years).`;
  }
  put('fees', numCheck(o.fees, { min: 0, max: L.fee[1], fmtV: eurV }));
  put('insurance', numCheck(o.insurance, { min: 0, max: L.insurance[1], fmtV: x => `${eurV(x)} a month` }));
  return e;
}

/** The custom Euribor path on the Rates tab: [{ year, msg }] for each contract year (2 and up) whose value is wrong. */
export function validatePath(custom, years) {
  const out = [];
  for (let i = 0; i < Math.max(0, years - 1); i++) {
    const v = custom[i];
    if (isBlank(v)) continue;
    const [lo, hi] = LIMITS.euribor;
    if (typeof v !== 'number' || !Number.isFinite(v)) out.push({ year: i + 2, msg: 'Enter a number.' });
    else if (v < lo || v > hi) out.push({ year: i + 2, msg: `Enter ${fmt(lo, 0, 0)} to ${hi} %.` });
  }
  return out;
}

/* ---------- Export ---------- */
const csvNum = n => (Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : '');
/** Semicolon-separated with decimal commas (opens directly in Excel set to Portuguese). */
export function toCsv(rows) {
  const head = ['Month', 'Date', 'TAN %', 'Payment', 'Interest', 'Principal', 'Stamp duty on interest', 'Insurance', 'Early repayment', 'Fee incl. stamp duty', 'Balance'];
  const lines = [head.join(';')];
  for (const x of rows) lines.push([x.m + 1, x.date, x.rate.toFixed(3).replace('.', ','), csvNum(x.payment), csvNum(x.interest), csvNum(x.principal), csvNum(x.stamp), csvNum(x.insurance), csvNum(x.extra), csvNum(x.fee + x.feeStamp), csvNum(x.balance)].join(';'));
  return '﻿' + lines.join('\r\n') + '\r\n';
}
export function parseCsv(text) {
  const lines = text.replace(/^﻿/, '').trim().split(/\r?\n/);
  return lines.slice(1).map(l => l.split(';')).map(c => ({ m: +c[0] - 1, date: c[1], payment: parseNum(c[3]), balance: parseNum(c[10]) }));
}

/* ---------- State ---------- */
export function defaultState() {
  return {
    v: 1,
    price: 300000, amountMode: 'down', down: 30000, loanAmount: 270000, appraisal: null,
    purpose: 'hpp', youngShare: 0, termYears: 35,
    type: 'variable', indexMonths: 6, euribor: 3.033, euriborDate: '', spread: 0.85,
    fixedRate: 3.2, fixedYears: 3,
    interestStamp: false, start: nextMonth(),
    insLife: 25, insHome: 18, feeDossier: 300, feeValuation: 280, feeOther: 0,
    scenario: 'flat', custom: [],
    income: null, otherDebt: 0, age: null,
    er: { kind: 'once', amount: 10000, date: '', waive: false },
    offers: [
      { name: 'Bank A', type: 'variable', spread: 0.85, fixedRate: 3.2, fixedYears: 3, fees: 600, insurance: 43 },
      { name: 'Bank B', type: 'mixed', spread: 0.9, fixedRate: 2.95, fixedYears: 5, fees: 450, insurance: 48 },
    ],
  };
}
const NUM_KEYS = ['price', 'down', 'loanAmount', 'appraisal', 'youngShare', 'termYears', 'indexMonths', 'euribor', 'spread', 'fixedRate', 'fixedYears', 'insLife', 'insHome', 'feeDossier', 'feeValuation', 'feeOther', 'income', 'otherDebt', 'age'];
/** Fill gaps and drop junk from a stored or imported state. */
export function normaliseState(x) {
  const d = defaultState();
  if (!x || typeof x !== 'object') return d;
  const s = { ...d };
  for (const k of NUM_KEYS) if (k in x) s[k] = x[k] === null || x[k] === '' ? null : (Number.isFinite(+x[k]) ? +x[k] : d[k]);
  if (['down', 'loan'].includes(x.amountMode)) s.amountMode = x.amountMode;
  if (['hpp', 'secondary', 'rental'].includes(x.purpose)) s.purpose = x.purpose;
  if (['variable', 'fixed', 'mixed'].includes(x.type)) s.type = x.type;
  if (![3, 6, 12].includes(s.indexMonths)) s.indexMonths = 6;
  if (['flat', 'up', 'down', 'custom'].includes(x.scenario)) s.scenario = x.scenario;
  if (typeof x.interestStamp === 'boolean') s.interestStamp = x.interestStamp;
  if (typeof x.euriborDate === 'string') s.euriborDate = x.euriborDate.slice(0, 10);
  if (parseYm(x.start)) s.start = x.start;
  if (Array.isArray(x.custom)) s.custom = x.custom.slice(0, 60).map(v => (v === null || v === '' || !Number.isFinite(+v) ? null : +v));
  if (x.er && typeof x.er === 'object') {
    s.er = { kind: x.er.kind === 'yearly' ? 'yearly' : 'once', amount: Number.isFinite(+x.er.amount) ? +x.er.amount : d.er.amount,
      date: parseYm(x.er.date) ? x.er.date : '', waive: !!x.er.waive };
  }
  if (Array.isArray(x.offers) && x.offers.length) {
    s.offers = x.offers.slice(0, 3).map((o, i) => ({
      name: String(o && o.name || `Bank ${'ABC'[i]}`).slice(0, 40),
      type: ['variable', 'fixed', 'mixed'].includes(o && o.type) ? o.type : 'variable',
      spread: Number.isFinite(+o.spread) ? +o.spread : 1, fixedRate: Number.isFinite(+o.fixedRate) ? +o.fixedRate : 3,
      fixedYears: Number.isFinite(+o.fixedYears) ? +o.fixedYears : 3, fees: Number.isFinite(+o.fees) ? +o.fees : 0,
      insurance: Number.isFinite(+o.insurance) ? +o.insurance : 0,
    }));
  }
  return s;
}

/* ---------- Saved scenarios (manual JSON file and Drive sync share this) ---------- */
/** Clean a list of saved scenarios from storage, a file or Drive. Skips junk, keeps order, drops repeated ids. */
export function normaliseScenarios(list) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || !x.name || !x.state) continue;
    const id = String(x.id || `s${out.length}-${String(x.name).length}`);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: String(x.name).slice(0, 60), saved: x.saved || new Date().toISOString(), state: normaliseState(x.state) });
  }
  return out;
}
/** What Drive holds: only the saved scenarios. The inputs on screen are working state and stay on the device. */
export function syncObject(scenarios) {
  return { app: 'mortgage-simulator', version: 1, scenarios: normaliseScenarios(scenarios) };
}
