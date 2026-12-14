import assert from 'node:assert/strict';
import * as C from '../core.js';

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; } };
const near = (a, b, tol = 0.005, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b}, got ${a}`);
const NB = ' ';
const base = { amount: 150000, termMonths: 360, type: 'variable', indexMonths: 6, euribor: 3, spread: 1, fixedRate: 3, fixedYears: 2, interestStamp: false, start: '2027-01', insurance: 0 };
const L = o => ({ ...base, ...o });

/* --- Parsing and formatting --- */
test('parseNum accepts comma and dot decimals', () => {
  assert.equal(C.parseNum('3,15'), 3.15);
  assert.equal(C.parseNum('3.15'), 3.15);
  assert.equal(C.parseNum('1 234,56'), 1234.56);
  assert.equal(C.parseNum('1.234,56'), 1234.56);
  assert.equal(C.parseNum('1,234.56'), 1234.56);
  assert.equal(C.parseNum('250.000', { money: true }), 250000);
  assert.equal(C.parseNum('250.000'), 250);
  assert.equal(C.parseNum('3,15 %'), 3.15);
  assert.equal(C.parseNum('1 234,56 €'), 1234.56);
  assert.ok(Number.isNaN(C.parseNum('abc')));
  assert.ok(Number.isNaN(C.parseNum('')));
});
test('pt-PT formatting', () => {
  assert.equal(C.eur(1234.56), `1${NB}234,56${NB}€`);
  assert.equal(C.eur(1234567.891), `1${NB}234${NB}567,89${NB}€`);
  assert.equal(C.pct(0.0315), `3,15${NB}%`);
  assert.equal(C.eur(0.5), `0,50${NB}€`);
  assert.equal(C.eur(-12.5), `−12,50${NB}€`);
});
test('month helpers', () => {
  assert.equal(C.addMonths('2026-11', 3), '2027-02');
  assert.equal(C.addMonths('2027-01', -1), '2026-12');
  assert.equal(C.monthsBetween('2027-01', '2028-03'), 14);
  assert.equal(C.ymLabel('2061-12'), 'Dec 2061');
});

/* --- Payment: checked against published figures --- */
test('Santander representative example, mixed 2 y fixed then Euribor 6M + spread (Nov 2026)', () => {
  // 150 000 €, 30 years, TAN 3,150 % for 24 months then the published variable TAN of 3,683 %: 24 × 644,61 €, then 336 × 686,49 €.
  const rows = C.schedule(L({ type: 'mixed', fixedRate: 3.15, fixedYears: 2, euribor: 3.033, spread: 0.65 }));
  assert.equal(rows[24].rate, 3.683);
  assert.equal(rows.length, 360);
  assert.equal(rows[0].payment, 644.61);
  assert.equal(rows[23].payment, 644.61);
  assert.equal(rows[24].payment, 686.49);
  assert.equal(rows[200].payment, 686.49);
  near(rows[359].balance, 0, 0.001);
  near(rows[359].payment, 686.49, 3, 'last payment absorbs the cent rounding');
});
test('Santander representative example, fixed 10 years at 4,85 %', () => {
  const rows = C.schedule(L({ type: 'fixed', fixedRate: 4.85, termMonths: 120 }));
  near(rows[0].payment, 1580.01, 0.011, 'published 1 580,01 €');
  assert.equal(rows.length, 120);
});
test('Santander fixed 30 years at 5 %: 805,23 €', () => {
  assert.equal(C.schedule(L({ type: 'fixed', fixedRate: 5 }))[0].payment, 805.23);
});
test('hand-checked annuity: 100 000 € at 3 % over 25 years = 474,21 €', () => {
  // 100000 × 0,0025 / (1 − 1,0025^−300) = 474,2124
  assert.equal(C.schedule(L({ amount: 100000, termMonths: 300, type: 'fixed', fixedRate: 3 }))[0].payment, 474.21);
});
test('TAEG plausible: Santander mixed example published as 4,2 %', () => {
  const loan = L({ type: 'mixed', fixedRate: 3.15, fixedYears: 2, euribor: 3.033, spread: 0.65, insurance: (276.56 + 231.12) / 12 });
  const rows = C.schedule(loan);
  // formalisation 725, valuation 230 + 23 % VAT, certified copy 35, DPA deposit 20, mortgage registration 225, stamp duty 900
  const up = 725 + 230 * 1.23 + 35 + 20 + 225 + 900;
  assert.equal(C.stampLoan(150000, 360), 900);
  const x = C.taeg(150000, up, rows);
  // We get 4,30 %: the bank's insurance schedule is not published (its MTIC implies ~1 200 € less insurance),
  // so we only require the indicative figure to land within 0,15 pp of the published one.
  near(x * 100, 4.2, 0.15, 'TAEG %');
  assert.ok(x > 0.0315, 'TAEG above the TAN');
});
test('TAEG equals the effective annual rate when there are no costs', () => {
  const rows = C.schedule(L({ type: 'fixed', fixedRate: 4 }));
  near(C.taeg(150000, 0, rows), Math.pow(1 + 0.04 / 12, 12) - 1, 0.00002);
});

/* --- Imposto do Selo --- */
test('stamp duty on interest: 4 % of each interest charge, on top of the payment', () => {
  const rows = C.schedule(L({ amount: 100000, type: 'fixed', fixedRate: 3, interestStamp: true }));
  assert.equal(rows[0].interest, 250);
  assert.equal(rows[0].stamp, 10);
  assert.equal(rows[0].payment, 421.6); // the stamp duty does not change the instalment itself
  const t = C.totals(rows);
  near(t.stamp, t.interest * 0.04, 0.2);
});
test('own-home purposes are exempt from stamp duty on interest; renting out is not', () => {
  assert.equal(C.interestStampApplies('hpp'), false);
  assert.equal(C.interestStampApplies('secondary'), false);
  assert.equal(C.interestStampApplies('rental'), true);
});
test('stamp duty on the loan by term', () => {
  assert.equal(C.stampLoan(270000, 420), 1620);   // 0,6 % (5 years or more)
  assert.equal(C.stampLoan(100000, 12), 500);     // 0,5 % (1 year or more)
  assert.equal(C.stampLoan(100000, 59), 500);
  assert.equal(C.stampLoan(100000, 6), 240);      // 0,04 % per month
});
test('stamp duty on the purchase and the young-buyer deduction', () => {
  assert.equal(C.stampPurchase(300000), 2400);
  assert.equal(C.stampPurchase(300000, 'hpp', 1), 0);
  assert.equal(C.stampPurchase(400000, 'hpp', 1), 555.69);  // 3 200 − 0,8 % × 330 539
  assert.equal(C.stampPurchase(700000, 'hpp', 1), 5600);    // above 660 982: no exemption
  assert.equal(C.stampPurchase(300000, 'hpp', 0.5), 1200);
  assert.equal(C.stampPurchase(300000, 'secondary', 1), 2400);
});

/* --- IMT --- */
test('IMT brackets, primary home (Tabela I 2026)', () => {
  assert.equal(C.imt(100000), 0);
  assert.equal(C.imt(106346), 0);
  assert.equal(C.imt(120000), 273.08);            // 2 % − 2 126,92
  assert.equal(C.imt(145470), 782.48);            // continuous at the limit: (145 470 − 106 346) × 2 %
  assert.equal(C.imt(180000), 2508.98);           // 5 % − 6 491,02
  assert.equal(C.imt(300000), 10542.04);          // 7 % − 10 457,96
  assert.equal(C.imt(500000), 26236.65);          // 8 % − 13 763,35
  assert.equal(C.imt(700000), 42000);             // flat 6 %
  assert.equal(C.imt(1200000), 90000);            // flat 7,5 %
});
test('IMT brackets are continuous at every limit', () => {
  for (const t of [C.RULES.imt.hpp, C.RULES.imt.other]) {
    let prev = t.rows[0];
    for (const row of t.rows.slice(1)) {
      near(prev[0] * prev[1] - prev[2], prev[0] * row[1] - row[2], 0.02, `at ${prev[0]}`);
      prev = row;
    }
  }
});
test('IMT, other housing (Tabela III)', () => {
  assert.equal(C.imt(100000, 'secondary'), 1000);
  assert.equal(C.imt(300000, 'rental'), 11605.5);  // 7 % − 9 394,50
  assert.equal(C.imt(650000, 'rental'), 39000);    // flat 6 % above 633 931
});
test('IMT Jovem', () => {
  assert.equal(C.imt(300000, 'hpp', 1), 0);
  assert.equal(C.imt(330539, 'hpp', 1), 0);
  assert.equal(C.imt(400000, 'hpp', 1), 5556.88);  // 8 % on the excess over 330 539
  assert.equal(C.imt(700000, 'hpp', 1), 42000);    // no exemption above 660 982
  assert.equal(C.imt(300000, 'hpp', 0.5), 5271.02);// one of two buyers qualifies: half
  assert.equal(C.imt(300000, 'rental', 1), 11605.5);
});

/* --- Rate reviews --- */
test('variable rate is reviewed at the Euribor interval and the payment recalculated', () => {
  const loan = L({ amount: 200000, termMonths: 360, indexMonths: 6, euribor: 3, spread: 1 });
  const rows = C.schedule(loan, { path: C.euriborPath(3, 30, 'up') });
  assert.equal(rows[11].rate, 4);
  assert.equal(rows[12].rate, 5);
  assert.equal(rows[0].payment, 954.83);
  assert.equal(rows[12].payment, C.round2(C.annuity(rows[11].balance, 5 / 1200, 348)));
  assert.notEqual(rows[12].payment, rows[11].payment);
  // 3-month index: a custom path change in year 3 shows at month 24 exactly
  const r3 = C.schedule(L({ indexMonths: 3 }), { path: C.euriborPath(3, 30, 'custom', [3, 2.5]) });
  assert.equal(r3[23].rate, 4); assert.equal(r3[24].rate, 3.5); assert.equal(r3[40].rate, 3.5);
  // 12-month index: no change within the year
  const r12 = C.schedule(L({ indexMonths: 12 }), { path: C.euriborPath(3, 30, 'down') });
  assert.equal(r12[11].rate, 4); assert.equal(r12[12].rate, 3);
});
test('mixed rate: fixed period, then reviews every index period', () => {
  const rows = C.schedule(L({ type: 'mixed', fixedRate: 2.5, fixedYears: 3, indexMonths: 6 }), { path: C.euriborPath(3, 30, 'custom', [3, 3, 3, 4]) });
  assert.equal(rows[35].rate, 2.5); assert.ok(rows[35].fixed);
  assert.equal(rows[36].rate, 4); assert.ok(!rows[36].fixed);
  assert.equal(rows[47].rate, 4); assert.equal(rows[48].rate, 5);
});
test('negative index: TAN floors at 0 %', () => {
  const rows = C.schedule(L({ euribor: -0.5, spread: 0.2 }));
  assert.equal(rows[0].rate, 0);
});

/* --- Edge cases --- */
test('0 % rate: equal principal payments, no interest', () => {
  const rows = C.schedule(L({ amount: 100000, termMonths: 120, type: 'fixed', fixedRate: 0, interestStamp: true }));
  assert.equal(rows.length, 120);
  assert.equal(rows[0].payment, 833.33);
  assert.equal(C.totals(rows).interest, 0);
  assert.equal(C.totals(rows).principal, 100000);
  near(rows[119].payment, 833.33, 0.5);
});
test('1-year term', () => {
  const rows = C.schedule(L({ amount: 12000, termMonths: 12, type: 'fixed', fixedRate: 6 }));
  assert.equal(rows.length, 12);
  assert.equal(rows[0].payment, 1032.80);
  assert.equal(rows[11].balance, 0);
  assert.equal(C.stressShock({ type: 'variable', termMonths: 12 }), 0.5);
});
test('40-year term', () => {
  const loan = L({ amount: 250000, termMonths: 480, euribor: 2.2, spread: 0.8 });
  const rows = C.schedule(loan);
  assert.equal(rows.length, 480);
  assert.equal(rows[0].payment, 894.96); // 250000 × 0,0025 / (1 − 1,0025^−480) = 894,961
  assert.equal(rows.at(-1).date, '2066-12');
  assert.equal(rows.at(-1).balance, 0);
  const t = C.totals(rows);
  near(t.principal, 250000, 0.01);
});

/* --- Early repayment --- */
test('early repayment: reduce payment vs reduce term, and the fee', () => {
  const loan = L({ amount: 200000, termMonths: 360, euribor: 3, spread: 1 });
  const r = C.earlyRepayment(loan, { kind: 'once', amount: 20000, date: '2028-01' });
  assert.equal(r.extras[0].month, 12);
  // fee: 0,5 % (variable) + 4 % stamp duty on the fee
  assert.equal(r.payment.fee, 104);
  assert.equal(r.term.fee, 104);
  // reduce payment keeps the end date, lowers the payment
  assert.ok(r.payment.months >= r.term.months); // 30 × 5 000 € also clears a reduce-payment loan early
  const bal = r.base[12].balance - 20000;
  assert.equal(r.payment.paymentAfter, C.round2(C.annuity(bal, 4 / 1200, 347)));
  assert.ok(r.payment.paymentAfter < r.payment.paymentBefore);
  // reduce term keeps the payment, ends earlier, saves more interest
  assert.equal(r.term.paymentAfter, r.payment.paymentBefore);
  assert.ok(r.term.months === 300, `months ${r.term.months}`);
  assert.ok(r.term.interestSaved > r.payment.interestSaved);
  assert.ok(r.payment.interestSaved > 0);
  near(r.term.rows.at(-1).balance, 0, 0.001);
});
test('early repayment fee: 2 % in a fixed period, waived on variable from 2027 only if switched on', () => {
  const fixed = C.earlyRepayment(L({ type: 'fixed', fixedRate: 3.5 }), { kind: 'once', amount: 10000, date: '2027-06' });
  assert.equal(fixed.term.fee, 208);             // 200 + 4 % stamp duty
  const mixed = C.earlyRepayment(L({ type: 'mixed', fixedRate: 3, fixedYears: 2 }), { kind: 'once', amount: 10000, date: '2029-06' });
  assert.equal(mixed.term.fee, 52);               // variable phase: 0,5 %
  const waived = C.earlyRepayment(L({}), { kind: 'once', amount: 10000, date: '2027-06' }, { waiveVariableFee: true });
  assert.equal(waived.term.fee, 0);
  const notYet = C.earlyRepayment(L({ start: '2026-01' }), { kind: 'once', amount: 10000, date: '2026-06' }, { waiveVariableFee: true });
  assert.equal(notYet.term.fee, 52);              // 2026: the fee still applies
});
test('recurring yearly repayment', () => {
  const r = C.earlyRepayment(L({}), { kind: 'yearly', amount: 5000, date: '2027-12' });
  assert.equal(r.extras.length, 30);
  assert.ok(r.term.repaid < 150000 && r.term.months < 250);
  near(r.term.rows.at(-1).balance, 0, 0.001);
  assert.ok(r.payment.months >= r.term.months); // 30 × 5 000 € also clears a reduce-payment loan early
});
test('repayment larger than the balance pays it off', () => {
  const r = C.earlyRepayment(L({ amount: 50000 }), { kind: 'once', amount: 999999, date: '2027-03' });
  assert.equal(r.term.months, 3);
  assert.equal(r.term.repaid, r.base[2].balance);
});

/* --- Stress test, affordability --- */
test('BdP stress test shock and DSTI income', () => {
  assert.equal(C.stressShock({ type: 'variable', termMonths: 420 }), 1.5);
  assert.equal(C.stressShock({ type: 'mixed', termMonths: 120 }), 1);
  assert.equal(C.stressShock({ type: 'variable', termMonths: 60 }), 0.5);
  assert.equal(C.stressShock({ type: 'fixed', termMonths: 420 }), 0);
  const loan = L({ amount: 200000, termMonths: 360, euribor: 3, spread: 1 });
  assert.equal(C.stressPayment(loan).payment, C.round2(C.annuity(200000, 5.5 / 1200, 360)));
  // mixed: the shock only hits the variable phase, and the highest payment counts
  const m = C.stressPayment(L({ type: 'mixed', fixedRate: 2, fixedYears: 5 }));
  assert.ok(m.payment > C.schedule(L({ type: 'mixed', fixedRate: 2, fixedYears: 5 }))[0].payment);
  near(C.dstiIncome(2000, 60, 30), 2000 * (11 / 30 + 19 / 30 * 0.8), 1e-9);
  assert.equal(C.dstiIncome(2000, 30, 30), 2000);
  assert.equal(C.maxMaturity(35), 40);
  assert.equal(C.maxMaturity(36), 35);
});

/* --- Upfront and compare --- */
test('upfront costs and cash at signing', () => {
  const s = { ...C.defaultState(), price: 300000, down: 30000, termYears: 35, feeDossier: 300, feeValuation: 280, feeOther: 0 };
  const u = C.upfront(s);
  assert.equal(u.imt, 10542.04); assert.equal(u.stampPurchase, 2400); assert.equal(u.stampLoan, 1620);
  assert.equal(u.cash, 30000 + 10542.04 + 2400 + 1620 + 580);
  const a = C.loanAmounts({ ...s, appraisal: 280000 });
  near(a.ltv, 270000 / 280000, 1e-12);
  const b = C.loanAmounts({ ...s, amountMode: 'loan', loanAmount: 240000 });
  assert.equal(b.down, 60000); near(b.ltv, 0.8, 1e-12);
});
test('compare offers picks the cheapest total cost', () => {
  const s = { ...C.defaultState(), euribor: 2.5 };
  const res = C.compareOffers(s, [
    { name: 'A', type: 'variable', spread: 1.0, fees: 500, insurance: 40 },
    { name: 'B', type: 'variable', spread: 0.8, fees: 900, insurance: 45 },
    { name: 'C', type: 'fixed', fixedRate: 4.5, fees: 0, insurance: 30 },
  ]);
  assert.equal(res.find(x => x.best).name, 'B');
  assert.equal(res.find(x => x.best).diff, 0);
  assert.ok(res.every(x => x.ok && x.totalCost > 270000));
  assert.ok(res[0].taeg > 0.03 && res[0].taeg < 0.05, `taeg ${res[0].taeg}`);
});

/* --- Export / import --- */
test('CSV export round trip', () => {
  const rows = C.schedule(L({}));
  const csv = C.toCsv(rows);
  assert.ok(csv.startsWith('﻿Month;Date;TAN %;Payment'));
  const back = C.parseCsv(csv);
  assert.equal(back.length, 360);
  assert.equal(back[0].payment, rows[0].payment);
  assert.equal(back[0].date, '2027-01');
  assert.equal(back[359].balance, 0);
});
test('JSON state round trip and junk handling', () => {
  const s = { ...C.defaultState(), price: 412345.67, type: 'mixed', custom: [3, null, 2.5], er: { kind: 'yearly', amount: 3000, date: '2028-05', waive: true } };
  const back = C.normaliseState(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(back, s);
  const junk = C.normaliseState({ price: 'x', type: 'weird', indexMonths: 7, offers: [{ name: 5, type: 'zzz' }], start: 'bad' });
  assert.equal(junk.price, 300000); assert.equal(junk.type, 'variable'); assert.equal(junk.indexMonths, 6);
  assert.equal(junk.offers[0].type, 'variable'); assert.equal(junk.offers[0].name, '5');
  assert.ok(C.parseYm(junk.start));
  assert.deepEqual(C.normaliseState(null), { ...C.defaultState(), start: junk.start });
});

test('Drive sync shape: scenarios export → import → export is identical, junk is dropped', () => {
  const mk = (id, name, over) => ({ id, name, saved: '2026-12-01T10:00:00.000Z', state: C.normaliseState({ ...C.defaultState(), ...over }) });
  const list = [mk('a1', 'Flat', { price: 250000 }), mk('b2', 'Fixed 3y', { type: 'fixed', fixedRate: 2.9, offers: [{ name: 'X', type: 'mixed' }] })];
  const o = C.syncObject(list);
  assert.deepEqual(Object.keys(o), ['app', 'version', 'scenarios']);
  const back = C.normaliseScenarios(JSON.parse(JSON.stringify(o)).scenarios);
  assert.deepEqual(back, list);
  assert.deepEqual(C.syncObject(back), o, 'export → import → export is identical');
  const junk = C.normaliseScenarios([null, { name: 'no state' }, { state: {} }, list[0], { ...list[0], name: 'dup id' }, 5]);
  assert.deepEqual(junk, [list[0]]);
  assert.deepEqual(C.normaliseScenarios(undefined), []);
  assert.equal(C.normaliseScenarios([{ id: 7, name: 'n'.repeat(80), state: {} }])[0].name.length, 60);
});

/* --- Validation (inline errors under each field) --- */
const V = o => C.validateState({ ...C.defaultState(), ...o });
test('the default state has no errors', () => {
  assert.deepEqual(C.validateState(C.defaultState()), {});
});
test('a down payment above the price is an error on the down payment, not a result', () => {
  const e = V({ price: 200000, down: 250000 });
  assert.match(e.down, /more than the price/);
  assert.deepEqual(Object.keys(e), ['down']);
  assert.ok(C.blockingErrors(e).includes('down'));
  assert.ok(C.hasAmountError(e));
  assert.match(V({ price: 200000, down: 200000 }).down, /nothing is left to borrow/);
  assert.equal(V({ price: 200000, down: 0 }).down, undefined, 'no down payment is allowed');
});
test('loan amount mode: above the price or 0 is an error', () => {
  assert.match(V({ amountMode: 'loan', price: 200000, loanAmount: 300000 }).loanAmount, /more than the price/);
  assert.match(V({ amountMode: 'loan', price: 200000, loanAmount: 0 }).loanAmount, /above 0/);
  assert.deepEqual(V({ amountMode: 'loan', price: 200000, loanAmount: 150000 }), {});
  assert.equal(V({ amountMode: 'loan', price: 200000, loanAmount: 150000, down: 'junk' }).down, undefined, 'the unused field is not checked');
});
test('all errors come back at once, keyed by field', () => {
  const e = V({ price: null, termYears: 80, euribor: NaN, spread: -1, insLife: -5, age: 12, income: 0 });
  assert.deepEqual(Object.keys(e).sort(), ['age', 'euribor', 'income', 'insLife', 'price', 'spread', 'termYears']);
  assert.equal(e.price, 'Enter the property price.');
  assert.equal(e.euribor, 'Enter a number.');
  assert.match(e.termYears, /1 to 50/);
  assert.deepEqual(C.blockingErrors(e).sort(), ['euribor', 'insLife', 'price', 'spread', 'termYears']);
});
test('text that is not a number, zero and out-of-range values are rejected, never clamped', () => {
  assert.match(V({ price: NaN }).price, /number/);
  assert.match(V({ price: 0 }).price, /above 0/);
  assert.match(V({ price: -5 }).price, /above 0/);
  assert.match(V({ termYears: 0 }).termYears, /1 to 50/);
  assert.match(V({ termYears: 51 }).termYears, /1 to 50/);
  assert.equal(V({ termYears: 50 }).termYears, undefined);
  assert.match(V({ euribor: 40 }).euribor, /−2 to 15/);
  assert.equal(V({ euribor: -0.5 }).euribor, undefined, 'a negative Euribor is real');
  assert.match(V({ spread: 30 }).spread, /more than/);
  assert.match(V({ appraisal: 0 }).appraisal, /above 0/);
  assert.equal(V({ appraisal: null }).appraisal, undefined, 'optional');
  assert.match(V({ age: 34.5 }).age, /whole/);
  assert.match(V({ age: 150 }).age, /18 to 100/);
  assert.match(V({ start: '' }).start, /first payment/);
});
test('rate fields depend on the rate type', () => {
  assert.equal(V({ type: 'fixed', euribor: NaN, spread: NaN }).euribor, undefined);
  assert.match(V({ type: 'fixed', fixedRate: null }).fixedRate, /fixed rate/);
  assert.equal(V({ type: 'variable', fixedRate: NaN }).fixedRate, undefined);
  assert.match(V({ type: 'mixed', fixedYears: 40, termYears: 35 }).fixedYears, /shorter than the term/);
  assert.match(V({ type: 'mixed', fixedYears: 0 }).fixedYears, /above 0/);
  assert.deepEqual(V({ type: 'mixed', fixedYears: 5 }), {});
});
test('optional money fields: blank is fine, negative and junk are not', () => {
  assert.deepEqual(V({ insLife: null, insHome: null, feeDossier: null, feeValuation: null, feeOther: null, income: null, otherDebt: null, age: null }), {});
  assert.match(V({ feeDossier: -1 }).feeDossier, /negative/);
  assert.match(V({ otherDebt: NaN }).otherDebt, /number/);
  assert.match(V({ insHome: 99999 }).insHome, /more than/);
});
test('affordability errors do not block the payment', () => {
  assert.deepEqual(C.blockingErrors(V({ income: -5, age: 3, otherDebt: -1 })), []);
});
test('early repayment: amount and month', () => {
  const ok = { amount: 10000, date: '2028-01' };
  assert.deepEqual(C.validateEarly(ok, 270000, '2027-01', 420), {});
  assert.match(C.validateEarly({ ...ok, amount: 0 }, 270000, '2027-01', 420).amount, /above 0/);
  assert.match(C.validateEarly({ ...ok, amount: null }, 270000, '2027-01', 420).amount, /above 0/);
  assert.match(C.validateEarly({ ...ok, amount: NaN }, 270000, '2027-01', 420).amount, /number/);
  assert.match(C.validateEarly({ ...ok, amount: 300000 }, 270000, '2027-01', 420).amount, /more than the loan/);
  assert.match(C.validateEarly({ ...ok, date: '2026-06' }, 270000, '2027-01', 420).date, /before the first payment/);
  assert.match(C.validateEarly({ ...ok, date: '2099-01' }, 270000, '2027-01', 420).date, /after the last payment/);
  assert.match(C.validateEarly({ ...ok, date: '' }, 270000, '2027-01', 420).date, /Pick a month/);
});
test('offers: rates are required, fees and insurance default to 0', () => {
  const o = { name: 'A', type: 'variable', spread: 1, fixedRate: 3, fixedYears: 3, fees: 500, insurance: 40 };
  assert.deepEqual(C.validateOffer(o, 35), {});
  assert.match(C.validateOffer({ ...o, spread: null }, 35).spread, /spread/);
  assert.match(C.validateOffer({ ...o, type: 'fixed', fixedRate: NaN }, 35).fixedRate, /number/);
  assert.match(C.validateOffer({ ...o, type: 'mixed', fixedYears: 40 }, 35).fixedYears, /under the term/);
  assert.match(C.validateOffer({ ...o, fees: -1 }, 35).fees, /negative/);
  assert.deepEqual(C.validateOffer({ ...o, type: 'fixed', spread: NaN }, 35), {}, 'the spread is not used for a fixed offer');
  const s = C.defaultState();
  const res = C.compareOffers(s, [o, { ...o, name: 'B', fees: -50 }]);
  assert.equal(res[0].ok, true);
  assert.equal(res[1].ok, false, 'an offer with a wrong field is not ranked');
});
test('custom Euribor path: only wrong years are reported', () => {
  assert.deepEqual(C.validatePath([null, 2.5, undefined, 3], 6), []);
  assert.deepEqual(C.validatePath([2.5, NaN, 99], 5), [{ year: 3, msg: 'Enter a number.' }, { year: 4, msg: 'Enter −2 to 15 %.' }]);
  assert.deepEqual(C.validatePath([NaN, NaN], 2), [{ year: 2, msg: 'Enter a number.' }], 'years beyond the term are ignored');
});

console.log(`${passed} tests passed`);
