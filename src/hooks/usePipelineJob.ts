import { useEffect, useState } from "react";
import { trpc } from "@/providers/trpc";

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
  errorMsg: string;
}

/**
 * 任务式解析流水线：startPipeline 立即返回任务号，后台执行，前端每 2.5s 轮询。
 * 预览环境网关超时不再影响解析；失败可断点重试（已完成的阶段自动跳过）。
 */
export function usePipelineJob(kind: "exam" | "generated", refId: number) {
  const [jobId, setJobId] = useState<number | null>(null);
  const startMut = trpc.agent.startPipeline.useMutation();
  const retryMut = trpc.agent.retryPipeline.useMutation();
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
