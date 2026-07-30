import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { BrushTitle, InkReveal, PaperCard, StatusDot } from "@/components/ink/decor";
import { ModelManager } from "@/components/ModelManager";
import { BINDING_ROLES } from "@contracts/types";
import { useUser } from "@/hooks/useUser";

const EFFORTS = ["none", "low", "medium", "high", "xhigh", "max"] as const;

function BindingsPanel() {
  const utils = trpc.useUtils();
  const { user } = useUser();
  const [personal, setPersonal] = useState(false);
  const { data: channels } = trpc.channel.list.useQuery();
  const { data: bindings } = trpc.channel.listBindings.useQuery();
  const setBinding = trpc.channel.setBinding.useMutation({
    onSuccess: () => utils.channel.listBindings.invalidate(),
  });
  const removeBinding = trpc.channel.removeBinding.useMutation({
    onSuccess: () => utils.channel.listBindings.invalidate(),
  });

  return (
    <PaperCard className="p-5">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
        <div className="font-bold text-[17px]">智能体模型绑定</div>
        {user && (
          <label className="flex items-center gap-1.5 text-[13px] text-[var(--ink-2)] cursor-pointer">
            <input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.target.checked)} />
            配置我的个人覆盖（仅对我生效）
          </label>
        )}
      </div>
      <p className="text-[13px] text-[var(--ink-3)] mb-4">
        每个 AI 角色可单独绑定不同渠道的不同模型，并可覆盖思考强度——粗活用低配省钱，校验用顶配拉满。
        {personal && <span className="text-[var(--vermilion)]"> 当前正在编辑你的个人覆盖。</span>}
      </p>
      <div className="space-y-3">
        {BINDING_ROLES.map((r) => {
          const b = personal
            ? bindings?.find((x) => x.role === r.id && x.userId === user?.id)
            : bindings?.find((x) => x.role === r.id && x.userId === null);
          const chs = (channels ?? []).filter((c) => c.kind === r.kind && c.enabled);
          const isChat = r.kind === "chat";
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-3 py-2 border-b border-[var(--line)] last:border-b-0">
              <div className="w-40 shrink-0">
                <div className="font-bold text-[14.5px]">{r.name}</div>
                <div className="meta-label">{r.id}</div>
              </div>
              <select
                className="flex-1 min-w-[240px] bg-transparent border border-[var(--line)] rounded-[2px] px-2 py-1.5 text-[13.5px] outline-none cursor-pointer"
                value={b ? `${b.channelId}::${b.model}` : ""}
                onChange={(e) => {
                  if (!e.target.value) {
                    if (b) removeBinding.mutate({ role: r.id, personal });
                    return;
                  }
                  const [cid, model] = e.target.value.split("::");
                  if (cid && model) {
                    setBinding.mutate({ role: r.id, channelId: Number(cid), model, reasoningEffort: (b?.reasoningEffort ?? null) as (typeof EFFORTS)[number] | null, personal });
                  }
                }}
              >
                <option value="">跟随全局默认</option>
                {chs.map((c) => (
                  <optgroup key={c.id} label={`${c.name}${c.userId ? "（我的个人节点）" : "（全站）"}`}>
                    {c.models.map((m) => (
                      <option key={`${c.id}::${m}`} value={`${c.id}::${m}`}>
                        {m}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {isChat && (
                <select
                  title="思考强度覆盖：跟随渠道默认或指定档位"
                  className="w-[150px] bg-transparent border border-[var(--line)] rounded-[2px] px-2 py-1.5 text-[13px] outline-none cursor-pointer"
                  value={b?.reasoningEffort ?? ""}
                  disabled={!b}
                  onChange={(e) => {
                    if (!b) return;
                    setBinding.mutate({
                      role: r.id,
                      channelId: b.channelId,
                      model: b.model,
                      reasoningEffort: (e.target.value || null) as (typeof EFFORTS)[number] | null,
                      personal,
                    });
                  }}
                >
                  <option value="">思考·跟随渠道</option>
                  {EFFORTS.map((x) => (
                    <option key={x} value={x}>思考·{x}</option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>
    </PaperCard>
  );
}

interface CheckReport {
  channels: { id: number; name: string; kind: string; scope: string; ok: boolean; detail: string }[];
  roles: { role: string; ok: boolean; source: string; detail: string }[];
}

const ROLE_ZH: Record<string, string> = {
  default_chat: "默认对话", default_image: "默认绘图",
  agent_structure: "结构分析师", agent_question: "审题官", agent_locator: "定位官",
  agent_solver: "解题官", agent_reviewer: "校验官", agent_crosscheck: "交叉验证官",
  agent_generator: "命题官", sentence_parser: "拆句教练", vocab_lookup: "查词词典",
};

function SelfCheckPanel() {
  const [report, setReport] = useState<CheckReport | null>(null);
  const selfCheck = trpc.channel.selfCheck.useMutation({ onSuccess: (r) => setReport(r as CheckReport) });

  return (
    <PaperCard className="p-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="font-bold text-[17px]">一键自检</div>
          <p className="text-[13px] text-[var(--ink-3)] mt-1">
            测试全部可见渠道连通性，并按「你的个人绑定」解析每个角色试跑——你在上面改了什么，这里就自检什么。
          </p>
        </div>
        <button
          onClick={() => { setReport(null); selfCheck.mutate(); }}
          disabled={selfCheck.isPending}
          className="px-5 py-2.5 bg-[var(--ink)] text-[var(--paper)] rounded-[2px] print-shadow text-[15px] disabled:opacity-50"
        >
          {selfCheck.isPending ? "体检中（约 1 分钟）…" : "开始自检"}
        </button>
      </div>
      {report && (
        <div className="mt-5 grid md:grid-cols-2 gap-5">
          <div>
            <div className="meta-label mb-2">渠道连通性</div>
            <div className="space-y-1.5">
              {report.channels.map((c) => (
                <div key={c.id} className="flex items-center gap-2 text-[13.5px]">
                  <StatusDot ok={c.ok} warn={!c.ok} />
                  <span className="font-bold shrink-0">{c.name}</span>
                  <span className={`meta-label shrink-0 border px-1 py-0.5 ${c.scope === "个人" ? "border-[var(--bamboo)] text-[var(--bamboo)]" : "border-[var(--line)] text-[var(--ink-3)]"}`}>{c.scope}</span>
                  <span className={`truncate ${c.ok ? "text-[var(--ink-3)]" : "text-[var(--vermilion)]"}`}>{c.detail}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="meta-label mb-2">角色绑定试跑（按你的个人绑定解析）</div>
            <div className="space-y-1.5">
              {report.roles.map((r) => (
                <div key={r.role} className="flex items-center gap-2 text-[13.5px]">
                  <StatusDot ok={r.ok} warn={!r.ok} />
                  <span className="font-bold shrink-0">{ROLE_ZH[r.role] ?? r.role}</span>
                  {r.source && (
                    <span className={`meta-label shrink-0 border px-1 py-0.5 ${r.source === "个人绑定" ? "border-[var(--bamboo)] text-[var(--bamboo)]" : "border-[var(--line)] text-[var(--ink-3)]"}`}>{r.source}</span>
                  )}
                  <span className={`truncate ${r.ok ? "text-[var(--ink-3)]" : "text-[var(--vermilion)]"}`}>{r.detail}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </PaperCard>
  );
}

export default function SettingsPage() {
  return (
    <div className="max-w-[960px] mx-auto">
      <InkReveal className="mb-8">
        <div className="meta-label mb-2">CHANNELS · BINDINGS · HEALTH</div>
        <h1 className="text-[34px] font-black">
          <BrushTitle vermilion>设置中心</BrushTitle>
        </h1>
        <p className="text-[var(--ink-2)] mt-2 text-[15px]">
          节点永久入库，OpenAI / Anthropic 双协议；Key 只存服务端，前端仅显示掩码。顶栏「模型」按钮可随时快捷管理。
        </p>
      </InkReveal>

      <InkReveal delay={80}>
        <h2 className="text-[20px] font-bold mb-3">API 节点</h2>
        <ModelManager />
      </InkReveal>

      <InkReveal delay={140} className="mt-10">
        <BindingsPanel />
      </InkReveal>

      <InkReveal delay={200} className="mt-6">
        <SelfCheckPanel />
      </InkReveal>
    </div>
  );
}
