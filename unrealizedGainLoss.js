/**
 * unrealizedGainLoss.js
 *
 * Computes an "Unrealized Gain/Loss" report from a transactions.csv file,
 * using FIFO lot accounting:
 *   - Every "inbound" transaction opens a new lot (amount + cost per cc).
 *   - Every "outbound" transaction consumes the oldest open lots first
 *     (FIFO), reducing their remaining balance.
 *   - Whatever balance is left unconsumed across all lots is "unrealized" —
 *     valued against an assumed current fair-market-value (FMV) per cc.
 *
 * Cost per cc = Value (USD) / Amount (CC), read by column name. "Fee
 * (USD)" (if present) is ignored for this calculation. If Value (USD)
 * is missing or zero for a row, this falls back to scanning the row's
 * other fields for the first non-zero dollar figure (handles exports
 * where the real USD amount ends up in an unexpected column).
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

/** Derive cost per cc for a parsed row, given its amount. Reads columns
 *  by NAME (not position), so this is unaffected by column reordering
 *  as long as the header names themselves stay the same.
 *  Primary source: "Value (USD)". Fallback: "Category", only used if
 *  Value (USD) is missing/zero AND Category itself parses as a plain
 *  number (covers older exports where the dollar figure landed in the
 *  Category column instead). */
function getCostPerCC(row, amount) {
  let dollarValue = parseFloat(row['Value (USD)']);
  if (Number.isNaN(dollarValue) || dollarValue === 0) {
    const categoryAsNumber = parseFloat(row['Category']);
    if (!Number.isNaN(categoryAsNumber) && categoryAsNumber !== 0 &&
        String(row['Category']).trim() === String(categoryAsNumber)) {
      dollarValue = categoryAsNumber;
    }
  }
  return (!Number.isNaN(dollarValue) && dollarValue !== 0 && amount)
    ? dollarValue / amount
    : NaN;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * unrealizedGainLoss
 *
 * @param {string} transactionsCsv - raw contents of transactions.csv
 * @param {Object} [opts]
 * @param {number} [opts.assumedFMV=0.14] - assumed current fair-market value per cc
 * @returns {string} CSV text in the same shape as unrealized_gain_loss.csv
 */
function unrealizedGainLoss(transactionsCsv, opts = {}) {
  const assumedFMV = opts.assumedFMV !== undefined ? opts.assumedFMV : 0.14;

  const txRows = parseCSV(transactionsCsv);
  const lots = [];

  for (const r of txRows) {
    const amount = parseFloat(r['Amount (CC)']);
    if (!amount || Number.isNaN(amount)) continue;

    const costPerCC = getCostPerCC(r, amount);
    const lotId = r['Lot'];
    const txId = r['Tx ID'];
    const date = r['Date'];
    const from = r['From'];
    const to = r['To'];
    const chain = r['Chain'];
    const direction = (r['Direction'] || '').toLowerCase();

    if (direction === 'inbound') {
      lots.push({ lotId, txId, date, from, to, chain, direction: 'inbound', amount, costPerCC, remaining: amount });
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
    const unrealized = (assumedFMV - l.costPerCC) * l.remaining;
    return [
      l.lotId, l.txId, l.date, l.from, l.to, l.direction, l.chain,
      fmtNum(l.remaining), fmtNum(l.costPerCC), fmtNum(assumedFMV), fmtNum(unrealized),
    ];
  });

  const totalUnrealized = openLots.reduce(
    (sum, l) => sum + (assumedFMV - l.costPerCC) * l.remaining, 0
  );

  const lines = [];
  lines.push(['Lot', 'Tx ID', 'Date', 'From', 'To', 'Direction', 'Chain', 'Amount', 'Cost ', 'FMV per CC', 'Unrealized Gain/Loss'].join(','));
  for (const row of dataRows) {
    lines.push(row.map(csvEscape).join(','));
  }
  lines.push(['', '', '', '', '', '', '', '', '', '', fmtNum(totalUnrealized)].join(','));

  return lines.join('\n');
}

module.exports = { unrealizedGainLoss };

/* ------------------------------------------------------------------ */
/* CLI usage: node unrealizedGainLoss.js transactions.csv [outFile]     */
/* ------------------------------------------------------------------ */
if (require.main === module) {
  const inPath = process.argv[2];
  const outPath = process.argv[3];
  if (!inPath) {
    console.error('Usage: node unrealizedGainLoss.js <transactions.csv> [output.csv] [assumedFMV]');
    process.exit(1);
  }
  const assumedFMV = process.argv[4] !== undefined ? parseFloat(process.argv[4]) : 0.14;
  const csvText = fs.readFileSync(inPath, 'utf8');
  const result = unrealizedGainLoss(csvText, { assumedFMV });
  if (outPath) {
    fs.writeFileSync(outPath, result);
    console.log(`Wrote ${outPath}`);
  } else {
    process.stdout.write(result);
  }
}
