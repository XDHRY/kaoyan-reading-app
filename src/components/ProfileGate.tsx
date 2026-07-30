import { useState } from "react";
import { useUser } from "@/hooks/useUser";
import { Seal } from "@/components/ink/Seal";

/** 首次进入：昵称注册闸门（30 秒上手，无登录） */
export function ProfileGate() {
  const { user, users, ready, select, createAndSelect } = useUser();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  if (!ready || user) return null;

  const submit = async () => {
    const n = name.trim();
    if (!n) {
      setErr("先写个名字吧，一个字也行");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      await createAndSelect(n);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "创建失败，再试一次");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tour-mask">
      <div className="tour-card text-center">
        <div className="flex justify-center mb-4">
          <Seal size={72} seed="gate" text="考研传统阅读" center="名" />
        </div>
        <h1 className="text-[24px] font-bold mb-2">写下你的名字，开卷</h1>
        <p className="text-[14px] text-[var(--ink-3)] mb-6 leading-relaxed">
          无需注册登录。名字用来归档你的练习记录、错题本和生词本，随时可以切换。
        </p>
        <input
          className="ink-input text-center text-[18px] mb-3"
          placeholder="你的昵称"
          value={name}
          maxLength={16}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          autoFocus
        />
        {err && <div className="text-[13px] text-[var(--vermilion)] mb-2">{err}</div>}
        <button
          onClick={submit}
          disabled={busy}
          className="w-full py-3 bg-[var(--ink)] text-[var(--paper)] rounded-[2px] print-shadow text-[16px] disabled:opacity-50"
        >
          {busy ? "落笔中…" : "开始研习"}
        </button>
        {users.length > 0 && (
          <div className="mt-5 border-t border-[var(--line)] pt-4">
            <div className="meta-label mb-2">或沿用旧名</div>
            <div className="flex flex-wrap justify-center gap-2">
              {users.map((u) => (
                <button
                  key={u.id}
                  onClick={() => select(u)}
                  className="px-3 py-1.5 border border-[var(--line)] rounded-[2px] text-[14px] hover:border-[var(--vermilion)] hover:text-[var(--vermilion)]"
                >
                  {u.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
