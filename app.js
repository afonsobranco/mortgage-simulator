import * as C from './core.js';
const R = C.RULES;

/* ---------- Storage (prefixed keys: the origin is shared with other tools) ---------- */
const K = { state: 'mortgage-simulator-state', scenarios: 'mortgage-simulator-scenarios', theme: 'mortgage-simulator-theme', ui: 'mortgage-simulator-ui' };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};
const readJSON = k => { try { const s = store.get(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } };

let S = C.normaliseState(readJSON(K.state));
let scenarios = C.normaliseScenarios(readJSON(K.scenarios));
let ui = Object.assign({ tab: 'loan', open: [], tableExtra: false }, readJSON(K.ui) || {});
const saveState = () => store.set(K.state, JSON.stringify(S));
const persistScenarios = () => store.set(K.scenarios, JSON.stringify(scenarios));
/* Every normal save also tells Tuna Sync (Google Drive) that something changed. Pulls from Drive use persistScenarios(), so they never echo back. */
const saveScenarios = () => { const ok = persistScenarios(); try { window.TunaSync?.changed('mortgage-simulator'); } catch (e) { /* sync is optional */ } return ok; };
const saveUi = () => store.set(K.ui, JSON.stringify(ui));

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = id => `<svg class="i" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const { eur, eur0, pct, pp, fmt } = C;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : ''; };
const yrsMonths = n => { const y = Math.floor(n / 12), m = n % 12; return [y ? `${y} year${y > 1 ? 's' : ''}` : '', m ? `${m} month${m > 1 ? 's' : ''}` : ''].filter(Boolean).join(' ') || '0 months'; };
const TYPE = { variable: 'Variable', fixed: 'Fixed', mixed: 'Mixed' };
const PURPOSE = { hpp: 'your own permanent home (HPP)', secondary: 'a second home', rental: 'a home to rent out' };
const inputFmt = (n, money) => (n == null || !Number.isFinite(n) ? '' : money ? fmt(n, Number.isInteger(n) ? 0 : 2) : fmt(n, 0, 3));

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const smooth = () => (reduceMotion() ? 'auto' : 'smooth');

/* ---------- Field errors: text under the field, tied to it with aria-describedby and aria-invalid ---------- */
function errSlot(el) {
  let s = document.getElementById(el.id + '-err');
  if (!s) { s = document.createElement('div'); s.className = 'ferr'; s.id = el.id + '-err'; (el.closest('.unit-wrap') || el).after(s); }
  return s;
}
function setErr(el, msg) {
  if (!el) return;
  const s = errSlot(el);
  if (s.textContent !== (msg || '')) s.textContent = msg || '';
  if (msg) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', s.id); }
  else { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
}

/* ---------- Info tips (tap to open, one shared popover) ---------- */
const TIPS = {
  tan: ['TAN', 'taxa anual nominal', 'The yearly interest rate on the loan, before fees, insurance and taxes.'],
  taeg: ['TAEG', 'taxa anual efetiva global', 'The yearly cost of the loan as a %, counting interest, fees, insurance and stamp duty. Use it to compare offers.'],
  fine: ['FINE', 'Ficha de Informação Normalizada Europeia', 'The standard information sheet every bank must give you before you sign. It holds the binding rate and costs.'],
  hpp: ['HPP', 'habitação própria permanente', 'Your own permanent home, the one you live in. It pays less IMT and can borrow a higher share (LTV) than a second home or a rental.'],
  imt: ['IMT', 'imposto municipal sobre transmissões', 'The tax you pay once when you buy a property. It depends on the price and on whether it is your own home.'],
  ltv: ['LTV', 'loan-to-value', `The loan as a % of the price or the bank’s appraisal, whichever is lower. Banks cap it: ${pct(R.bdp.ltv.hpp, 0)} for your own home, ${pct(R.bdp.ltv.secondary, 0)} otherwise.`],
};
const tipBtn = k => `<button type="button" class="tip" data-tip="${k}" aria-expanded="false" aria-controls="tip-pop" aria-label="What is ${TIPS[k][0]}?">${icon('info')}</button>`;
const fillTips = (root = document) => root.querySelectorAll('[data-tip-slot]').forEach(sl => { sl.outerHTML = tipBtn(sl.dataset.tipSlot); });
let tipFor = null;
function closeTip() {
  const p = $('#tip-pop'); if (!p) return;
  p.hidden = true; if (tipFor) tipFor.setAttribute('aria-expanded', 'false'); tipFor = null;
}
function openTip(btn) {
  const p = $('#tip-pop'), t = TIPS[btn.dataset.tip]; if (!t) return;
  if (tipFor) tipFor.setAttribute('aria-expanded', 'false');
  tipFor = btn; btn.setAttribute('aria-expanded', 'true');
  p.hidden = false; p.innerHTML = `<b>${esc(t[0])} · ${esc(t[1])}</b>${esc(t[2])}`;
  const r = btn.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight, vw = document.documentElement.clientWidth;
  const left = Math.max(12, Math.min(vw - w - 12, r.left + r.width / 2 - w / 2));
  const below = r.bottom + 4 + h <= innerHeight - 8;
  p.style.left = left + 'px'; p.style.top = Math.max(8, below ? r.bottom + 4 : r.top - h - 4) + 'px';
}
document.addEventListener('click', e => {
  const b = e.target.closest('.tip');
  if (b) { e.preventDefault(); e.stopPropagation(); if (tipFor === b) closeTip(); else openTip(b); return; }
  if (!e.target.closest('#tip-pop')) closeTip();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && tipFor) { const b = tipFor; closeTip(); b.focus(); } });
addEventListener('scroll', () => { if (tipFor) closeTip(); }, { passive: true });
addEventListener('resize', () => { if (tipFor) closeTip(); });

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg, action, onAction) {
  const t = $('#toast'), b = $('#toast-act');
  const dlg = [...document.querySelectorAll('dialog[open]')].pop();
  (dlg || document.body).appendChild(t);
  $('#toast-msg').textContent = msg;
  b.hidden = !action; b.textContent = action || ''; b.onclick = () => { t.hidden = true; onAction && onAction(); };
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, action ? 5000 : 4000);
}

/* ---------- Theme ---------- */
function themeChoice() { const t = store.get(K.theme); return t === 'light' || t === 'dark' ? t : 'system'; }
const effectiveDark = () => { const c = themeChoice(); return c === 'dark' || (c === 'system' && matchMedia('(prefers-color-scheme: dark)').matches); };
function applyTheme(choice) {
  if (choice === 'system') { store.del(K.theme); delete document.documentElement.dataset.theme; }
  else { store.set(K.theme, choice); document.documentElement.dataset.theme = choice; }
  renderThemeUi();
}
function renderThemeUi() {
  const dark = effectiveDark(), b = $('#theme-btn');
  b.innerHTML = icon(dark ? 'sun' : 'moon');
  b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); b.title = b.getAttribute('aria-label');
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  metas.forEach(m => m.setAttribute('content', themeChoice() === 'system' ? (m.media.includes('dark') ? '#10120d' : '#f5f6f1') : (dark ? '#10120d' : '#f5f6f1')));
  const sys = $('#theme-system'); if (sys) sys.disabled = themeChoice() === 'system';
}
$('#theme-btn').addEventListener('click', () => applyTheme(effectiveDark() ? 'light' : 'dark'));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { renderThemeUi(); });

/* ---------- Tabs ---------- */
const TABS = ['loan', 'rates', 'table', 'repay', 'compare'];
function showTab(tab, push = true) {
  if (!TABS.includes(tab)) tab = 'loan';
  ui.tab = tab; saveUi();
  $('#toast').hidden = true; closeTip();
  $$('[data-view]').forEach(v => { v.hidden = v.dataset.view !== tab; });
  $$('[data-tab]').forEach(b => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (push && location.hash.slice(1) !== tab) history.replaceState(null, '', '#' + tab);
  render();
  window.scrollTo({ top: 0 });
}
$$('[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TABS.includes(t) && t !== ui.tab) showTab(t, false); });

/* ---------- Model ---------- */
let M = null;
function compute() {
  const a = C.loanAmounts(S);
  const loan = C.loanFromState(S);
  const v = C.validateState(S);               // { stateKey: message } for every field that is wrong
  const blocking = C.blockingErrors(v);
  const up = C.upfront(S);
  const years0 = Math.ceil(loan.termMonths / 12);
  const pathErr = S.type !== 'fixed' && S.scenario === 'custom' ? C.validatePath(S.custom, years0) : [];
  if (blocking.length) return { ok: false, v, blocking, a, up, loan, pathErr };
  const years = Math.ceil(loan.termMonths / 12);
  const pathOf = sc => C.euriborPath(S.euribor || 0, years, sc, S.custom);
  const rows = C.schedule(loan, { path: pathOf('flat') });
  const tot = C.totals(rows, up.loanCosts);
  const taeg = C.taeg(a.amount, up.loanCosts, rows);
  const stress = C.stressPayment(loan);
  return { ok: true, v, blocking, a, up, loan, years, pathOf, rows, tot, taeg, stress, pathErr };
}

/* ---------- Inputs ---------- */
function fillInputs() {
  $$('input[data-k]').forEach(el => { if (document.activeElement !== el) el.value = inputFmt(S[el.dataset.k], el.hasAttribute('data-money')); });
  $('#f-start').value = S.start;
  $('#f-edate').value = S.euriborDate || '';
  $('#f-young').value = String(S.youngShare || 0);
  $('#f-istamp').checked = !!S.interestStamp;
  $('#f-eramt').value = inputFmt(S.er.amount, true);
  $('#f-erdate').value = S.er.date || C.addMonths(S.start, 12);
  $('#f-erwaive').checked = !!S.er.waive;
  syncSegs();
}
function syncSegs() {
  const set = (sel, v) => $$(sel + ' button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
  set('#purpose-seg', S.purpose); set('#amode-seg', S.amountMode); set('#type-seg', S.type); set('#idx-seg', S.indexMonths);
  set('#scenario-seg', S.scenario); set('#er-kind', S.er.kind);
  $('#down-wrap').hidden = S.amountMode !== 'down'; $('#loanamt-wrap').hidden = S.amountMode !== 'loan';
  $('#young-group').hidden = S.purpose !== 'hpp';
  $('#fixed-fields').hidden = S.type === 'variable';
  $('#fixed-years-g').hidden = S.type !== 'mixed';
  $('#var-fields').hidden = S.type === 'fixed';
  $('#idx-then').textContent = S.type === 'mixed' ? 'Then the index' : 'Index';
  $('#eur-tenor').textContent = S.indexMonths + 'M';
  $('#erdate-l').textContent = S.er.kind === 'yearly' ? 'First one' : 'Month';
}
let saveTimer;
function changed({ refill = false } = {}) {
  clearTimeout(saveTimer); saveTimer = setTimeout(saveState, 250);
  if (refill) fillInputs(); else syncSegs();
  render();
}
$$('input[data-k]').forEach(el => {
  const money = el.hasAttribute('data-money');
  el.addEventListener('input', () => {
    // A blank field is null; text that is not a number is NaN. Both are errors under the field, so the result never shows a stale value.
    const v = el.value.trim();
    const n = v ? C.parseNum(v, { money }) : null;
    const k = el.dataset.k;
    S[k] = n;
    if (k === 'euribor' && Number.isFinite(n)) { S.euriborDate = today(); $('#f-edate').value = S.euriborDate; }
    if (k === 'termYears' && S.termYears > 0) S.custom = S.custom.slice(0, Math.max(0, Math.ceil(S.termYears) - 1));
    changed();
  });
  el.addEventListener('blur', () => { const x = S[el.dataset.k]; if (x === null || Number.isFinite(x)) el.value = inputFmt(x, money); });
});
function segHandler(sel, fn) { $$(sel + ' button').forEach(b => b.addEventListener('click', () => { fn(b.dataset.v); changed(); })); }
segHandler('#purpose-seg', v => { S.purpose = v; S.interestStamp = C.interestStampApplies(v); $('#f-istamp').checked = S.interestStamp; if (v !== 'hpp') { S.youngShare = 0; $('#f-young').value = '0'; } });
segHandler('#amode-seg', v => {
  const a = C.loanAmounts(S); S.amountMode = v;
  if (v === 'loan') { S.loanAmount = a.amount; $('#f-loan').value = inputFmt(a.amount, true); } else { S.down = a.down; $('#f-down').value = inputFmt(a.down, true); }
});
segHandler('#type-seg', v => { S.type = v; });
segHandler('#idx-seg', v => { S.indexMonths = +v; });
segHandler('#scenario-seg', v => { S.scenario = v; });
segHandler('#er-kind', v => { S.er.kind = v; });
$('#f-start').addEventListener('change', e => { S.start = C.parseYm(e.target.value) ? e.target.value : ''; changed(); });
$('#f-edate').addEventListener('change', e => { S.euriborDate = e.target.value; changed(); });
$('#f-young').addEventListener('change', e => { S.youngShare = +e.target.value; changed(); });
$('#f-istamp').addEventListener('change', e => { S.interestStamp = e.target.checked; changed(); });
$('#f-eramt').addEventListener('input', e => { const t = e.target.value.trim(); S.er.amount = t ? C.parseNum(t, { money: true }) : null; changed(); });
$('#f-eramt').addEventListener('blur', e => { const x = S.er.amount; if (x === null || Number.isFinite(x)) e.target.value = inputFmt(x, true); });
$('#f-erdate').addEventListener('change', e => { if (C.parseYm(e.target.value)) { S.er.date = e.target.value; changed(); } });
$('#f-erwaive').addEventListener('change', e => { S.er.waive = e.target.checked; changed(); });

/* ---------- Render: loan ---------- */
/** What the other tabs show instead of a result while the Loan tab has errors. */
const invalidNote = () => {
  const n = M.blocking.length;
  return `<p class="hint" style="margin:0 0 10px">Can’t calculate yet: ${n} field${n > 1 ? 's' : ''} on the Loan tab ${n > 1 ? 'need' : 'needs'} fixing.</p><button type="button" class="btn small" data-goto-error>Show ${n > 1 ? 'the first one' : 'it'}</button>`;
};
function applyFieldErrors() {
  $$('input[data-k]').forEach(el => setErr(el, M.v[el.dataset.k]));
  setErr($('#f-start'), M.v.start);
}
function gotoError() {
  if (ui.tab !== 'loan') showTab('loan');
  const k = C.FIELD_ORDER.find(x => M.v[x]);
  const el = k && (k === 'start' ? $('#f-start') : $(`[data-k="${k}"]`));
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: smooth() });
  el.focus({ preventScroll: true });
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-goto-error]')) gotoError();
  const g = e.target.closest('[data-goto-tab]'); if (g) showTab(g.dataset.gotoTab);
});
function render() {
  M = compute();
  applyFieldErrors();
  if (tipFor && !tipFor.isConnected) closeTip();
  renderLoanSide();
  if (ui.tab === 'loan') renderLoan();
  if (ui.tab === 'rates') renderRates();
  if (ui.tab === 'table') renderTable();
  if (ui.tab === 'repay') renderRepay();
  if (ui.tab === 'compare') renderCompare();
  if (typeof renderMinibar === 'function') renderMinibar();
}
function renderLoanSide() {
  const { a } = M;
  // derived amount, LTV
  const amtErr = C.hasAmountError(M.v);
  $('#amount-derived').textContent = a.price > 0 && !amtErr ? (S.amountMode === 'down' ? `Loan: ${eur0(a.amount)}` : `Down payment: ${eur0(a.down)}`) : '';
  const limit = R.bdp.ltv[S.purpose];
  const over = a.ltv > limit + 1e-9;
  // With a wrong price, down payment, loan or appraisal there is no LTV: never show a green "within" next to an error.
  $('#ltv-line').innerHTML = amtErr
    ? `<span class="pt">Loan-to-value LTV${tipBtn('ltv')}</span><span class="pt">Fix the amounts above</span>`
    : Number.isFinite(a.ltv)
      ? `<span>Loan-to-value <span class="pt">LTV</span>${tipBtn('ltv')}${S.appraisal > 0 && S.appraisal < a.price ? ' <small class="pt">(on the appraisal)</small>' : ''}</span><span><b>${fmt(a.ltv * 100, 1)} %</b> <span class="pill ${over ? 'bad' : 'ok'}">${over ? 'Above' : 'Within'} ${fmt(limit * 100, 0)} %</span></span>`
      : '<span class="pt">Enter the price to see the LTV.</span>';
  // TAN line
  const l = M.loan;
  let tan = '';
  if (C.validRates(l) && !['fixedRate', 'fixedYears', 'euribor', 'spread'].some(k => M.v[k])) {
    const vr = Math.max(0, (S.euribor || 0) + (S.spread || 0));
    if (S.type === 'fixed') tan = `TAN <b>${pp(S.fixedRate)}</b> for the whole term`;
    else if (S.type === 'variable') tan = `TAN now <b>${pp(vr)}</b> <span class="pt">= Euribor ${S.indexMonths}M ${pp(S.euribor)} + spread ${pp(S.spread)}</span>, reviewed every ${S.indexMonths} months`;
    else tan = `TAN <b>${pp(S.fixedRate)}</b> for ${fmt(S.fixedYears, 0, 1)} years, then Euribor ${S.indexMonths}M + ${pp(S.spread)} <span class="pt">(${pp(vr)} at today's Euribor)</span>`;
  }
  $('#tan-line').innerHTML = tan || '<span class="pt">Enter the rate to see the TAN.</span>';
  const own = !C.interestStampApplies(S.purpose);
  $('#istamp-hint').textContent = S.interestStamp
    ? (own ? 'Charged on each interest payment. Loans for your own home are normally exempt (CIS art. 7.º 1 l)).' : 'Charged on each interest payment, on top of the instalment.')
    : (own ? 'Not charged: interest on loans for your own home is exempt (CIS art. 7.º 1 l)).' : 'Off. Loans to buy a home to rent out normally pay it.');
  const ed = S.euriborDate;
  let eh = ed ? `Entered ${dayLabel(ed)}.` : 'Example value: type today’s rate from the official source. The date is set when you change it.';
  if (ed) { const age = Math.floor((Date.now() - new Date(ed + 'T12:00:00').getTime()) / 864e5); if (age > 31) eh += ` That is ${age} days ago: check the current value.`; }
  $('#edate-hint').textContent = eh;
}
function renderLoan() {
  const { a, up } = M;
  $('#hero').classList.toggle('invalid', !M.ok);
  if (!M.ok) {
    const n = M.blocking.length;
    $('#hero').innerHTML = `<div class="lbl"><span>Monthly payment <span class="pt">prestação</span></span></div>
      <div class="big" aria-hidden="true">– €<small>/month</small></div>
      <p class="hint" style="margin:8px 0 0"><strong>Can’t calculate yet.</strong> ${n} field${n > 1 ? 's' : ''} ${n > 1 ? 'need' : 'needs'} fixing; each one is marked with the reason.</p>
      <button type="button" class="btn small" data-goto-error>Show ${n > 1 ? 'the first one' : 'it'}</button>`;
    $('#kpis').innerHTML = '';
  } else {
    const { rows, tot, taeg } = M;
    const r0 = rows[0];
    const pay = r0.payment + r0.stamp;
    const ins = r0.insurance;
    const firstVarRow = S.type === 'mixed' ? rows[Math.round(S.fixedYears * 12)] : null;
    $('#hero').innerHTML = `
      <div class="lbl"><span>Monthly payment <span class="pt">prestação</span></span><span>${TYPE[S.type]}${S.type !== 'fixed' ? ` · Euribor flat at ${pp(S.euribor)}` : ''}</span></div>
      <div class="big">${eur(pay)}<small>/month</small></div>
      <div class="split">${r0.stamp ? `${eur(r0.payment)} instalment + ${eur(r0.stamp)} stamp duty on interest` : 'No stamp duty on interest'}${firstVarRow ? ` · from ${C.ymLabel(firstVarRow.date)}: <b>${eur(firstVarRow.payment + firstVarRow.stamp)}</b>` : ''}</div>
      ${ins ? `<div class="withins"><span>With life and home insurance</span><b>${eur(pay + ins)}</b></div>` : ''}
      <div class="rates"><span>TAN${tipBtn('tan')} <b>${pp(r0.rate)}</b></span><span>TAEG${tipBtn('taeg')} <b>${Number.isFinite(taeg) ? pct(taeg, 1) : '–'}</b> <span class="pill muted" title="Computed from the cash flows here, not the bank's figure">indicative</span></span></div>`;
    $('#kpis').innerHTML = [
      ['Total interest', eur0(tot.interest + tot.stamp), tot.stamp ? `incl. ${eur0(tot.stamp)} stamp duty` : 'juros'],
      ['Total paid', eur0(tot.totalPaid), `${rows.length} payments + insurance`],
      ['Total cost', eur0(tot.totalCost), 'with one-off fees and loan stamp duty'],
      ['Last payment', C.ymLabel(tot.end), `${fmt(S.termYears, 0, 1)} years`],
    ].map(([l, v, s]) => `<div class="kpi"><div class="lbl">${l}</div><div class="val">${v}</div><div class="sub">${s}</div></div>`).join('');
  }
  // Upfront
  const young = S.purpose === 'hpp' && S.youngShare > 0;
  const imtTable = S.purpose === 'hpp' ? (young ? 'IMT Jovem' : 'primary home table') : 'other housing table';
  if (!M.ok) $('#upfront').innerHTML = '<li><span class="hint">Fix the highlighted fields to see the costs at signing.</span></li>';
  else $('#upfront').innerHTML = `
    <li><span>Down payment <small>entrada · ${Number.isFinite(a.ltv) && a.price ? fmt(a.down / a.price * 100, 1) + ' % of the price' : ''}</small></span><span>${eur(up.down)}</span></li>
    <li><span>IMT${tipBtn('imt')} <small>property transfer tax, ${imtTable}</small></span><span>${eur(up.imt)}</span></li>
    <li><span>Imposto do Selo on the purchase <small>0,8 %${young ? ', young-buyer deduction applied' : ''}</small></span><span>${eur(up.stampPurchase)}</span></li>
    <li><span>Imposto do Selo on the loan <small>${M.loan.termMonths >= 60 ? '0,6 %' : M.loan.termMonths >= 12 ? '0,5 %' : '0,04 % per month'} of ${eur0(a.amount)}</small></span><span>${eur(up.stampLoan)}</span></li>
    <li><span>Bank and other fees <small>dossier, valuation, other</small></span><span>${eur(up.fees)}</span></li>
    <li class="total"><span>Cash needed at signing</span><span>${eur(up.cash)}</span></li>`;
  renderAfford();
  renderScenarioList();
}
function meter(v, limit, max = Math.max(limit * 1.5, v * 1.05)) {
  const cls = v > limit ? 'bad' : v > limit * 0.85 ? 'warn' : '';
  return `<div class="meter" aria-hidden="true"><i class="${cls}" style="width:${Math.min(100, v / max * 100).toFixed(1)}%"></i><b style="left:${(limit / max * 100).toFixed(1)}%"></b></div>`;
}
function renderAfford() {
  const box = $('#afford');
  if (!M.ok || C.AFFORD_FIELDS.some(k => M.v[k])) { box.innerHTML = '<p class="hint" style="margin:4px 0 0">Fix the highlighted fields to see the effort-rate check.</p>'; return; }
  const lim = R.bdp.dsti, out = [];
  const pay = M.rows[0].payment + M.rows[0].stamp;
  const other = S.otherDebt || 0;
  if (S.income > 0) {
    const d = (pay + other) / S.income;
    out.push(`<div class="check"><div class="row"><span>Effort rate today <span class="pt">DSTI · taxa de esforço</span></span><b>${pct(d, 1)}</b></div>${meter(d, lim)}<div class="fhint">${eur(pay + other)} of payments on ${eur(S.income)} net income. Limit ${pct(lim, 0)}.</div></div>`);
    const inc = C.dstiIncome(S.income, S.age, S.termYears);
    const ds = (M.stress.payment + other) / inc;
    out.push(`<div class="check"><div class="row"><span>Stress-tested <span class="pt">as the bank must check it</span></span><b>${pct(ds, 1)} <span class="pill ${ds > lim ? 'bad' : 'ok'}">${ds > lim ? 'Over' : 'Within'} ${pct(lim, 0)}</span></b></div>${meter(ds, lim)}
      <div class="fhint">${M.stress.shock ? `Euribor +${fmt(M.stress.shock, 1)} pp: ${eur(M.stress.payment)}/month` : `Fixed rate, no rate shock: ${eur(M.stress.payment)}/month`}${inc < S.income - 0.005 ? `; income counted as ${eur(inc)} (−20 % for the years after age 70)` : ''}.${ds > lim ? ` Banks may exceed the limit for up to ${pct(R.bdp.dstiExceptionShare, 0)} of their new loans.` : ''}</div></div>`);
  } else out.push('<p class="hint" style="margin:4px 0 0">Enter your net income to see the effort rate the bank will calculate.</p>');
  const maxT = C.maxMaturity(S.age);
  if (maxT) {
    const okT = S.termYears <= maxT;
    out.push(`<div class="check"><div class="row"><span>Maximum term at age ${fmt(S.age, 0)}</span><b>${maxT} years <span class="pill ${okT ? 'ok' : 'bad'}">${okT ? 'OK' : 'Too long'}</span></b></div></div>`);
  }
  const lt = R.bdp.ltv[S.purpose];
  out.push(`<div class="check"><div class="row"><span>Loan-to-value <span class="pt">LTV</span></span><b>${pct(M.a.ltv, 1)} <span class="pill ${M.a.ltv > lt + 1e-9 ? 'bad' : 'ok'}">limit ${pct(lt, 0)}</span></b></div></div>`);
  box.innerHTML = out.join('');
}

