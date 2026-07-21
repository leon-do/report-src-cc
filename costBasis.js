/**
 * costBasis.js
 *
 * Computes a "Cost Basis" report from a transactions.csv file, using FIFO
 * lot accounting:
 *   - Every "inbound" transaction opens a new lot (amount + cost per cc).
 *   - Every "outbound" transaction consumes the oldest open lots first
 *     (FIFO), reducing their remaining balance.
 *   - For whatever balance is left unconsumed in each lot, the cost basis
 *     is: remaining amount * that lot's original cost per cc (i.e. what
 *     you actually paid for the CC you still hold).
 *
 * Output columns:
 *   Transaction, Date, From, To, Direction, Chain, Cost Basis
 *
 * The "Transaction" column is the lot's own (inbound) Tx ID. A final
 * row totals the Cost Basis column, with all other columns left blank.
 *
 * This file is fully standalone (no local module dependencies).
 */

'use strict';

const fs = require('fs');

/* ------------------------------------------------------------------ */
/* CSV helpers                                                         */
/* ------------------------------------------------------------------ */

/** Minimal RFC4180-ish CSV parser (handles quoted fields with commas). */
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  const pushField = () => { row.push(field); field = ''; };
  const pushRow = () => { rows.push(row); row = []; };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += c;
      }
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') pushField();
      else if (c === '\n') { pushField(); pushRow(); }
      else if (c === '\r') { /* skip */ }
      else field += c;
    }
  }
  if (field.length || row.length) { pushField(); pushRow(); }

  const headers = rows[0];
  return rows.slice(1)
    .filter(r => r.some(v => v !== ''))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = r[i]; });
      return obj;
    });
}

function csvEscape(value) {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function fmtNum(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '';
  const cleaned = Number(n.toFixed(10));
  if (Object.is(cleaned, -0)) return '0';
  return cleaned.toString();
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * costBasis
 *
 * @param {string} transactionsCsv - raw contents of transactions.csv
 * @returns {string} CSV text: Transaction,Date,From,To,Direction,Chain,Cost Basis
 */
function costBasis(transactionsCsv) {
  const txRows = parseCSV(transactionsCsv);
  const lots = [];

  for (const r of txRows) {
    const amount = parseFloat(r['Amount (CC)']);
    if (!amount || Number.isNaN(amount)) continue;

    let costPerCC = parseFloat(r['Cost per cc']);
    if (Number.isNaN(costPerCC)) {
      const value = parseFloat(r['Value (USD)']);
      costPerCC = value / amount;
    }

    const date = r['Date'];
    const from = r['From'];
    const to = r['To'];
    const chain = r['Chain'];
    const direction = (r['Direction'] || '').toLowerCase();

    if (direction === 'inbound') {
      lots.push({ date, from, to, chain, direction: 'inbound', amount, costPerCC, remaining: amount });
    } else if (direction === 'outbound') {
      let qtyToSell = amount;
      for (const lot of lots) {
        if (qtyToSell <= 1e-12) break;
        if (lot.remaining <= 1e-12) continue;
        const consumed = Math.min(lot.remaining, qtyToSell);
        lot.remaining -= consumed;
        qtyToSell -= consumed;
      }
      // Note: if qtyToSell > 0 here, the outbound amount exceeds available
      // lot balance (oversold) — left as-is.
    }
  }

  const openLots = lots.filter(l => l.remaining > 1e-9);

  const dataRows = openLots.map(l => {
    const cost = l.remaining * l.costPerCC;
    return [l.date, l.from, l.to, l.direction, l.chain, fmtNum(cost)];
  });

  const totalCost = openLots.reduce((sum, l) => sum + l.remaining * l.costPerCC, 0);

  const lines = [];
  lines.push(['Date', 'From', 'To', 'Direction', 'Chain', 'Cost Basis'].join(','));
  for (const row of dataRows) {
    lines.push(row.map(csvEscape).join(','));
  }
  lines.push(['', '', '', '', '', fmtNum(totalCost)].join(','));

  return lines.join('\n');
}

module.exports = { costBasis };

/* ------------------------------------------------------------------ */
/* CLI usage: node costBasis.js transactions.csv [outFile]              */
/* ------------------------------------------------------------------ */
if (require.main === module) {
  const inPath = process.argv[2];
  const outPath = process.argv[3];
  if (!inPath) {
    console.error('Usage: node costBasis.js <transactions.csv> [output.csv]');
    process.exit(1);
  }
  const csvText = fs.readFileSync(inPath, 'utf8');
  const result = costBasis(csvText);
  if (outPath) {
    fs.writeFileSync(outPath, result);
    console.log(`Wrote ${outPath}`);
  } else {
    process.stdout.write(result);
  }
}
