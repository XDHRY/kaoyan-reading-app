import { useEffect, useRef, useState } from "react";
import { trpc } from "@/providers/trpc";
import { useUser } from "@/hooks/useUser";

export interface JobStageRec {
  stage: string;
  status: "pending" | "running" | "ok" | "error";
  startedAt?: number;
  elapsedMs?: number;
  error?: string;
}

export interface PipelineJobView {
  id: number;
  userId: number | null;
  kind: "exam" | "generated";
  refId: number;
  status: "running" | "done" | "error";
  stage: string;
  stages: JobStageRec[];
  payload: Record<string, unknown>;
  answers?: Record<string, string> | null;
  errorMsg: string;
}

/**
 * 任务式解析流水线：startPipeline 立即返回任务号，后台执行，前端每 2.5s 轮询。
 * 关键能力：挂载时自动找回本人在该内容上最近一次任务（进行中/已完成/失败皆可），
 * 切页、刷新、换路由都不会再丢失解析进度与结果。
 */
export function usePipelineJob(kind: "exam" | "generated", refId: number) {
  const { user } = useUser();
  const [jobId, setJobId] = useState<number | null>(null);
  const adoptRef = useRef(false);
  const startMut = trpc.agent.startPipeline.useMutation();
  const retryMut = trpc.agent.retryPipeline.useMutation();

  // 挂载/切换内容时：找回该内容最新任务
  const activeQ = trpc.agent.activeJob.useQuery(
    { kind, refId },
    { enabled: !!user, staleTime: 0 },
  );
  useEffect(() => {
    adoptRef.current = false;
    setJobId(null);
  }, [kind, refId]);
  useEffect(() => {
    if (adoptRef.current || !activeQ.data) return;
    adoptRef.current = true;
    setJobId(activeQ.data.id);
  }, [activeQ.data]);

  const statusQ = trpc.agent.pipelineStatus.useQuery(
    { id: jobId ?? 0 },
    {
      enabled: jobId !== null,
      refetchInterval: (q) => (q.state.data?.status === "running" ? 2500 : false),
      refetchIntervalInBackground: true,
    },
  );

  const [now, setNow] = useState(Date.now());
  const running = statusQ.data?.status === "running";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  const start = async (answers?: Record<string, string>) => {
    const r = await startMut.mutateAsync({ kind, refId, answers });
    setJobId(r.jobId);
    setNow(Date.now());
  };

  const retry = async () => {
    if (jobId === null) return;
    await retryMut.mutateAsync({ id: jobId });
    await statusQ.refetch();
  };

  const reset = () => setJobId(null);

  return {
    job: (statusQ.data ?? null) as PipelineJobView | null,
    jobId,
    start,
    retry,
    reset,
    starting: startMut.isPending,
    retrying: retryMut.isPending,
    now,
  };
}
