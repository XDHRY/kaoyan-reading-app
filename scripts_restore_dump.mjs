import mysql from "mysql2/promise";
import fs from "node:fs";
import "dotenv/config";

const dump = JSON.parse(fs.readFileSync("db/full_dump.json", "utf8"));
const c = await mysql.createConnection({ uri: process.env.DATABASE_URL, multipleStatements: false });
await c.query("SET FOREIGN_KEY_CHECKS=0");
let total = 0;
for (const [tb, rows] of Object.entries(dump)) {
  if (!rows.length) { console.log(tb, "0 (skip)"); continue; }
  const cols = Object.keys(rows[0]);
  const colList = cols.map((x) => "`" + x + "`").join(",");
  // 分批插入，每批 200 行
  for (let i = 0; i < rows.length; i += 200) {
    const batch = rows.slice(i, i + 200);
    const placeholders = batch.map(() => "(" + cols.map(() => "?").join(",") + ")").join(",");
    const values = batch.flatMap((r) => cols.map((k) => {
      const v = r[k];
      if (v === null || v === undefined) return null;
      if (v instanceof Date) return v.toISOString().slice(0, 23).replace("T", " ");
      if (typeof v === "object") return JSON.stringify(v);
      return v;
    }));
    await c.query(`INSERT INTO \`${tb}\` (${colList}) VALUES ${placeholders}`, values);
  }
  total += rows.length;
  console.log(tb, rows.length);
}
await c.query("SET FOREIGN_KEY_CHECKS=1");
console.log("restored rows:", total);
await c.end();
process.exit(0);