/* ---------- Saved scenarios, JSON ---------- */
function renderScenarioList() {
  $('#scn-list').innerHTML = scenarios.length ? scenarios.map(x => {
    const a = C.loanAmounts(x.state);
    return `<li><span class="nm">${esc(x.name)}<small>${eur0(a.amount)} · ${fmt(x.state.termYears, 0, 1)} y · ${TYPE[x.state.type]} · saved ${dayLabel(String(x.saved).slice(0, 10))}</small></span>
      <button type="button" class="btn small" data-load="${esc(x.id)}">Load</button>
      <button type="button" class="icon-btn" style="box-shadow:none" data-del="${esc(x.id)}" aria-label="Delete ${esc(x.name)}" title="Delete"><svg class="i" aria-hidden="true"><use href="#i-trash"/></svg></button></li>`;
  }).join('') : '<li class="hint" style="border:0">Nothing saved yet. Your current inputs are kept automatically.</li>';
}
$('#scn-save').addEventListener('click', () => {
  const name = $('#scn-name').value.trim() || `Scenario ${scenarios.length + 1}`;
  const existing = scenarios.find(x => x.name.toLowerCase() === name.toLowerCase());
  const item = { id: existing ? existing.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, saved: new Date().toISOString(), state: JSON.parse(JSON.stringify(S)) };
  if (existing) Object.assign(existing, item); else scenarios.unshift(item);
  saveScenarios(); $('#scn-name').value = ''; renderScenarioList();
  toast(existing ? `Updated “${name}”` : `Saved “${name}”`);
});
$('#scn-name').addEventListener('keydown', e => { if (e.key === 'Enter') $('#scn-save').click(); });
$('#scn-list').addEventListener('click', e => {
  const l = e.target.closest('[data-load]'), d = e.target.closest('[data-del]');
  if (l) { const x = scenarios.find(s => s.id === l.dataset.load); if (x) { S = C.normaliseState(x.state); saveState(); changed({ refill: true }); toast(`Loaded “${x.name}”`); } }
  if (d) {
    const i = scenarios.findIndex(s => s.id === d.dataset.del); if (i < 0) return;
    const [gone] = scenarios.splice(i, 1); saveScenarios(); renderScenarioList();
    toast(`Deleted “${gone.name}”`, 'Undo', () => { scenarios.splice(i, 0, gone); saveScenarios(); renderScenarioList(); });
  }
});
/* Share sheet for a file (the reliable way to hand a file over in an installed iPhone app). Hidden where the browser cannot share files. */
const canShareFiles = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.csv', { type: 'text/csv' })] })); } catch (e) { return false; } };
async function shareFile(name, text, type) {
  try { await navigator.share({ files: [new File([text], name, { type })], title: name }); }
  catch (e) { if (e && e.name !== 'AbortError') toast('Could not open the share sheet'); }
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function exportJson() { return JSON.stringify({ app: 'mortgage-simulator', version: 1, exported: new Date().toISOString(), current: S, scenarios }, null, 2); }
export function importJson(text) {
  const d = JSON.parse(text);
  if (!d || d.app !== 'mortgage-simulator') throw new Error('Not a Mortgage Simulator file');
  if (d.current) S = C.normaliseState(d.current);
  let added = 0;
  for (const item of C.normaliseScenarios(d.scenarios)) {
    const i = scenarios.findIndex(s => s.id === item.id);
    if (i >= 0) scenarios[i] = item; else { scenarios.push(item); added++; }
  }
  saveState(); saveScenarios(); changed({ refill: true });
  return added;
}
$('#json-export').addEventListener('click', () => { download(`mortgage-simulator-${today()}.json`, exportJson(), 'application/json'); toast('Exported'); });
$('#json-share').addEventListener('click', () => shareFile(`mortgage-simulator-${today()}.json`, exportJson(), 'application/json'));
$('#json-import').addEventListener('click', () => $('#json-file').click());
$('#json-file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const n = importJson(await f.text()); toast(`Imported${n ? `, ${n} new scenario${n > 1 ? 's' : ''}` : ''}`); }
  catch (err) { toast('Could not import: ' + (err.message || 'invalid file')); }
});

