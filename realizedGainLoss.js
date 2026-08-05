/**
 * realizedGainLoss.js
 *
 * Computes a "Realized Gain/Loss" report from a transactions.csv file,
 * using FIFO lot accounting:
 *   - Every "inbound" transaction opens a new lot (amount + cost per cc).
 *   - Every "outbound" transaction consumes the oldest open lots first
 *     (FIFO). Each (outbound tx, lot) match produces one realized row:
 *       Gain/Loss = (Selling Price per cc - Cost per cc) * amount matched
 *
 * Cost/Selling Price per cc = Value (USD) / Amount (CC), read by column
 * name. "Fee (USD)" (if present) is ignored for this calculation. If
 * Value (USD) is missing or zero for a row, this falls back to scanning
 * the row's other fields for the first non-zero dollar figure (handles
 * exports where the real USD amount ends up in an unexpected column).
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
 * realizedGainLoss
 *
 * @param {string} transactionsCsv - raw contents of transactions.csv
 * @returns {string} CSV text: Lot,Tx ID,Date,From,To,Direction,Chain,Amount,Cost,
 *                    Selling Price,Realized Gain/Loss
 */
function realizedGainLoss(transactionsCsv) {
  const txRows = parseCSV(transactionsCsv);

  const lots = [];            // open inbound lots, in FIFO order
  const realizedEntries = []; // one entry per (outbound tx, lot) match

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
      lots.push({ lotId, txId, date, from, to, chain, amount, costPerCC, remaining: amount });
    } else if (direction === 'outbound') {
      let qtyToSell = amount;
      const sellingPricePerCC = costPerCC; // outbound's own value/cc = proceeds price

      for (const lot of lots) {
        if (qtyToSell <= 1e-12) break;
        if (lot.remaining <= 1e-12) continue;

        const consumed = Math.min(lot.remaining, qtyToSell);
        lot.remaining -= consumed;
        qtyToSell -= consumed;

        realizedEntries.push({
          lotId: lot.lotId, txId: lot.txId, date, from, to, direction: 'outbound', chain,
          amount: consumed,
          costPerCC: lot.costPerCC,
          sellingPricePerCC,
          gainLoss: (sellingPricePerCC - lot.costPerCC) * consumed,
        });
      }
      // Note: if qtyToSell > 0 here, the outbound amount exceeds available
      // lot balance (oversold) — left as-is.
    }
  }

  const dataRows = realizedEntries.map(e => [
    e.lotId, e.txId, e.date, e.from, e.to, e.direction, e.chain,
    fmtNum(e.amount), fmtNum(e.costPerCC), fmtNum(e.sellingPricePerCC), fmtNum(e.gainLoss),
  ]);

  const totalRealized = realizedEntries.reduce((sum, e) => sum + e.gainLoss, 0);

  const lines = [];
  lines.push(['Lot', 'Tx ID', 'Date', 'From', 'To', 'Direction', 'Chain', 'Amount', 'Cost', 'Selling Price', 'Realized Gain/Loss'].join(','));
  for (const row of dataRows) {
    lines.push(row.map(csvEscape).join(','));
  }
  lines.push(['', '', '', '', '', '', '', '', '', '', fmtNum(totalRealized)].join(','));

  return lines.join('\n');
}

module.exports = { realizedGainLoss };

/* ------------------------------------------------------------------ */
/* CLI usage: node realizedGainLoss.js transactions.csv [outFile]       */
/* ------------------------------------------------------------------ */
if (require.main === module) {
  const inPath = process.argv[2];
  const outPath = process.argv[3];
  if (!inPath) {
    console.error('Usage: node realizedGainLoss.js <transactions.csv> [output.csv]');
    process.exit(1);
  }
  const csvText = fs.readFileSync(inPath, 'utf8');
  const result = realizedGainLoss(csvText);
  if (outPath) {
    fs.writeFileSync(outPath, result);
    console.log(`Wrote ${outPath}`);
  } else {
    process.stdout.write(result);
  }
}
