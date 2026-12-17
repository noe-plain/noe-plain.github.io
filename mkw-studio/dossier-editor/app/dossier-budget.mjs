// Amounts are integer Rappen; no locale-dependent conversion to floating point.
export const budgetLimit = 500;
export const budgetHeaderLimit = 80;
const defaultHeaders = Object.freeze(["Position", "Betrag CHF"]);
export function budgetHeaders(finance) {
  if (finance?.headers === undefined) return [...defaultHeaders];
  if (!Array.isArray(finance.headers) || finance.headers.length !== 2)
    throw new TypeError("Ein Budget benötigt zwei Spaltentitel.");
  return finance.headers.map((value, i) => {
    if (typeof value !== "string" || value.length > budgetHeaderLimit || /\t/.test(value))
      throw new TypeError("Ungültiger Budget-Spaltentitel.");
    return value.replace(/\r\n?/g, "\n").trim() || defaultHeaders[i];
  });
}
const maxAmount = 99999999999;
const amountError = () =>
  new TypeError("Gib einen positiven CHF-Betrag an, z. B. 1’250.50.");

export function parseCHF(source) {
  const value = source.trim();
  if (!value) return null;
  const bare = value.replace(/^CHF\s+/i, "").replace(/\s+CHF$/i, "");
  const match =
    /^(?:(\d{1,9})|(\d{1,3}(?:[ '’\u00a0\u202f]\d{3}){1,2}))(?:[.,](\d{1,2}|[-–]))?$/.exec(
      bare,
    );
  if (!match) throw amountError();
  const whole = Number(
    (match[1] ?? match[2]).replace(/[ '’\u00a0\u202f]/g, ""),
  );
  const fraction =
    !match[3] || /[-–]/.test(match[3]) ? 0 : Number(match[3].padEnd(2, "0"));
  return whole * 100 + fraction;
}
export function formatCHF(cents, prefix = true) {
  if (cents === null) return "";
  const whole = Math.trunc(cents / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "’");
  return (
    (prefix ? "CHF " : "") + whole + "." + String(cents % 100).padStart(2, "0")
  );
}
export const emptyFinance = () => ({
  income: [],
  expenses: [],
  requested: null,
});
const amount = (v) => {
  if (v === null) return null;
  if (!Number.isSafeInteger(v) || v < 0 || v > maxAmount) throw amountError();
  return v;
};
function validRows(rows) {
  if (!Array.isArray(rows) || rows.length > budgetLimit)
    throw new TypeError(
      "Pro Bereich sind höchstens 500 Budgetpositionen möglich.",
    );
  return rows.map((row) => {
    if (typeof row?.label !== "string" || row.label.length > 250)
      throw new TypeError("Ungültige Budgetposition.");
    return { label: row.label, cents: amount(row.cents) };
  });
}
export function readFinance(value) {
  if (!value || typeof value !== "object")
    throw new TypeError("Ungültiges Budget.");
  const headers = budgetHeaders(value);
  return {
    ...(headers.some((header, i) => header !== defaultHeaders[i]) ? { headers } : {}),
    income: validRows(value.income),
    expenses: validRows(value.expenses),
    requested: amount(value.requested),
  };
}
export function budgetSummary(value) {
  const finance = readFinance(value);
  const isEntered = (row) => Boolean(row.label.trim()) || row.cents !== null;
  const rows = (key) => finance[key].filter(isEntered);
  const complete = (row) => Boolean(row.label.trim()) && row.cents !== null;
  const income = rows("income")
    .filter(complete)
    .reduce((sum, row) => sum + row.cents, 0);
  const expenses = rows("expenses")
    .filter(complete)
    .reduce((sum, row) => sum + row.cents, 0);
  return {
    income,
    expenses,
    needed: Math.max(0, expenses - income),
    requested: finance.requested,
    incomplete: [...rows("income"), ...rows("expenses")].some(
      (row) => !complete(row),
    ),
  };
}

export function parseBudgetPaste(input, headers = defaultHeaders) {
  if (input.length > 150000)
    throw new TypeError("Die eingefügte Tabelle ist zu gross.");
  const lines = input
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r\n|\r|\n/);
  const result = [];
  for (const [index, raw] of lines.entries()) {
    const line = index + 1;
    if (!raw.trim()) continue;
    const cells = raw.split("\t").map((cell) => cell.trim());
    if (cells.length !== 2)
      throw new TypeError(
        "Zeile " + line + ": Kopiere zwei Spalten, Position und Betrag.",
      );
    const [label, value] = cells;
    if (
      index === 0 &&
      ((/^position$/i.test(label) && /^(betrag(?:\s+chf)?|chf)$/i.test(value)) ||
        (!/^[\d.,’' ]+$/.test(value) && cells.every((cell, col) =>
          cell.toLocaleLowerCase("de-CH") === headers[col].toLocaleLowerCase("de-CH"))))
    )
      continue;
    try {
      const cents = parseCHF(value);
      if (!label || cents === null || label.length > 250) throw amountError();
      result.push({ label, cents });
    } catch {
      throw new TypeError(
        "Zeile " + line + ": Position oder CHF-Betrag fehlt oder ist ungültig.",
      );
    }
  }
  if (!result.length)
    throw new TypeError(
      "Kopiere zuerst die Positionen und Beträge aus deiner Tabelle.",
    );
  return validRows(result);
}

export function printableBudget(finance) {
  const summary = budgetSummary(finance);
  if (summary.incomplete)
    throw new Error(
      "Ergänze im Budget die fehlenden Positionen oder Beträge, bevor du das PDF erstellst.",
    );
  const entries = (rows) =>
    rows
      .filter(({ cents }) => cents !== null)
      .map(({ label, cents }) => [label.trim(), formatCHF(cents, false)]);
  const income = entries(finance.income),
    expenses = entries(finance.expenses);
  if (!income.length && !expenses.length && summary.requested === null)
    return null;
  return {
    headers: budgetHeaders(finance),
    income,
    expenses,
    incomeTotal: formatCHF(summary.income),
    expenseTotal: formatCHF(summary.expenses),
    financialNeed: formatCHF(summary.needed),
    requested: formatCHF(summary.requested),
  };
}