/* ---------- Rates: scenarios, chart, stress ---------- */
const SCN = { flat: 'Flat', up: '+1 pp', down: '−1 pp', custom: 'Custom' };
function scenarioRows(sc) { return C.schedule(M.loan, { path: M.pathOf(sc) }); }
function renderRates() {
  const fixed = S.type === 'fixed';
  $('#scn-fixed-note').hidden = !fixed; $('#scn-controls').hidden = fixed;
  $('#custom-box').hidden = S.scenario !== 'custom';
  if (S.scenario === 'custom' && !fixed && M.ok) renderPathGrid();
  applyPathErrors();
  if (!M.ok) { $('#chart').innerHTML = invalidNote(); $('#scn-table').innerHTML = ''; $('#stress').innerHTML = ''; $('#rates-aside').textContent = ''; return; }
  $('#rates-aside').textContent = fixed ? '' : `Euribor ${S.indexMonths}M today ${pp(S.euribor)}`;
  if (M.pathErr.length) { $('#chart').innerHTML = '<p class="hint" style="margin:0">Fix the Euribor values marked above to see the chart.</p>'; $('#scn-table').innerHTML = ''; renderStress(); return; }
  const sc = fixed ? 'flat' : S.scenario;
  const rows = scenarioRows(sc);
  const alt = sc !== 'flat' ? M.rows : null;
  drawChart(rows, alt, sc);
  // scenarios table
  const list = fixed ? ['flat'] : ['flat', 'up', 'down', ...(S.custom.some(Number.isFinite) || S.scenario === 'custom' ? ['custom'] : [])];
  const body = list.map(k => {
    const r = k === 'flat' ? M.rows : scenarioRows(k);
    const t = C.totals(r);
    const hi = Math.max(...r.slice(0, -1).map(x => x.payment + x.stamp), r[0].payment + r[0].stamp);
    const desc = k === 'flat' ? `${pp(S.euribor)} throughout` : k === 'up' ? `${pp(S.euribor + 1)} from year 2` : k === 'down' ? `${pp(S.euribor - 1)} from year 2` : 'your path';
    return `<tr${k === sc ? ' class="best"' : ''}><td>${fixed ? 'Fixed rate' : SCN[k]}${fixed ? '' : `<small>${desc}</small>`}</td><td>${eur(hi)}</td><td>${eur0(t.interest + t.stamp)}<small>${eur0(t.payments)} paid</small></td></tr>`;
  }).join('');
  $('#scn-table').innerHTML = `<thead><tr><th>Scenario</th><th>Top payment</th><th>Interest</th></tr></thead><tbody>${body}</tbody>`;
  renderStress();
}
function renderStress() {
  const st = M.stress;
  $('#stress').innerHTML = `<ul class="lines">
      <li><span>Rate increase used <small>${S.type === 'fixed' ? 'fixed rate: no index to stress' : `term of ${fmt(S.termYears, 0, 1)} years, ${S.type} rate`}</small></span><span>${st.shock ? '+' + fmt(st.shock, 1) + ' pp' : 'none'}</span></li>
      <li><span>Payment under stress <small>constant payment at the stressed rate</small></span><span>${eur(st.payment)}</span></li>
      <li><span>Payment today</span><span>${eur(M.rows[0].payment + M.rows[0].stamp)}</span></li></ul>
    <p class="hint small" style="margin:10px 0 0">For variable and mixed rates, banks add ${R.bdp.shock.map(([y, s]) => `${fmt(s, 1)} pp`).join(', ')} to the index for terms up to 5 years, up to 10 years and longer, and check the effort rate (DSTI) stays under ${pct(R.bdp.dsti, 0)}. Enter your income on the Loan tab to see it.</p>`;
}
function applyPathErrors() {
  const bad = new Map(M.pathErr.map(x => [x.year - 2, x.msg]));
  $$('#path-grid [data-y]').forEach(x => {
    if (bad.has(+x.dataset.y)) { x.setAttribute('aria-invalid', 'true'); x.setAttribute('aria-describedby', 'path-err'); }
    else { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); }
  });
  $('#path-err').textContent = M.pathErr.map(x => `Year ${x.year}: ${x.msg}`).join(' ');
}
function renderPathGrid() {
  const grid = $('#path-grid');
  const n = Math.max(0, M.years - 1);
  if (grid.children.length !== n || document.activeElement?.closest('#path-grid') == null) {
    let carry = S.euribor;
    grid.innerHTML = Array.from({ length: n }, (_, i) => {
      const v = S.custom[i];
      if (Number.isFinite(v)) carry = v;
      return `<label>Year ${i + 2}<input class="field" inputmode="decimal" data-y="${i}" value="${Number.isFinite(v) ? inputFmt(v) : ''}" placeholder="${inputFmt(carry)}" aria-label="Euribor in year ${i + 2}, %"></label>`;
    }).join('');
  }
}
$('#path-grid').addEventListener('input', e => {
  const el = e.target.closest('[data-y]'); if (!el) return;
  const v = el.value.trim(), n = v ? C.parseNum(v) : null;   // NaN = not a number: flagged under the grid, no result until fixed
  const i = +el.dataset.y; while (S.custom.length <= i) S.custom.push(null);
  S.custom[i] = n;
  // refresh placeholders of later years
  let carry = Number.isFinite(S.euribor) ? S.euribor : 0;
  $$('#path-grid [data-y]').forEach((x, j) => { if (Number.isFinite(S.custom[j])) carry = S.custom[j]; else x.placeholder = inputFmt(carry); });
  clearTimeout(saveTimer); saveTimer = setTimeout(saveState, 250);
  M = compute(); renderRates();
});
$('#path-clear').addEventListener('click', () => { S.custom = []; $('#path-grid').innerHTML = ''; changed(); });

