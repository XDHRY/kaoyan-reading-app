import { describe, it, expect, vi, beforeEach } from "vitest";

/** 质量门 v6 单元测试：虚构条款 ID 禁止入库、定位契约不误杀合理跨段/全篇引用。 */
const VALID_IDS = ["L-cause", "L-turn", "L-negation", "O-correct", "O-wrong-abs"];

vi.mock("../queries/connection", () => ({
  getDb: () => ({
    select: () => ({
      from: () => Promise.resolve(VALID_IDS.map((id) => ({ id }))),
    }),
  }),
}));

const PARAS = [
  "Climate change is reshaping coastal cities around the world.",
  "Rising seas force residents to abandon homes they have lived in for generations.",
  "Economists warn that the cost of inaction far exceeds the cost of adaptation.",
  "Yet political will remains fragmented, and funding gaps continue to widen.",
];

async function fresh() {
  vi.resetModules();
  return import("./qualityGate");
}

describe("enforceQualityGate", () => {
  beforeEach(() => vi.clearAllMocks());

  it("剔除虚构条款 ID（任务 #2630009 的 T-detail-solve 类幻觉），保留真实 ID", async () => {
    const { enforceQualityGate } = await fresh();
    const items = [
      {
        qNo: 1,
        methodRefs: [
          { clauseId: "L-cause", note: "因果信号" },
          { clauseId: "T-detail-solve", note: "幻觉 ID" },
          { clauseId: "O-correct", note: "正确项特征" },
        ],
      },
    ];
    const gate = await enforceQualityGate({ items, paragraphs: PARAS });
    expect(gate.strippedRefs).toBe(1);
    expect(items[0].methodRefs).toEqual([
      { clauseId: "L-cause", note: "因果信号" },
      { clauseId: "O-correct", note: "正确项特征" },
    ]);
  });

  it("合法跨段定位（matchedTerms 逐字摘录自所引两段）不误杀", async () => {
    const { enforceQualityGate } = await fresh();
    const locate = [
      {
        qNo: 1,
        paraNos: [2, 3],
        matchedTerms: [
          { stem: "居民", text: "Rising seas force residents to abandon homes" },
          { stem: "成本", text: "the cost of inaction far exceeds the cost of adaptation" },
        ],
      },
    ];
    const gate = await enforceQualityGate({ items: [], locate, paragraphs: PARAS });
    expect(gate.locateIssues).toEqual([]);
  });

  it("主旨题 paraNos 覆盖全篇时允许在全文中匹配", async () => {
    const { enforceQualityGate } = await fresh();
    const locate = [
      {
        qNo: 5,
        paraNos: [1, 2, 3, 4],
        matchedTerms: [{ stem: "主旨", text: "political will remains fragmented" }],
      },
    ];
    const gate = await enforceQualityGate({ items: [], locate, paragraphs: PARAS });
    expect(gate.locateIssues).toEqual([]);
  });

  it("matchedTerms 非原文摘录（改写/硬凑）被标记", async () => {
    const { enforceQualityGate } = await fresh();
    const locate = [
      {
        qNo: 2,
        paraNos: [3],
        matchedTerms: [{ stem: "成本", text: "the cost of doing nothing is bigger than adapting" }],
      },
    ];
    const gate = await enforceQualityGate({ items: [], locate, paragraphs: PARAS });
    expect(gate.locateIssues).toHaveLength(1);
    expect(gate.locateIssues[0].qNo).toBe(2);
    expect(gate.locateIssues[0].detail).toContain("非原文摘录");
  });

  it("paraNos 越界被标记", async () => {
    const { enforceQualityGate } = await fresh();
    const locate = [{ qNo: 3, paraNos: [2, 9], matchedTerms: [] }];
    const gate = await enforceQualityGate({ items: [], locate, paragraphs: PARAS });
    expect(gate.locateIssues).toHaveLength(1);
    expect(gate.locateIssues[0].detail).toContain("越界");
  });

  it("paraNos 为空被标记（定位必须给段落）", async () => {
    const { enforceQualityGate } = await fresh();
    const locate = [{ qNo: 4, paraNos: [], matchedTerms: [] }];
    const gate = await enforceQualityGate({ items: [], locate, paragraphs: PARAS });
    expect(gate.locateIssues).toHaveLength(1);
  });
});

describe("checkLocateContract", () => {
  it("合规返回 null", async () => {
    const { checkLocateContract } = await fresh();
    expect(
      checkLocateContract(PARAS, { paraNos: [1], matchedTerms: [{ text: "coastal cities" }] }),
    ).toBeNull();
  });
});
