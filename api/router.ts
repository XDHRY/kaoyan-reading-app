import { createRouter, publicQuery } from "./middleware";
import { channelRouter } from "./channelRouter";
import { knowledgeRouter, passageRouter, promptRouter } from "./contentRouter";
import { agentRouter } from "./agentRouter";
import { userRouter, vocabRouter, wrongRouter } from "./learnRouter";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  channel: channelRouter,
  knowledge: knowledgeRouter,
  passage: passageRouter,
  prompt: promptRouter,
  agent: agentRouter,
  user: userRouter,
  vocab: vocabRouter,
  wrong: wrongRouter,
});

export type AppRouter = typeof appRouter;
