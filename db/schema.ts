import {
  mysqlTable,
  mysqlEnum,
  serial,
  varchar,
  text,
  timestamp,
  int,
  bigint,
  boolean,
  json,
} from "drizzle-orm/mysql-core";

/** 真题阅读篇章（2010-2026 英语一 text1-4） */
export const passages = mysqlTable("passages", {
  id: serial("id").primaryKey(),
  year: int("year").notNull(),
  textNo: int("text_no").notNull(),
  /** 按自然段切分的全文 */
  paragraphs: json("paragraphs").$type<string[]>().notNull(),
  /** 语料来源标记 */
  sourceTag: varchar("source_tag", { length: 64 }).notNull().default(""),
  /** 校验状态：双源一致 / 单源 / 存疑 */
  verifyStatus: mysqlEnum("verify_status", ["verified", "single_source", "flagged"])
    .notNull()
    .default("single_source"),
  verifyNote: varchar("verify_note", { length: 512 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
export type Passage = typeof passages.$inferSelect;

/** 题目（每篇 5 题） */
export const questions = mysqlTable("questions", {
  id: serial("id").primaryKey(),
  passageId: bigint("passage_id", { mode: "number", unsigned: true }).notNull(),
  qNo: int("q_no").notNull(),
  stem: text("stem").notNull(),
  /** 题型标签：example/attitude/vocab/cause/viewpoint/detail/infer/main/unknown */
  qType: varchar("q_type", { length: 32 }).notNull().default("unknown"),
  options: json("options").$type<string[]>().notNull(),
  /** 标准答案（A-D），无可靠来源时为空 */
  answer: varchar("answer", { length: 1 }),
  locatorHint: varchar("locator_hint", { length: 255 }),
});
export type Question = typeof questions.$inferSelect;

/** SOP 知识卡（方法论知识库，英汉对照） */
export const knowledgeCards = mysqlTable("knowledge_cards", {
  id: serial("id").primaryKey(),
  /** 节点标识，如 S1 / T-example / L-cause */
  nodeId: varchar("node_id", { length: 32 }).notNull().unique(),
  kind: mysqlEnum("kind", ["main", "sub", "logic", "option"]).notNull(),
  title: varchar("title", { length: 128 }).notNull(),
  titleEn: varchar("title_en", { length: 128 }).notNull().default(""),
  /** 要点 [{zh, en}] */
  points: json("points").$type<{ zh: string; en: string }[]>().notNull(),
  /** 注意事项 [{zh, en}] */
  cautions: json("cautions").$type<{ zh: string; en: string }[]>().notNull(),
  /** 术语表 [{en, zh}] 英语单词必须附汉语翻译 */
  vocab: json("vocab").$type<{ en: string; zh: string }[]>().notNull(),
  sortOrder: int("sort_order").notNull().default(0),
});
export type KnowledgeCard = typeof knowledgeCards.$inferSelect;

/** 渠道（聚合站式 API 渠道，OpenAI/Anthropic 双协议） */
export const channels = mysqlTable("channels", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 64 }).notNull(),
  kind: mysqlEnum("kind", ["chat", "image"]).notNull(),
  protocol: mysqlEnum("protocol", ["openai", "anthropic"]).notNull(),
  baseUrl: varchar("base_url", { length: 255 }).notNull(),
  apiKey: text("api_key").notNull(),
  models: json("models").$type<string[]>().notNull(),
  enabled: boolean("enabled").notNull().default(true),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
export type Channel = typeof channels.$inferSelect;

/** Agent/全局 → 渠道+模型 绑定 */
export const bindings = mysqlTable("bindings", {
  id: serial("id").primaryKey(),
  /** default_chat / default_image / agent_structure / agent_question /
   *  agent_locator / agent_solver / agent_reviewer / agent_generator */
  role: varchar("role", { length: 40 }).notNull().unique(),
  channelId: bigint("channel_id", { mode: "number", unsigned: true }).notNull(),
  model: varchar("model", { length: 64 }).notNull(),
});
export type Binding = typeof bindings.$inferSelect;

/** 提示词资产 */
export const prompts = mysqlTable("prompts", {
  id: serial("id").primaryKey(),
  agentRole: varchar("agent_role", { length: 40 }).notNull(),
  name: varchar("name", { length: 64 }).notNull(),
  content: text("content").notNull(),
  version: int("version").notNull().default(1),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});
export type Prompt = typeof prompts.$inferSelect;

/** 做题记录 */
export const practiceRecords = mysqlTable("practice_records", {
  id: serial("id").primaryKey(),
  passageId: bigint("passage_id", { mode: "number", unsigned: true }).notNull(),
  /** {questionId: "A"|"B"|"C"|"D"} */
  answers: json("answers").$type<Record<string, string>>().notNull(),
  /** AI 判定后的各题对错 {questionId: true/false}，未解析时为空 */
  verdicts: json("verdicts").$type<Record<string, boolean>>(),
  durationSec: int("duration_sec"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
export type PracticeRecord = typeof practiceRecords.$inferSelect;

/** AI 解析产物（实时生成后入库，可复看） */
export const analyses = mysqlTable("analyses", {
  id: serial("id").primaryKey(),
  passageId: bigint("passage_id", { mode: "number", unsigned: true }).notNull(),
  /** A1 结构分析 → A5 校验后的完整产物 */
  payload: json("payload").$type<Record<string, unknown>>().notNull(),
  modelUsed: varchar("model_used", { length: 128 }).notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
export type Analysis = typeof analyses.$inferSelect;

/** AI 生成的新题 */
export const generatedSets = mysqlTable("generated_sets", {
  id: serial("id").primaryKey(),
  topic: varchar("topic", { length: 128 }).notNull(),
  difficulty: varchar("difficulty", { length: 16 }).notNull().default("medium"),
  payload: json("payload").$type<Record<string, unknown>>().notNull(),
  modelUsed: varchar("model_used", { length: 128 }).notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
export type GeneratedSet = typeof generatedSets.$inferSelect;
