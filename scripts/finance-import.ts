// Bank-CSV aus stdin importieren (z. B. beim Erstimport per ssh):
// ssh life-dashboard 'cd /opt/life-dashboard && docker compose exec -T app node scripts/finance-import.mjs' < export.csv
import { importTransactions, parseBankCsv } from "../src/lib/finance";

async function main() {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  const rows = parseBankCsv(Buffer.concat(chunks).toString("utf8"));
  console.log(JSON.stringify(await importTransactions("system", rows, "csv")));
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
