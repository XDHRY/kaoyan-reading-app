/**
 * 真题语料入库：db/final_corpus.json → passages + questions
 * 幂等：按 year+textNo 判断，存在则跳过
 * 运行：npx tsx db/seedCorpus.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { getDb } from "../api/queries/connection";
import { passages, questions } from "./schema";
import { and, eq } from "drizzle-orm";

type CorpusItem = {
  year: number;
  textNo: number;
  paragraphs: string[];
  sourceTag: string;
  verifyStatus: "verified" | "single_source" | "flagged";
  verifyNote: string;
  questions: {
    qNo: number;
    stem: string;
    options: string[];
    answer: string | null;
    qType: string;
  }[];
};

async function main() {
  const db = getDb();
  const file = path.join(__dirname, "final_corpus.json");
  const corpus = JSON.parse(fs.readFileSync(file, "utf-8")) as CorpusItem[];
  let inserted = 0;
  let skipped = 0;
  for (const item of corpus) {
    const existing = await db.query.passages.findFirst({
      where: and(eq(passages.year, item.year), eq(passages.textNo, item.textNo)),
    });
    if (existing) {
      skipped++;
      continue;
    }
    const [{ id }] = await db
      .insert(passages)
      .values({
        year: item.year,
        textNo: item.textNo,
        paragraphs: item.paragraphs,
        sourceTag: item.sourceTag,
        verifyStatus: item.verifyStatus,
        verifyNote: item.verifyNote || null,
      })
      .$returningId();
    for (const q of item.questions) {
      await db.insert(questions).values({
        passageId: id,
        qNo: q.qNo,
        stem: q.stem,
        qType: q.qType,
        options: q.options,
        answer: q.answer,
      });
    }
    inserted++;
  }
  console.log(`真题入库完成：新增 ${inserted} 篇，跳过已存在 ${skipped} 篇`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