let chartData = null;
function drawChart(rows, alt, sc) {
  const W = Math.round(Math.min(760, Math.max(300, $('#chart').clientWidth || 640))), H = W < 520 ? 220 : 270, L = 50, Rm = 46, T = 12, B = 26;
  const w = W - L - Rm, h = H - T - B, n = rows.length;
  const pays = rows.map(x => x.payment + x.stamp);
  const allPays = alt ? pays.concat(alt.map(x => x.payment + x.stamp)) : pays;
  const maxP = niceMax(Math.max(...allPays.slice(0, -1), allPays[0]) * 1.08);
  const maxB = niceMax(M.loan.amount);
  const x = i => L + (n <= 1 ? 0 : i / (n - 1) * w);
  const yP = v => T + h - v / maxP * h;
  const yB = v => T + h - v / maxB * h;
  const pts = arr => arr.map((v, i) => `${x(i).toFixed(1)},${yP(v).toFixed(1)}`).join(' ');
  const payPts = pts(pays.slice(0, -1).length ? pays.slice(0, -1) : pays);
  const altPts = alt ? pts(alt.map(r => r.payment + r.stamp).slice(0, -1)) : '';
  const balPath = `M${x(0)},${yB(M.loan.amount)} ` + rows.map((r, i) => `L${x(i).toFixed(1)},${yB(r.balance).toFixed(1)}`).join(' ') + ` L${x(n - 1)},${T + h} L${x(0)},${T + h} Z`;
  const ticks = 4, grid = [], axL = [], axR = [];
  for (let k = 0; k <= ticks; k++) {
    const yy = T + h - k / ticks * h;
    grid.push(`<line x1="${L}" x2="${W - Rm}" y1="${yy}" y2="${yy}"/>`);
    axL.push(`<text x="${L - 6}" y="${yy + 4}" text-anchor="end">${fmt(maxP * k / ticks, 0)}\u00a0€</text>`);
    axR.push(`<text x="${W - Rm + 6}" y="${yy + 4}">${fmtK(maxB * k / ticks)}</text>`);
  }
  const yrs = Math.ceil(n / 12), step = yrs > (W < 520 ? 20 : 30) ? 10 : yrs > 12 ? 5 : yrs > 5 ? 2 : 1, axX = [];
  for (let y = 0; y <= yrs; y += step) { const i = Math.min(n - 1, y * 12); axX.push(`<text x="${x(i)}" y="${H - 6}" text-anchor="${y === 0 ? 'start' : 'middle'}">${y ? (W < 520 ? 'Y' : 'Year ') + y : 'Start'}</text>`); }
  // text alternative
  const first = pays[0], hi = Math.max(...pays.slice(0, -1), first), lo = Math.min(...pays.slice(0, -1), first);
  const hiI = pays.indexOf(hi);
  const half = rows.findIndex(r => r.balance <= M.loan.amount / 2);
  const summary = `${sc === 'flat' ? 'Euribor flat' : 'Scenario ' + SCN[sc]}: the payment starts at ${eur(first)}${hi > first + 0.5 ? `, peaks at ${eur(hi)} in ${C.ymLabel(rows[hiI].date)}` : ''}${lo < first - 0.5 ? `, lowest ${eur(lo)}` : ''}. Half the loan is repaid by ${half >= 0 ? C.ymLabel(rows[half].date) : '–'} and the last payment is in ${C.ymLabel(rows[n - 1].date)}.${alt ? ` The dashed line is Euribor flat, starting at ${eur(alt[0].payment + alt[0].stamp)}.` : ''}`;
  $('#chart').innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="chart-sum" tabindex="0">
      <g class="grid">${grid.join('')}</g>
      <path class="bal" d="${balPath}"/>
      ${alt ? `<polyline class="pay alt" points="${altPts}"/>` : ''}
      <polyline class="pay" points="${payPts}"/>
      <g class="ax">${axL.join('')}${axR.join('')}${axX.join('')}</g>
      <line class="cursor" id="cur" x1="0" x2="0" y1="${T}" y2="${T + h}" visibility="hidden"/>
    </svg>
    <div class="legend"><span><i></i>Monthly payment (left)</span><span><i class="bal"></i>Balance owed (right)</span>${alt ? '<span><i class="alt"></i>Payment, Euribor flat</span>' : ''}</div>
    <div class="readout" id="readout" aria-live="polite">Touch or hover the chart to read a month.<span class="kbd-hint"> Or focus it and use the arrow keys.</span></div>
    <figcaption class="sr-only" id="chart-sum">${esc(summary)}</figcaption>
    <p class="hint small" style="margin:4px 0 0">${esc(summary)}</p>`;
  chartData = { rows, alt, x, L, w, n, W };
  const svg = $('#chart svg');
  const at = e => { const r = svg.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width * W; return Math.round(Math.max(0, Math.min(1, (px - L) / w)) * (n - 1)); };
  svg.addEventListener('pointermove', e => showAt(at(e)));
  svg.addEventListener('pointerdown', e => showAt(at(e)));
  svg.addEventListener('keydown', e => {
    const cur = chartData.cur ?? -12;
    const d = { ArrowRight: 12, ArrowLeft: -12, ArrowUp: 1, ArrowDown: -1, Home: -1e9, End: 1e9 }[e.key];
    if (d == null) return; e.preventDefault(); showAt(Math.max(0, Math.min(n - 1, cur + d)));
  });
}
function showAt(i) {
  const { rows, alt, x } = chartData; chartData.cur = i;
  const r = rows[i], c = $('#cur');
  c.setAttribute('x1', x(i)); c.setAttribute('x2', x(i)); c.setAttribute('visibility', 'visible');
  $('#readout').innerHTML = `<b>${C.ymLabel(r.date)}</b> (month ${i + 1}) · TAN ${pp(r.rate)} · payment <b>${eur(r.payment + r.stamp)}</b>${alt && alt[i] ? ` (flat: ${eur(alt[i].payment + alt[i].stamp)})` : ''} · balance <b>${eur0(r.balance)}</b>`;
}
function niceMax(v) { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p; return 10 * p; }
function fmtK(v) { return v >= 1000 ? fmt(v / 1000, 0) + 'k €' : fmt(v, 0) + ' €'; }

let resizeT, lastW = innerWidth;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (ui.tab === 'rates' && innerWidth !== lastW) { lastW = innerWidth; renderRates(); } }, 150); });

/* ---------- Table ---------- */
function tableRows() {
  const extras = ui.tableExtra ? C.extrasFrom(erSpec(), S.start, M.loan.termMonths) : [];
  const sc = S.type === 'fixed' ? 'flat' : S.scenario;
  return C.schedule(M.loan, { path: M.pathOf(sc), extras, mode: ui.tableMode || 'term', waiveVariableFee: S.er.waive });
}
function renderTable() {
  const fail = html => { $('#amort').innerHTML = ''; $('#ycards').innerHTML = ''; $('#table-desc').innerHTML = html; $('#expand-all').hidden = true; };
  if (!M.ok) return fail(invalidNote());
  if (M.pathErr.length) return fail('<span class="hint">The Euribor path on the Rates tab has a value that is not valid, so there is no table yet.</span> <button type="button" class="btn small" data-goto-tab="rates">Fix it</button>');
  $('#expand-all').hidden = false;
  const rows = tableRows();
  const hasStamp = rows.some(r => r.stamp), hasExtra = rows.some(r => r.extra);
  const sc = S.type === 'fixed' ? 'flat' : S.scenario;
  $('#table-desc').textContent = `${eur0(M.loan.amount)} over ${fmt(S.termYears, 0, 1)} years, ${TYPE[S.type].toLowerCase()} rate${S.type !== 'fixed' ? `, Euribor scenario: ${SCN[sc]}` : ''}. Payments include stamp duty on interest${hasStamp ? '' : ' (none here)'}; insurance not included.`;
  const erOk = S.er.amount > 0;
  $('#table-extra-sw').hidden = !erOk;
  $('#table-extra').checked = !!ui.tableExtra;
  $('#table-extra-hint').textContent = erOk ? `${eur0(S.er.amount)} ${S.er.kind === 'yearly' ? 'every year from' : 'in'} ${C.ymLabel(erSpec().date)}, reducing the term (set on the Repay tab)` : '';
  const years = C.byYear(rows);
  const open = new Set(ui.open);
  const p3 = v => fmt(v, 3) + '\u00a0%';
  const tanOf = list => { const tans = [...new Set(list.map(r => r.rate))]; return tans.length > 1 ? `${p3(Math.min(...tans))}–${p3(Math.max(...tans))}` : p3(tans[0]); };
  // Wide screens: one table. Phones: one card per year (CSS shows one of the two).
  const cols = `<th scope="col">Period</th><th scope="col">TAN</th><th scope="col">Paid</th><th scope="col">Interest</th><th scope="col">Principal</th>${hasStamp ? '<th scope="col">Stamp duty</th>' : ''}${hasExtra ? '<th scope="col">Early repaid</th>' : ''}<th scope="col">Balance</th>`;
  const body = years.map(y => {
    const isOpen = open.has(y.year);
    let h = `<tr class="yr${y.extra ? ' has-extra' : ''}"><td><button type="button" class="xbtn" data-year="${y.year}" aria-expanded="${isOpen}">${icon('chev')}Year ${y.year}</button> <small>${C.ymLabel(y.from)}</small></td><td>${tanOf(y.rows)}</td><td>${eur(y.payment + y.stamp)}</td><td>${eur(y.interest)}</td><td>${eur(y.principal)}</td>${hasStamp ? `<td>${eur(y.stamp)}</td>` : ''}${hasExtra ? `<td>${y.extra ? eur(y.extra) : ''}</td>` : ''}<td>${eur(y.balance)}</td></tr>`;
    if (isOpen) h += y.rows.map(r => `<tr class="mo${r.extra ? ' has-extra' : ''}"><td>${C.ymLabel(r.date)}</td><td>${p3(r.rate)}</td><td>${eur(r.payment + r.stamp)}</td><td>${eur(r.interest)}</td><td>${eur(r.principal)}</td>${hasStamp ? `<td>${eur(r.stamp)}</td>` : ''}${hasExtra ? `<td>${r.extra ? eur(r.extra) + (r.fee ? `<br><small>fee ${eur(r.fee + r.feeStamp)}</small>` : '') : ''}</td>` : ''}<td>${eur(r.balance)}</td></tr>`).join('');
    return h;
  }).join('');
  $('#amort').innerHTML = `<caption class="sr-only">Amortization table by year; expand a year to see its months</caption><thead><tr>${cols}</tr></thead><tbody>${body}</tbody>`;
  const cell = (l, v, cls = '') => `<div><dt>${l}</dt><dd${cls ? ` class="${cls}"` : ''}>${v}</dd></div>`;
  $('#ycards').innerHTML = years.map(y => {
    const isOpen = open.has(y.year);
    return `<div class="ycard${y.extra ? ' has-extra' : ''}"><button type="button" class="ycard-h" data-year="${y.year}" aria-expanded="${isOpen}">${icon('chev')}Year ${y.year}<span class="when">${C.ymLabel(y.from)}</span></button>
      <dl>${cell('TAN', tanOf(y.rows))}${cell('Paid', eur(y.payment + y.stamp))}${cell('Interest', eur(y.interest))}${cell('Principal', eur(y.principal))}${hasStamp ? cell('Stamp duty', eur(y.stamp)) : ''}${hasExtra ? cell('Early repaid', y.extra ? eur(y.extra) : '–', 'ex') : ''}${cell('Balance', eur(y.balance))}</dl>
      ${isOpen ? `<div class="mlist">${y.rows.map(r => `<div class="mcard"><h4>${C.ymLabel(r.date)} <span>TAN ${p3(r.rate)}</span></h4><dl>${cell('Paid', eur(r.payment + r.stamp))}${cell('Interest', eur(r.interest))}${cell('Principal', eur(r.principal))}${hasStamp ? cell('Stamp duty', eur(r.stamp)) : ''}${hasExtra && r.extra ? cell('Early repaid', eur(r.extra) + (r.fee ? ` <small>fee ${eur(r.fee + r.feeStamp)}</small>` : ''), 'ex') : ''}${cell('Balance', eur(r.balance))}</dl></div>`).join('')}</div>` : ''}</div>`;
  }).join('');
  const all = open.size >= years.length;
  const ex = $('#expand-all');
  ex.innerHTML = `${icon('chev')}${all ? 'Collapse all years' : 'Expand all years'}`;
  ex.setAttribute('aria-expanded', String(all));
  ex.querySelector('svg').style.transform = all ? 'rotate(90deg)' : '';
}
$('[data-view="table"]').addEventListener('click', e => {
  const b = e.target.closest('[data-year]'); if (!b) return;
  const y = +b.dataset.year; const set = new Set(ui.open);
  if (set.has(y)) set.delete(y); else set.add(y);
  ui.open = [...set]; saveUi(); renderTable();
  [...document.querySelectorAll(`[data-year="${y}"]`)].find(x => x.offsetParent)?.focus();
});
$('#expand-all').addEventListener('click', () => {
  const n = C.byYear(tableRows()).length;
  ui.open = ui.open.length >= n ? [] : Array.from({ length: n }, (_, i) => i + 1); saveUi(); renderTable();
});
$('#table-extra').addEventListener('change', e => { ui.tableExtra = e.target.checked; saveUi(); renderTable(); });
$('#csv-btn').addEventListener('click', () => {
  if (!M.ok || M.pathErr.length) return toast('Fix the highlighted fields first');
  download(`mortgage-schedule-${today()}.csv`, C.toCsv(tableRows()), 'text/csv;charset=utf-8'); toast('CSV downloaded');
});
$('#csv-share').addEventListener('click', () => {
  if (!M.ok || M.pathErr.length) return toast('Fix the highlighted fields first');
  shareFile(`mortgage-schedule-${today()}.csv`, C.toCsv(tableRows()), 'text/csv');
});

/* ---------- Early repayment ---------- */
function erSpec() { return { kind: S.er.kind, amount: S.er.amount || 0, date: S.er.date || C.addMonths(S.start, 12) }; }
function renderRepay() {
  const out = $('#er-out');
  if (!M.ok) { out.innerHTML = `<div class="card card-pad">${invalidNote()}</div>`; $('#er-note').innerHTML = ''; setErr($('#f-eramt'), ''); setErr($('#f-erdate'), ''); return; }
  if (!$('#f-erdate').value) $('#f-erdate').value = erSpec().date;
  const spec = erSpec();
  const ev = C.validateEarly({ amount: S.er.amount, date: spec.date }, M.loan.amount, S.start, M.loan.termMonths);
  setErr($('#f-eramt'), ev.amount); setErr($('#f-erdate'), ev.date);
  if (ev.amount || ev.date) { out.innerHTML = '<div class="card card-pad"><p class="hint" style="margin:0">Fix the highlighted fields to see the result.</p></div>'; $('#er-note').innerHTML = ''; return; }
  if (M.pathErr.length) { out.innerHTML = `<div class="card card-pad">${'<p class="hint" style="margin:0 0 10px">The Euribor path on the Rates tab has a value that is not valid, so there is no result yet.</p><button type="button" class="btn small" data-goto-tab="rates">Fix it on the Rates tab</button>'}</div>`; return; }
  const sc = S.type === 'fixed' ? 'flat' : S.scenario;
  const m0 = C.monthsBetween(S.start, spec.date);
  const fixedAt = S.type === 'fixed' || (S.type === 'mixed' && m0 < S.fixedYears * 12);
  $('#er-note').innerHTML = `<p style="margin:0">Fee on ${C.ymLabel(spec.date)}: <b>${fixedAt ? pct(R.earlyRepayment.fixed, 0) : (S.er.waive && spec.date >= R.earlyRepayment.variableWaiverFrom ? '0 %' : pct(R.earlyRepayment.variable, 1))}</b> of the amount (${fixedAt ? 'fixed-rate period' : 'variable rate'}), plus 4 % Imposto do Selo on the fee. No fee applies after death, unemployment or a job move over 50 km, under the conditions in the law.</p>`;
  const r = C.earlyRepayment(M.loan, spec, { path: M.pathOf(sc), waiveVariableFee: S.er.waive });
  const P = r.payment, T = r.term;
  const win = T.netSaving >= P.netSaving ? 'term' : 'payment';
  const yearly = spec.kind === 'yearly';
  const lines = x => `<ul class="lines" style="margin-top:10px">
      <li class="good"><span>Interest saved</span><span>${eur(x.interestSaved)}</span></li>
      <li><span>Fee charged <small>incl. stamp duty</small></span><span>${eur(x.fee)}</span></li>
      <li><span>Repaid early${yearly ? ' in total' : ''}</span><span>${eur0(x.repaid)}</span></li>
      <li class="total"><span>Net saving</span><span>${eur(x.netSaving)}</span></li></ul>`;
  out.innerHTML = `
    <div class="opt-card${win === 'payment' ? ' win' : ''}">
      <h3>Lower the payment <span class="pill ${win === 'payment' ? 'ok' : 'muted'}">${win === 'payment' ? 'Saves more' : 'Same end date'}</span></h3>
      <div class="hint small">reduzir a prestação</div>
      <div class="big">${eur(P.paymentAfter)}<small>/month</small></div>
      <div><span class="from">${eur(P.paymentBefore)}</span> <span class="hint">from ${C.ymLabel(C.addMonths(spec.date, 1))}${yearly ? ', lower again each year' : ''}</span></div>${S.type === 'fixed' ? '' : '<div class="hint small">It still changes at rate reviews.</div>'}
      <div class="hint" style="margin-top:4px">Ends ${C.ymLabel(P.end)}</div>
      ${lines(P)}
    </div>
    <div class="opt-card${win === 'term' ? ' win' : ''}">
      <h3>Shorten the term <span class="pill ${win === 'term' ? 'ok' : 'muted'}">${win === 'term' ? 'Saves more' : 'Same payment'}</span></h3>
      <div class="hint small">reduzir o prazo</div>
      <div class="big">${C.ymLabel(T.end)}</div>
      <div><span class="from">${C.ymLabel(r.baseTotals.end)}</span> <span class="hint">${yrsMonths(T.monthsSaved)} sooner</span></div>
      <div class="hint" style="margin-top:4px">Same payment: ${eur(T.paymentAfter)}${S.type === 'fixed' ? '' : ', still changing at rate reviews'}</div>
      ${lines(T)}
    </div>`;
}

/* ---------- Compare ---------- */
function renderCompare() {
  const a = M.a;
  $('#cmp-desc').innerHTML = M.ok
    ? `Each offer uses the loan on the Loan tab: <b>${eur0(a.amount)}</b> over <b>${fmt(S.termYears, 0, 1)} years</b>, Euribor ${S.indexMonths}M at <b>${pp(S.euribor)}</b> (flat). Enter what each bank's FINE${tipBtn('fine')} says.`
    : invalidNote();
  const box = $('#offers');
  if (!box.contains(document.activeElement)) {
    box.className = 'offers' + (S.offers.length === 3 ? ' n3' : '');
    box.innerHTML = S.offers.map((o, i) => `
      <div class="card offer" data-i="${i}">
        <div class="offer-h"><input class="field" data-of="name" value="${esc(o.name)}" aria-label="Offer ${i + 1} name" maxlength="40">${S.offers.length > 2 ? `<button type="button" class="icon-btn" data-rm="${i}" aria-label="Remove ${esc(o.name)}" title="Remove">${icon('x')}</button>` : ''}</div>
        <div class="seg full" role="group" aria-label="Rate type, offer ${i + 1}">${['variable', 'fixed', 'mixed'].map(t => `<button type="button" data-ot="${t}" aria-pressed="${o.type === t}">${TYPE[t]}</button>`).join('')}</div>
        <div class="frow" style="margin-top:12px">
          ${o.type !== 'fixed' ? `<div class="fgroup"><label class="label" for="o${i}-spread">Spread</label><div class="unit-wrap"><input class="field" id="o${i}-spread" data-of="spread" inputmode="decimal" value="${inputFmt(o.spread)}"><span class="u">%</span></div></div>` : ''}
          ${o.type !== 'variable' ? `<div class="fgroup"><label class="label" for="o${i}-fixed">Fixed TAN</label><div class="unit-wrap"><input class="field" id="o${i}-fixed" data-of="fixedRate" inputmode="decimal" value="${inputFmt(o.fixedRate)}"><span class="u">%</span></div></div>` : ''}
          ${o.type === 'mixed' ? `<div class="fgroup"><label class="label" for="o${i}-fy">Fixed for</label><div class="unit-wrap wide"><input class="field" id="o${i}-fy" data-of="fixedYears" inputmode="decimal" value="${inputFmt(o.fixedYears)}"><span class="u">years</span></div></div>` : ''}
          <div class="fgroup"><label class="label" for="o${i}-fees">One-off fees</label><div class="unit-wrap"><input class="field" id="o${i}-fees" data-of="fees" data-money inputmode="decimal" placeholder="0" value="${inputFmt(o.fees, true)}"><span class="u">€</span></div></div>
          <div class="fgroup"><label class="label" for="o${i}-ins">Insurance <span class="opt">/month</span></label><div class="unit-wrap"><input class="field" id="o${i}-ins" data-of="insurance" data-money inputmode="decimal" placeholder="0" value="${inputFmt(o.insurance, true)}"><span class="u">€</span></div></div>
        </div>
      </div>`).join('');
  }
  applyOfferErrors();
  $('#offer-add').hidden = S.offers.length >= 3;
  if (!M.ok) { $('#cmp-table').innerHTML = ''; $('#cmp-win').innerHTML = ''; return; }
  const res = C.compareOffers(S, S.offers);
  const ok = res.filter(x => x.ok), best = ok.find(x => x.best);
  const second = ok.filter(x => !x.best).sort((p, q) => p.totalCost - q.totalCost)[0];
  $('#cmp-win').innerHTML = best ? `<b>${esc(best.name)}</b> costs the least over ${fmt(S.termYears, 0, 1)} years${second ? `: <b>${eur0(second.diff)}</b> less than ${esc(second.name)}` : ''}.` : '';
  $('#cmp-table').innerHTML = `<thead><tr><th>Offer</th><th>Payment<br><span style="text-transform:none">+ insurance</span></th><th>Total cost</th></tr></thead><tbody>` + res.map(x => x.ok
    ? `<tr${x.best ? ' class="best"' : ''}><td>${esc(x.name)}${x.best ? ' <span class="pill ok">Cheapest</span>' : ''}<small>${TYPE[x.type]} · TAN ${pp(x.tan)}<br>TAEG ${pct(x.taeg, 1)}</small></td><td>${eur(x.first)}<small>${eur(x.firstTotal)}</small></td><td>${eur0(x.totalCost)}<small>${x.best ? 'lowest' : '+' + eur0(x.diff)}</small></td></tr>`
    : `<tr><td>${esc(x.name)}</td><td colspan="2" class="hint">Fix the highlighted fields</td></tr>`).join('') + '</tbody>';
}
const OF_ID = { spread: 'spread', fixedRate: 'fixed', fixedYears: 'fy', fees: 'fees', insurance: 'ins' };
function applyOfferErrors() {
  S.offers.forEach((o, i) => {
    const e = C.validateOffer(o, S.termYears);
    for (const [k, id] of Object.entries(OF_ID)) setErr(document.getElementById(`o${i}-${id}`), e[k]);
  });
}
$('#offers').addEventListener('input', e => {
  const el = e.target.closest('[data-of]'); if (!el) return;
  const i = +el.closest('[data-i]').dataset.i, k = el.dataset.of;
  if (k === 'name') S.offers[i].name = el.value;
  else {
    // blank fees and insurance mean 0; a blank rate is an error under the field; text that is not a number is NaN (also an error)
    const t = el.value.trim();
    S.offers[i][k] = t ? C.parseNum(t, { money: el.hasAttribute('data-money') }) : (k === 'fees' || k === 'insurance' ? 0 : null);
  }
  changed();
});
$('#offers').addEventListener('click', e => {
  const t = e.target.closest('[data-ot]'), rm = e.target.closest('[data-rm]');
  if (t) { const i = +t.closest('[data-i]').dataset.i; S.offers[i].type = t.dataset.ot; document.activeElement.blur(); changed(); $(`[data-i="${i}"] [data-ot="${t.dataset.ot}"]`)?.focus(); }
  if (rm) { const i = +rm.dataset.rm; const [gone] = S.offers.splice(i, 1); document.activeElement.blur(); changed(); toast(`Removed ${gone.name}`, 'Undo', () => { S.offers.splice(i, 0, gone); changed(); }); }
});
$('#offers').addEventListener('focusout', e => {
  const el = e.target.closest('[data-of]'); if (!el || el.dataset.of === 'name' || Number.isNaN(S.offers[+el.closest('[data-i]').dataset.i][el.dataset.of])) return;
  const i = +el.closest('[data-i]').dataset.i; el.value = inputFmt(S.offers[i][el.dataset.of], el.hasAttribute('data-money'));
  setTimeout(() => { if (!$('#offers').contains(document.activeElement)) renderCompare(); }, 0);
});
$('#offer-add').addEventListener('click', () => {
  if (S.offers.length >= 3) return;
  S.offers.push({ name: `Bank ${'ABC'[S.offers.length]}`, type: 'fixed', spread: 1, fixedRate: 3.5, fixedYears: 3, fees: 500, insurance: 40 });
  changed();
});

