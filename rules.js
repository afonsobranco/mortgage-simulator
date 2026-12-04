/* Year-specific rules for mainland Portugal. Every number that changes with a budget, a decree or a
   Banco de Portugal recommendation lives here, so a yearly update is a single swap of this file.
   Checked on 2026-12-04. Sources are listed at the bottom and shown in the app's info sheet. */

export const RULES = {
  year: 2026,
  checked: '2026-12-04',

  /* Imposto do Selo (Tabela Geral do Imposto do Selo, TGIS) */
  stampDuty: {
    purchase: 0.008,        // verba 1.1: acquisition of a property, on the price
    loanPerMonthUnder1y: 0.0004, // verba 17.1.1: credit under one year, per month or part of a month
    loan1to5y: 0.005,       // verba 17.1.2: credit of one year or more (and under five)
    loan5yPlus: 0.006,      // verba 17.1.3: credit of five years or more
    interest: 0.04,         // verba 17.3.1: on each interest charge...
    // ...except loans for buying, building, rebuilding or improving "habitação própria" (CIS art. 7.º n.º 1 l)).
    interestExemptPurposes: ['hpp', 'secondary'],
    fees: 0.04,             // verba 17.3.4: bank commissions, e.g. the early-repayment fee
  },

  /* IMT, art. 17.º CIMT, values for the mainland from 1 Jan 2026 (Lei n.º 73-A/2025, Ofício-Circulado 40129/2026).
     Progressive rows: [upper limit, marginal rate, parcela a abater]. Above the last row: flat rates. */
  imt: {
    hpp: {    // Tabela I: habitação própria e permanente
      rows: [[106346, 0, 0], [145470, 0.02, 2126.92], [198347, 0.05, 6491.02], [330539, 0.07, 10457.96], [660982, 0.08, 13763.35]],
      flat: [[1150853, 0.06], [Infinity, 0.075]],
    },
    young: {  // Tabela II: HPP bought by buyers aged 35 or under (IMT Jovem, DL 48-A/2024)
      rows: [[330539, 0, 0], [660982, 0.08, 26443.12]],
      flat: [[1150853, 0.06], [Infinity, 0.075]],
    },
    other: {  // Tabela III: other housing (secondary home, to rent out)
      rows: [[106346, 0.01, 0], [145470, 0.02, 1063.46], [198347, 0.05, 5427.56], [330539, 0.07, 9394.50], [633931, 0.08, 12699.89]],
      flat: [[1150853, 0.06], [Infinity, 0.075]],
    },
  },

  /* Young buyers (IMT Jovem): first HPP purchase, aged 35 or under on the deed date. */
  young: {
    maxAge: 35,
    fullLimit: 330539,      // no IMT and no purchase stamp duty up to this value
    partialLimit: 660982,   // above fullLimit and up to this, tax only on the excess; above it, no exemption
    // CIS art. 7.º-A: deduction from the verba 1.1 stamp duty, up to 0,8 % × fullLimit.
  },

  /* Early repayment fee (comissão de reembolso antecipado), DL 74-A/2017, on the amount repaid.
     The 2022–2025 waiver for variable-rate loans ended on 31 Dec 2025, so in 2026 banks may charge it again.
     The OE2027 budget, voted in Parliament in November 2026, removes it for variable-rate loans (and mixed loans in
     their variable phase) from 2027; not yet published in Diário da República when checked, so it is an opt-in switch. */
  earlyRepayment: {
    variable: 0.005,
    fixed: 0.02,
    variableWaiverFrom: '2027-01', // used only when the user turns the OE2027 switch on
  },

  /* Banco de Portugal macroprudential recommendation, revised version for loans assessed from 1 Aug 2026. */
  bdp: {
    effective: '2026-08-01',
    ltv: { hpp: 0.9, secondary: 0.8, rental: 0.8 },     // loan ÷ lower of price and appraisal
    dsti: 0.45,                    // all credit instalments ÷ net monthly income
    dstiExceptionShare: 0.10,      // share of each bank's yearly new credit that may exceed it
    // Index increase in the DSTI test, by original maturity in years (variable and mixed rates): [up to years, +pp]
    shock: [[5, 0.5], [10, 1], [Infinity, 1.5]],
    // Maximum maturity by the borrower's age: [up to age, max years]
    maturity: [[35, 40], [Infinity, 35]],
    incomeCutAge: 70,              // income counted as reduced in contract years after age 70...
    incomeCut: 0.2,                // ...by at least 20 %
  },

  sources: [
    { id: 'imt', title: 'AT, Ofício-Circulado n.º 40129/2026 (6 Jan 2026): IMT practical tables from 1 Jan 2026', url: 'https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/legislacao/instrucoes_administrativas/Documents/Oficio_circulado_40129_2026.pdf' },
    { id: 'cimt17', title: 'AT, Código do IMT, art. 17.º (wording of Lei n.º 73-A/2025, OE 2026)', url: 'https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/cimt/Pages/cimt17.aspx' },
    { id: 'tgis', title: 'AT, Tabela Geral do Imposto do Selo (verbas 1.1, 17.1, 17.3)', url: 'https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/selo/Pages/ccod-selo-tabgiselo.aspx' },
    { id: 'cis7', title: 'AT, Código do Imposto do Selo, art. 7.º n.º 1 l): interest on loans for "habitação própria" is exempt', url: 'https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/selo/Pages/selo7.aspx' },
    { id: 'cis7a', title: 'AT, Código do Imposto do Selo, art. 7.º-A: young buyers (DL 48-A/2024)', url: 'https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/selo/Pages/selo7a.aspx' },
    { id: 'jovem', title: 'Government FAQ on the IMT and Imposto do Selo exemption for young buyers', url: 'https://portugal.gov.pt/gc24/comunicacao/noticias/perguntas-mais-frequentes-sobre-a-isencao-de-imt-e-is' },
    { id: 'bdp', title: 'Banco de Portugal, notification to the ESRB of the revised macroprudential recommendation (July 2026)', url: 'https://www.esrb.europa.eu/pub/pdf/other/Esrb.notification260702_Othermacroprudentialmeasures_PT~155a9efa59.en.pdf' },
    { id: 'bdp-page', title: 'Banco de Portugal, limits on LTV, DSTI and maturity', url: 'https://www.bportugal.pt/page/limites-ao-racio-ltv-ao-dsti-e-maturidade' },
    { id: 'fee', title: 'CGD Saldo Positivo, early-repayment fee in 2026 and the OE2027 change (26 Nov 2026)', url: 'https://www.cgd.pt/Site/Saldo-Positivo/o-banco-e-eu/Pages/comissao-de-amortizacao.aspx' },
    { id: 'fee-dl', title: 'Decreto-Lei n.º 74-A/2017 (housing credit; early repayment, TAEG annex)', url: 'https://www.bportugal.pt/legislacao/decreto-lei-no-74-a2017-de-23-de-junho' },
    { id: 'euribor', title: 'EMMI, official Euribor rates', url: 'https://www.emmi-benchmarks.eu/benchmarks/euribor/' },
    { id: 'santander', title: 'Santander, crédito habitação representative examples (Nov 2026), used to check the maths', url: 'https://www.santander.pt/credito-habitacao' },
  ],
};
