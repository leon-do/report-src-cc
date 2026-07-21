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
 * Output columns:
 *   Transaction, Date, From, To, Direction, Chain, Amount, Cost,
 *   Selling Price, Realized Gain/Loss
 *
 * The "Transaction" column is the outbound transaction's own Tx ID.
 * When a single outbound transaction has to draw from more than one
 * lot to be fully covered, each split gets its own row but shares the
 * same Transaction ID (since they all come from the same outbound tx).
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
 * realizedGainLoss
 *
 * @param {string} transactionsCsv - raw contents of transactions.csv
 * @returns {string} CSV text: Transaction,Date,From,To,Direction,Chain,
 *                    Amount,Cost,Selling Price,Realized Gain/Loss
 */
function realizedGainLoss(transactionsCsv) {
  const txRows = parseCSV(transactionsCsv);

  const lots = [];            // open inbound lots, in FIFO order
  const realizedEntries = []; // one entry per (outbound tx, lot) match

  for (const r of txRows) {
    const amount = parseFloat(r['Amount (CC)']);
    if (!amount || Number.isNaN(amount)) continue;

    // Cost per cc: prefer an explicit "Cost per cc" column, else derive
    // it the same way the reference sheet does: Value (USD) / Amount (CC).
    let costPerCC = parseFloat(r['Cost per cc']);
    if (Number.isNaN(costPerCC)) {
      const value = parseFloat(r['Value (USD)']);
      costPerCC = value / amount;
    }

    const txId = r['Tx ID'];
    const date = r['Date'];
    const from = r['From'];
    const to = r['To'];
    const chain = r['Chain'];
    const direction = (r['Direction'] || '').toLowerCase();

    if (direction === 'inbound') {
      lots.push({ txId, date, from, to, chain, amount, costPerCC, remaining: amount });
    } else if (direction === 'outbound') {
      let qtyToSell = amount;
      const sellingPricePerCC = costPerCC; // outbound's own "Cost per cc" = proceeds price

      for (const lot of lots) {
        if (qtyToSell <= 1e-12) break;
        if (lot.remaining <= 1e-12) continue;

        const consumed = Math.min(lot.remaining, qtyToSell);
        lot.remaining -= consumed;
        qtyToSell -= consumed;

        realizedEntries.push({
          txId, date, from, to, direction: 'outbound', chain,
          amount: consumed,
          costPerCC: lot.costPerCC,
          sellingPricePerCC,
          gainLoss: (sellingPricePerCC - lot.costPerCC) * consumed,
        });
      }
      // Note: if qtyToSell > 0 here, the outbound amount exceeds available
      // lot balance (oversold) — left as-is; caller may want to flag this.
    }
  }

  const dataRows = realizedEntries.map(e => [
    e.date, e.from, e.to, e.direction, e.chain,
    fmtNum(e.amount), fmtNum(e.costPerCC), fmtNum(e.sellingPricePerCC), fmtNum(e.gainLoss),
  ]);

  const totalRealized = realizedEntries.reduce((sum, e) => sum + e.gainLoss, 0);

  const lines = [];
  lines.push(['Date', 'From', 'To', 'Direction', 'Chain', 'Amount', 'Cost', 'Selling Price', 'Realized Gain/Loss'].join(','));
  for (const row of dataRows) {
    lines.push(row.map(csvEscape).join(','));
  }
  lines.push(['', '', '', '', '', '', '', '', fmtNum(totalRealized)].join(','));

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