/* ---------- Info sheet ---------- */
function tableHtml(t, label) {
  let prev = 0;
  const rows = t.rows.map(([lim, rate, ded]) => { const r = `<tr><td>${fmt(prev, 0)}–${fmt(lim, 0)} €</td><td>${pct(rate, 0)}</td><td>${eur(ded)}</td></tr>`; prev = lim; return r; });
  const flat = t.flat.map(([lim, rate]) => { const r = `<tr><td>${lim === Infinity ? `over ${fmt(prev, 0)} €` : `${fmt(prev, 0)}–${fmt(lim, 0)} €`}</td><td colspan="2">${pct(rate, 1)} flat (taxa única)</td></tr>`; prev = lim; return r; });
  return `<div style="overflow-x:auto"><table class="ctable"><caption class="sr-only">${label}</caption><thead><tr><th>Value</th><th>Rate</th><th>Deduct</th></tr></thead><tbody>${rows.join('')}${flat.join('')}</tbody></table></div>`;
}
function renderInfo() {
  const er = R.earlyRepayment, b = R.bdp, sd = R.stampDuty;
  $('#info-body').innerHTML = `
    <div class="fine" role="note" style="margin-bottom:14px">${icon('alert')}<span><strong>A simulation, not a bank offer.</strong> The binding figures are in the bank's FINE (Ficha de Informação Normalizada Europeia), which the bank must give you before you sign.</span></div>
    <h3>The payment</h3>
    <p>French method (método francês): equal payments of principal plus interest. Monthly interest = balance × TAN ÷ 12 (30/360 basis), rounded to the cent; the last payment absorbs the rounding. A variable rate is reviewed every 3, 6 or 12 months, matching the Euribor tenor, and the payment is recalculated over the months left. A mixed rate is fixed for N years, then works like a variable one. A negative Euribor lowers the TAN, never below 0 %.</p>
    <h3>Imposto do Selo</h3>
    <ul>
      <li><b>${pct(sd.interest, 0)} on each interest charge</b>, on top of the payment (verba 17.3.1). Interest on loans to buy, build or improve your own home is <b>exempt</b> (CIS art. 7.º n.º 1 l)), so the app turns it off for “Your home” and “Second home” and on for “To rent out”. You can change the switch.</li>
      <li><b>On the loan</b>, once: ${pct(sd.loan5yPlus, 1)} for 5 years or more, ${pct(sd.loan1to5y, 1)} for 1 to 5 years, ${pct(sd.loanPerMonthUnder1y, 2)} per month under a year (verba 17.1).</li>
      <li><b>${pct(sd.purchase, 1)} on the purchase</b> (verba 1.1). Young buyers get a deduction of up to ${pct(sd.purchase, 1)} × ${eur0(R.young.fullLimit)} (CIS art. 7.º-A).</li>
      <li>${pct(sd.fees, 0)} on bank commissions such as the early-repayment fee (verba 17.3.4).</li>
    </ul>
    <h3>IMT ${R.year}, mainland</h3>
    <p>IMT = value × marginal rate − deduction, on the higher of the price and the tax value (VPT); the app uses the price.</p>
    <p><b>Your home (habitação própria e permanente)</b></p>${tableHtml(R.imt.hpp, 'IMT for a primary home')}
    <p style="margin-top:10px"><b>Second home or to rent out</b></p>${tableHtml(R.imt.other, 'IMT for other housing')}
    <p style="margin-top:10px"><b>IMT Jovem.</b> Buyers aged ${R.young.maxAge} or under, buying their first permanent home: no IMT and no purchase stamp duty up to ${eur0(R.young.fullLimit)}; up to ${eur0(R.young.partialLimit)} both are charged only on the part above ${eur0(R.young.fullLimit)} (IMT at 8 %); above that, no exemption. When only one of two buyers qualifies, the exemption covers their half. The stamp duty on the loan is not exempt. The Azores and Madeira have higher limits, not covered here.</p>
    <h3>Early repayment fee</h3>
    <p>Up to ${pct(er.variable, 1)} of the amount repaid on a variable rate, and ${pct(er.fixed, 0)} on a fixed rate (or the fixed period of a mixed one), plus ${pct(sd.fees, 0)} stamp duty on the fee (DL 74-A/2017). The 2022–2025 waiver for variable-rate loans ended on 31 December 2025, so the fee applies in 2026. Parliament approved in the 2027 budget (November 2026) ending it for variable-rate loans, including mixed loans in their variable phase; it was not yet published when checked, so it is a switch on the Repay tab. Notice: 7 working days for a partial repayment, 10 for the whole loan.</p>
    <h3>Banco de Portugal limits</h3>
    <p>Revised macroprudential recommendation, for loans assessed from ${dayLabel(b.effective)} (“comply or explain”):</p>
    <ul>
      <li><b>LTV</b> (loan ÷ the lower of price and appraisal): ${pct(b.ltv.hpp, 0)} for your own permanent home, ${pct(b.ltv.secondary, 0)} for other purposes. Bank-owned properties no longer have a 100 % exception.</li>
      <li><b>DSTI</b> (all loan payments ÷ net monthly income): ${pct(b.dsti, 0)}, down from 50 %. Each bank may exceed it for up to ${pct(b.dstiExceptionShare, 0)} of its new loans per year.</li>
      <li><b>Stress test:</b> the DSTI uses a constant payment with the index raised by ${b.shock.map(([y, s], i) => `${fmt(s, 1)} pp${i === 0 ? ' (terms up to 5 years)' : i === 1 ? ' (5–10 years)' : ' (over 10 years)'}`).join(', ')} for variable and mixed rates. Income counts as at least 20 % lower for the contract years after age ${b.incomeCutAge}.</li>
      <li><b>Maximum term:</b> 40 years up to age 35, 35 years above (the oldest borrower).</li>
    </ul>
    <h3>TAEG (indicative)</h3>
    <p>The annual rate at which the money you receive (loan minus fees and loan stamp duty) equals the present value of everything you pay: payments, stamp duty on interest, insurance (DL 74-A/2017, annex). Euribor stays at today's value. Banks include costs you may not have entered (registration, deeds, exact insurance), so their TAEG will differ.</p>
    <h3>Not included</h3>
    <p>Notary, deed and land registry costs (add them under “Other one-off costs”), the property's tax value (VPT) if it is above the price, insurance that changes over time, and the Azores and Madeira tables.</p>
    <h3>Sources <span class="pt">checked ${dayLabel(R.checked)}</span></h3>
    <ol class="sources">${R.sources.map(s => `<li><a href="${s.url}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join('')}</ol>
    <h3>Privacy and theme</h3>
    <p>Everything stays in this browser (localStorage), unless you turn on Google Drive sync (the chip in the header): then the saved scenarios are also kept in your own Drive, and nowhere else. Works offline once loaded.</p>
    <button type="button" class="btn small" id="theme-system">Follow the system theme</button>`;
  renderThemeUi();
}
$('#info-btn').addEventListener('click', () => { renderInfo(); $('#info-dlg').showModal(); });
$('#info-close').addEventListener('click', () => $('#info-dlg').close());
$('#info-dlg').addEventListener('click', e => { if (e.target.id === 'theme-system') { applyTheme('system'); toast('Following the system theme'); } if (e.target === e.currentTarget) e.currentTarget.close(); });

/* ---------- Phone: payment bar while the result card is off screen ---------- */
let heroVisible = true;
function renderMinibar() {
  const bar = $('#minibar');
  // Shown while the result card is off screen. With invalid input it stays, dimmed, and says why there is no payment.
  const show = ui.tab === 'loan' && !heroVisible && M && !document.querySelector('dialog[open]');
  bar.hidden = !show;
  if (!show) return;
  bar.classList.toggle('invalid', !M.ok);
  if (M.ok) { const r0 = M.rows[0]; bar.setAttribute('aria-label', 'Back to the monthly payment'); bar.innerHTML = `<span>Monthly payment</span><span><b>${eur(r0.payment + r0.stamp)}</b> · TAEG ${Number.isFinite(M.taeg) ? pct(M.taeg, 1) : '–'}</span>`; }
  else { const n = M.blocking.length; bar.setAttribute('aria-label', 'Go to the first field to fix'); bar.innerHTML = `<span>Can’t calculate yet</span><span><b>Fix ${n} field${n > 1 ? 's' : ''}</b></span>`; }
}
if ('IntersectionObserver' in window) new IntersectionObserver(es => { heroVisible = es[0].isIntersecting; renderMinibar(); }).observe($('#result-card'));
$('#minibar').addEventListener('click', () => { if (M.ok) $('#result-card').scrollIntoView({ behavior: smooth(), block: 'start' }); else gotoError(); });

/* ---------- Start ---------- */
$('#checked').textContent = dayLabel(R.checked);
fillTips();
if (canShareFiles()) { $('#csv-share').hidden = false; $('#json-share').hidden = false; }
renderThemeUi();
fillInputs();
showTab(location.hash.slice(1) || ui.tab, false);
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
/* ---------- Drive sync (Tuna Sync) ---------- */
function registerSync() {
  const ts = window.TunaSync;
  if (!ts || !ts.register) return; // the shared script is missing (offline first visit, blocked): the app works as before
  const replaceScenarios = (list) => {
    scenarios = C.normaliseScenarios(list);
    persistScenarios();
    $('#toast').hidden = true; // an Undo on the old list would put back a scenario the new list doesn't have
    renderScenarioList();
  };
  ts.register({
    app: 'mortgage-simulator', title: 'Mortgage Simulator', schemaVersion: 1,
    exportData: () => JSON.parse(JSON.stringify(C.syncObject(scenarios))),
    importData: (d) => replaceScenarios(d && d.scenarios),
    clearData: () => replaceScenarios([]),
    isEmpty: (d) => !d || !Array.isArray(d.scenarios) || d.scenarios.length === 0,
    summarize: (d) => { const n = Array.isArray(d.scenarios) ? d.scenarios.length : 0; return `${n} saved scenario${n === 1 ? '' : 's'}`; },
  });
}
registerSync();
window.__ms = { get S() { return S; }, exportJson, importJson, C };
