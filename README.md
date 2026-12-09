# Mortgage Simulator

A Portuguese home-loan (crédito habitação) simulator. Enter Euribor plus your bank's spread, or a fixed or mixed rate, to see the monthly payment, an indicative TAEG, the IMT and Imposto do Selo you pay at signing, and a full repayment table. You can also test Euribor scenarios, compare paying early to shorten the term or to lower the payment, and put bank offers side by side.

**Live:** https://afonsobranco.github.io/mortgage-simulator/

A small, installable web app that works offline, with no dependencies, no account and no tracking. Part of [Tuna's Utility Tools](https://afonsobranco.github.io/).

> **A simulation, not a bank offer.** Figures are estimates from the values you enter. The binding TAN, TAEG and costs are in the bank's FINE (Ficha de Informação Normalizada Europeia), which the bank must give you before you sign.

## Features

- **Loan**
  - Inputs: property price; down payment or loan amount; optional appraisal value; LTV against the Banco de Portugal limit; term; first payment month.
  - Purpose: your own permanent home (HPP), a second home, or a home to rent out.
  - IMT Jovem: every buyer is 35 or under, or one of two buyers is.
- **Rate (TAN)**
  - Variable: Euribor 3, 6 or 12 months plus a spread, reviewed at the same interval.
  - Fixed: one rate for the whole term.
  - Mixed: fixed for N years, then Euribor plus a spread.
  - You type the Euribor value. The app links to the official source (EMMI) and records the date you entered it.
- **Results**
  - The monthly payment, with Imposto do Selo on interest when it applies, and the total with life and home insurance.
  - Total interest, total paid, and total cost including one-off fees.
  - An indicative TAEG computed from the cash flows.
  - Upfront costs: IMT, Imposto do Selo on the purchase and on the loan, and the cash needed at signing.
- **Affordability**: from your net monthly household income, other loan payments and the oldest borrower's age, the effort rate (DSTI) today and under the Banco de Portugal stress test, the maximum term for that age, and the LTV.
- **Rates**
  - Euribor flat, +1 pp, −1 pp, or a custom path set year by year.
  - An SVG chart of the payment over time and the outstanding balance, with a text summary and keyboard or touch readout.
  - A scenario table and the stress-test payment.
- **Table**: the amortization table by year, expandable to months, optionally with the early repayment. Exports to CSV (semicolon-separated with decimal commas, so it opens directly in Portuguese Excel).
- **Repay early**
  - A one-off amount on a date, or a recurring amount every year.
  - "Lower the payment" and "Shorten the term" side by side: the new payment or end date, the interest saved, the fee charged, and the net saving.
- **Compare**: two or three bank offers (variable, fixed or mixed; fees; monthly insurance) on the same loan, with the total cost over the term and the cheapest offer.
- **Saving**
  - The current inputs are kept automatically.
  - You can save named scenarios and export or import everything as JSON.

Numbers use the pt-PT format (`1 234,56 €`, `3,15 %`). Inputs accept a comma or a dot as the decimal separator, and `250.000` in a money field means 250 000. The UI is in English, with the official Portuguese terms alongside. Light and dark mode follow the system, and you can switch them.

## Rules used (mainland Portugal, checked 4 December 2026)

Every year-specific number lives in [`rules.js`](rules.js), so a yearly update means swapping that one file.

### Payment

- **Method**: French method (constant payments). Monthly interest is balance × TAN ÷ 12 (30/360), rounded to the cent. The last payment absorbs the rounding.
- **Variable rates**: reviewed every 3, 6 or 12 months to match the Euribor tenor, and the payment is recalculated over the months left.
- **Mixed rates**: fixed for N years, then they work like a variable rate.
- **Negative Euribor**: lowers the TAN, but never below 0 %.
- **Checked against published figures**: Santander's representative examples from November 2026 (150 000 €, 30 years).
  - Mixed: 24 payments of 644,61 € at 3,150 %, then 336 payments of 686,49 € at 3,683 %.
  - Fixed: 805,23 € at 5 % over 30 years, and 1 580,01 € at 4,85 % over 10 years.
  - The engine reproduces the mixed and 30-year figures exactly, and the 10-year one to within 1 cent.

### Imposto do Selo

Tabela Geral do Imposto do Selo (TGIS):

| What | Rate | Verba |
|---|---|---|
| Interest, each payment | 4 % on top of the payment | 17.3.1 |
| The loan, once | 0,6 % (5 years or more), 0,5 % (1–5 years), 0,04 % per month (under 1 year) | 17.1 |
| The purchase | 0,8 % | 1.1 |
| Bank commissions (e.g. the early-repayment fee) | 4 % | 17.3.4 |

- **Interest on a home loan is exempt.** Interest on loans to buy, build, rebuild or improve "habitação própria" is exempt from the 4 % (Código do Imposto do Selo, art. 7.º n.º 1 l)). The app therefore turns it **off** for "Your home" and "Second home" and **on** for "To rent out", with a switch to override it.
  - Santander's published payments match the annuity with no stamp duty on interest, which agrees with this.
  - The task asked for the 4 % on every payment, so this is a deliberate change to the brief.
