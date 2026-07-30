import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { BrushTitle, InkReveal, PaperCard, StatusDot } from "@/components/ink/decor";
import { BINDING_ROLES } from "@contracts/types";

type ChannelSafe = {
  id: number;
  name: string;
  kind: "chat" | "image";
  protocol: "openai" | "anthropic";
  baseUrl: string;
  apiKey: string;
  models: string[];
  enabled: boolean;
  isDefault: boolean;
};

function ChannelCard({ ch, onEdit }: { ch: ChannelSafe; onEdit: () => void }) {
  const utils = trpc.useUtils();
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const test = trpc.channel.test.useMutation({
    onSuccess: (r) => setTestResult(r),
    onError: (e) => setTestResult({ ok: false, detail: e.message }),
  });
  const fetchModels = trpc.channel.fetchModels.useMutation({
    onSuccess: () => utils.channel.list.invalidate(),
  });
  const remove = trpc.channel.remove.useMutation({
    onSuccess: () => utils.channel.list.invalidate(),
  });

  return (
    <PaperCard className="p-5" frame={ch.isDefault}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-[17px]">{ch.name}</span>
            <span className="meta-label border border-[var(--line)] px-1.5 py-0.5 rounded-[2px]">
              {ch.protocol === "openai" ? "OpenAI" : "Anthropic"}
            </span>
            {ch.isDefault && <span className="text-[12px] text-[var(--vermilion)] font-bold">默认</span>}
            {!ch.enabled && <span className="text-[12px] text-[var(--ink-3)]">已停用</span>}
          </div>
          <div className="text-[13px] text-[var(--ink-3)] mt-1 break-all">{ch.baseUrl}</div>
          <div className="text-[13px] text-[var(--ink-3)] font-mono mt-0.5">{ch.apiKey}</div>
        </div>
        <StatusDot ok={testResult?.ok} warn={testResult ? !testResult.ok : undefined} />
      </div>
      <div className="text-[13px] text-[var(--ink-2)] mt-2">
        {ch.models.length > 0 ? `${ch.models.length} 个模型：${ch.models.slice(0, 4).join("、")}${ch.models.length > 4 ? " …" : ""}` : "尚未拉取模型"}
      </div>
      {testResult && (
        <div className={`text-[13px] mt-2 ${testResult.ok ? "text-[var(--bamboo)]" : "text-[var(--vermilion)]"}`}>
          {testResult.detail}
        </div>
      )}
      <div className="flex flex-wrap gap-2 mt-4">
        <button
          onClick={() => { setTestResult(null); test.mutate({ id: ch.id }); }}
          disabled={test.isPending}
          className="px-3 py-1.5 text-[13px] border border-[var(--ink-2)] rounded-[2px] hover:bg-[var(--paper-deep)] disabled:opacity-50"
        >
          {test.isPending ? "测试中…" : "测试连通"}
        </button>
        <button
          onClick={() => fetchModels.mutate({ id: ch.id })}
          disabled={fetchModels.isPending}
          className="px-3 py-1.5 text-[13px] border border-[var(--ink-2)] rounded-[2px] hover:bg-[var(--paper-deep)] disabled:opacity-50"
        >
          {fetchModels.isPending ? "拉取中…" : "拉取模型"}
        </button>
        <button onClick={onEdit} className="px-3 py-1.5 text-[13px] border border-[var(--ink-2)] rounded-[2px] hover:bg-[var(--paper-deep)]">
          编辑
        </button>
        <button
          onClick={() => { if (confirm(`确定删除渠道「${ch.name}」？`)) remove.mutate({ id: ch.id }); }}
          className="px-3 py-1.5 text-[13px] border border-[var(--vermilion)] text-[var(--vermilion)] rounded-[2px] hover:bg-[var(--vermilion)]/10"
        >
          删除
        </button>
      </div>
    </PaperCard>
  );
}