- **Young buyers**: a deduction from the 0,8 % of up to 0,8 % × 330 539 € (CIS art. 7.º-A, DL 48-A/2024). In practice the stamp duty is charged only on the part above 330 539 €, and there is no exemption above 660 982 €. The stamp duty on the loan is not exempt.

### IMT 2026

Lei n.º 73-A/2025 (OE 2026) and AT Ofício-Circulado 40129/2026. IMT is value × marginal rate − deduction (parcela a abater).

| Value (€) | Primary home (HPP) | Other housing | IMT Jovem (HPP, 35 or under) |
|---|---|---|---|
| up to 106 346 | 0 % | 1 % | 0 % up to 330 539 |
| 106 346 – 145 470 | 2 % − 2 126,92 | 2 % − 1 063,46 | ″ |
| 145 470 – 198 347 | 5 % − 6 491,02 | 5 % − 5 427,56 | ″ |
| 198 347 – 330 539 | 7 % − 10 457,96 | 7 % − 9 394,50 | ″ |
| 330 539 – 660 982 (other: – 633 931) | 8 % − 13 763,35 | 8 % − 12 699,89 | 8 % − 26 443,12 |
| up to 1 150 853 | 6 % flat | 6 % flat | 6 % flat |
| above | 7,5 % flat | 7,5 % flat | 7,5 % flat |

- **Who qualifies for IMT Jovem**: buyers aged 35 or under, buying their first permanent home. When only one of two buyers qualifies, the exemption covers their half.
- **What the app does not cover**: IMT is charged on the higher of the price and the tax value (VPT), but the app uses the price. The Azores and Madeira tables are not covered.

### Early repayment fee

The fee is set by DL 74-A/2017 and charged on the amount repaid:

| When | Fee |
|---|---|
| Variable rate | up to 0,5 % |
| Fixed rate, or the fixed period of a mixed rate | 2 % |
| On top of either | 4 % Imposto do Selo on the fee |

- **The waiver has ended.** The 2022–2025 waiver for variable-rate loans ended on 31 December 2025, so **the fee applies in 2026**.
- **It may go in 2027.** In November 2026, Parliament approved ending the fee for variable-rate loans from 2027, including mixed loans in their variable phase, in the 2027 budget (OE 2027). It was not yet published in Diário da República when checked, so it is an opt-in switch on the Repay tab.
- **No fee** in the legal cases: death, unemployment, or a job move of more than 50 km.

### Banco de Portugal macroprudential recommendation

The revised recommendation applies to loans assessed from 1 August 2026, on a "comply or explain" basis.

- **LTV** (loan ÷ the lower of price and appraisal): 90 % for your own permanent home, 80 % otherwise. The 100 % exception for bank-owned property was removed.
- **DSTI** (all loan payments ÷ net monthly income): 45 %, down from 50 %. Each bank may exceed it for up to 10 % of its new loans per year.
- **Stress test**: the DSTI uses a constant payment with the index raised for variable and mixed rates, depending on the original term:

  | Original term | Index increase |
  |---|---|
  | up to 5 years | +0,5 pp |
  | 5 to 10 years | +1 pp |
  | over 10 years | +1,5 pp |

  For the contract years after age 70, income counts as at least 20 % lower.
- **Maximum term**: 40 years for borrowers up to age 35, and 35 years above.
  - The average-maturity target was removed.
  - On a borrower aged exactly 35, the ESRB notification and the Portuguese press disagree. The app follows the press: aged 35 gets 40 years.

### TAEG (indicative)

The TAEG is the annual rate X at which the amount you receive (the loan minus the fees and loan stamp duty paid at signing) equals the present value of every payment, its stamp duty and the insurance. Payment k falls at k/12 years (DL 74-A/2017, annex), and Euribor is held flat.

The app's figure is marked as indicative. For Santander's mixed example it gives 4,30 %, against the bank's published 4,2 %. The bank's insurance schedule isn't published, so the costs can't be matched exactly.

### Sources (checked 4 December 2026)

- AT, Ofício-Circulado n.º 40129/2026, IMT practical tables from 1 January 2026: https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/legislacao/instrucoes_administrativas/Documents/Oficio_circulado_40129_2026.pdf
- AT, Código do IMT, art. 17.º: https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/cimt/Pages/cimt17.aspx
- AT, Tabela Geral do Imposto do Selo: https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/selo/Pages/ccod-selo-tabgiselo.aspx
- AT, Código do Imposto do Selo, art. 7.º: https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/selo/Pages/selo7.aspx
- AT, Código do Imposto do Selo, art. 7.º-A (young buyers): https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/selo/Pages/selo7a.aspx
- Government FAQ on the IMT and Imposto do Selo exemption for young buyers: https://portugal.gov.pt/gc24/comunicacao/noticias/perguntas-mais-frequentes-sobre-a-isencao-de-imt-e-is
- Banco de Portugal, ESRB notification of the revised macroprudential recommendation (July 2026): https://www.esrb.europa.eu/pub/pdf/other/Esrb.notification260702_Othermacroprudentialmeasures_PT~155a9efa59.en.pdf
- Banco de Portugal, limits on LTV, DSTI and maturity: https://www.bportugal.pt/page/limites-ao-racio-ltv-ao-dsti-e-maturidade
- CGD Saldo Positivo, early-repayment fee in 2026 and the OE 2027 change (26 November 2026): https://www.cgd.pt/Site/Saldo-Positivo/o-banco-e-eu/Pages/comissao-de-amortizacao.aspx
- Decreto-Lei n.º 74-A/2017: https://www.bportugal.pt/legislacao/decreto-lei-no-74-a2017-de-23-de-junho
- EMMI, official Euribor rates: https://www.emmi-benchmarks.eu/benchmarks/euribor/
- Santander, crédito habitação representative examples (November 2026): https://www.santander.pt/credito-habitacao

## Development

There is no build step. Serve the folder and open it:

```bash
PORT=8112 node ../afonsobranco.github.io/scripts/serve.mjs .
```

The tests cover:

- payments against the published bank examples and hand-checked annuities;
- stamp duty on interest, the loan and the purchase;
- rate reviews for 3, 6 and 12 months and for mixed loans;
- both early-repayment options and the fee rules;
- the IMT brackets and IMT Jovem;
- the TAEG;
- the stress test and DSTI income;
- the 0 % rate, 1-year and 40-year edge cases;
- CSV export and the JSON round trip.

Run them with:

```bash
node test/core.test.mjs
```

The files are:

| File | What it holds |
|---|---|
| `rules.js` | year-specific numbers and sources |
| `core.js` | pure calculation logic |
| `app.js` | UI |
| `index.html` | markup and styles |
| `sw.js` | offline cache, scoped to `/mortgage-simulator/` |
| `manifest.webmanifest` | PWA manifest |
| `icons/` | app icons |

Optional Google Drive sync (Tuna Sync, the chip in the header) keeps the saved scenarios in the app's hidden folder in your own Drive; the inputs on screen stay on the device.

Storage uses `localStorage` keys prefixed `mortgage-simulator-` (`-state`, `-scenarios`, `-ui`, `-theme`), because the origin is shared with other tools.