function ChannelForm({
  kind,
  editing,
  onClose,
}: {
  kind: "chat" | "image";
  editing: ChannelSafe | null;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const [form, setForm] = useState({
    name: editing?.name ?? "",
    protocol: (editing?.protocol ?? "openai") as "openai" | "anthropic",
    baseUrl: editing?.baseUrl ?? "",
    apiKey: editing?.apiKey ?? "",
    isDefault: editing?.isDefault ?? false,
  });
  const create = trpc.channel.create.useMutation({ onSuccess: () => { utils.channel.list.invalidate(); onClose(); } });
  const update = trpc.channel.update.useMutation({ onSuccess: () => { utils.channel.list.invalidate(); onClose(); } });
  const [error, setError] = useState("");

  const submit = () => {
    setError("");
    const payload = { ...form, kind, models: editing?.models ?? [] };
    if (editing) {
      update.mutate({ id: editing.id, ...payload }, { onError: (e) => setError(e.message) });
    } else {
      create.mutate(payload, { onError: (e) => setError(e.message) });
    }
  };

  const inputCls = "w-full bg-transparent border border-[var(--line)] rounded-[2px] px-3 py-2 text-[14px] outline-none focus:border-[var(--ink-2)]";

  return (
    <PaperCard frame className="p-5 mb-4">
      <div className="font-bold text-[16px] mb-4">{editing ? "编辑渠道" : kind === "chat" ? "新增对话渠道" : "新增绘图渠道"}</div>
      <div className="grid md:grid-cols-2 gap-3">
        <input className={inputCls} placeholder="渠道名称，如：MMKG 中转站" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select className={inputCls} value={form.protocol} onChange={(e) => setForm({ ...form, protocol: e.target.value as "openai" | "anthropic" })}>
          <option value="openai">OpenAI 协议（/v1/chat/completions）</option>
          <option value="anthropic">Anthropic 协议（/v1/messages）</option>
        </select>
        <input className={inputCls} placeholder="Base URL，如：https://code.mmkg.cloud" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />
        <input className={inputCls} placeholder="API Key（编辑时留原掩码表示不修改）" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
      </div>
      {kind === "image" && form.protocol === "anthropic" && (
        <p className="text-[13px] text-[#b98a2f] mt-2">△ Anthropic 协议不支持绘图，绘图渠道请选 OpenAI 协议</p>
      )}
      <label className="flex items-center gap-2 mt-3 text-[14px]">
        <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
        设为该类型默认渠道
      </label>
      {error && <p className="text-[13px] text-[var(--vermilion)] mt-2">{error}</p>}
      <div className="flex gap-2 mt-4">
        <button
          onClick={submit}
          disabled={create.isPending || update.isPending || !form.name || !form.baseUrl || !form.apiKey}
          className="px-4 py-2 bg-[var(--ink)] text-[var(--paper)] rounded-[2px] text-[14px] print-shadow disabled:opacity-40"
        >
          保存
        </button>
        <button onClick={onClose} className="px-4 py-2 border border-[var(--line)] rounded-[2px] text-[14px]">取消</button>
      </div>
    </PaperCard>
  );
}

function BindingsPanel() {
  const utils = trpc.useUtils();
  const { data: channels } = trpc.channel.list.useQuery();
  const { data: bindings } = trpc.channel.listBindings.useQuery();
  const setBinding = trpc.channel.setBinding.useMutation({ onSuccess: () => utils.channel.listBindings.invalidate() });

  return (
    <PaperCard className="p-5">
      <div className="font-bold text-[17px] mb-1">Agent 模型绑定</div>
      <p className="text-[13px] text-[var(--ink-3)] mb-4">
        每个 AI 角色可单独绑定不同渠道的不同模型——粗活用低配省钱，校验用顶配拉满。
      </p>
      <div className="space-y-3">
        {BINDING_ROLES.map((r) => {
          const b = bindings?.find((x) => x.role === r.id);
          const chs = (channels ?? []).filter((c) => c.kind === r.kind && c.enabled);
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-3 py-2 border-b border-[var(--line)] last:border-b-0">
              <div className="w-40 shrink-0">
                <div className="font-bold text-[14.5px]">{r.name}</div>
                <div className="meta-label">{r.id}</div>
              </div>
              <select
                className="flex-1 min-w-[260px] bg-transparent border border-[var(--line)] rounded-[2px] px-2 py-1.5 text-[13.5px] outline-none cursor-pointer"
                value={b ? `${b.channelId}::${b.model}` : ""}
                onChange={(e) => {
                  const [cid, model] = e.target.value.split("::");
                  if (cid && model) setBinding.mutate({ role: r.id, channelId: Number(cid), model });
                }}
              >
                <option value="">跟随全局默认</option>
                {chs.map((c) => (
                  <optgroup key={c.id} label={c.name}>
                    {c.models.map((m) => (
                      <option key={`${c.id}::${m}`} value={`${c.id}::${m}`}>
                        {m}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          );
        })}
      </div>
    </PaperCard>
  );
}

export default function SettingsPage() {
  const { data: channels } = trpc.channel.list.useQuery();
  const [adding, setAdding] = useState<"chat" | "image" | null>(null);
  const [editing, setEditing] = useState<ChannelSafe | null>(null);

  const chatChannels = (channels ?? []).filter((c) => c.kind === "chat");
  const imageChannels = (channels ?? []).filter((c) => c.kind === "image");

  return (
    <div className="max-w-[900px] mx-auto">
      <InkReveal className="mb-8">
        <div className="meta-label mb-2">CHANNELS · 聚合站式管理</div>
        <h1 className="text-[34px] font-black">
          <BrushTitle vermilion>设置中心</BrushTitle>
        </h1>
        <p className="text-[var(--ink-2)] mt-2 text-[15px]">
          渠道永久入库保存，OpenAI / Anthropic 双协议；Key 只存服务端，前端仅显示掩码。
        </p>
      </InkReveal>

      {/* 对话渠道 */}
      <InkReveal delay={100}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[20px] font-bold">对话渠道</h2>
          <button
            onClick={() => { setAdding("chat"); setEditing(null); }}
            className="px-3 py-1.5 text-[14px] bg-[var(--ink)] text-[var(--paper)] rounded-[2px] print-shadow"
          >
            + 新增对话渠道
          </button>
        </div>
        {(adding === "chat" || (editing && editing.kind === "chat")) && (
          <ChannelForm kind="chat" editing={editing} onClose={() => { setAdding(null); setEditing(null); }} />
        )}
        <div className="space-y-3 mb-10">
          {chatChannels.map((c) => (
            <ChannelCard key={c.id} ch={c} onEdit={() => { setEditing(c); setAdding(null); }} />
          ))}
          {chatChannels.length === 0 && <p className="text-[var(--ink-3)] text-[14px]">暂无对话渠道</p>}
        </div>
      </InkReveal>

      {/* 绘图渠道 */}
      <InkReveal delay={150}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[20px] font-bold">绘图渠道</h2>
          <button
            onClick={() => { setAdding("image"); setEditing(null); }}
            className="px-3 py-1.5 text-[14px] bg-[var(--ink)] text-[var(--paper)] rounded-[2px] print-shadow"
          >
            + 新增绘图渠道
          </button>
        </div>
        {(adding === "image" || (editing && editing.kind === "image")) && (
          <ChannelForm kind="image" editing={editing} onClose={() => { setAdding(null); setEditing(null); }} />
        )}
        <div className="space-y-3 mb-10">
          {imageChannels.map((c) => (
            <ChannelCard key={c.id} ch={c} onEdit={() => { setEditing(c); setAdding(null); }} />
          ))}
          {imageChannels.length === 0 && <p className="text-[var(--ink-3)] text-[14px]">暂无绘图渠道</p>}
        </div>
      </InkReveal>

      {/* 绑定 */}
      <InkReveal delay={200}>
        <BindingsPanel />
      </InkReveal>
    </div>
  );
}
