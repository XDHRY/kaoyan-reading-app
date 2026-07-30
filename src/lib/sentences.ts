/** 确定性句子切分：前端点击与后端缓存键必须一致 */
export function splitSentences(paragraph: string): string[] {
  const parts = paragraph.match(/[^.!?]+[.!?]+["'”’)\]]*\s*|[^.!?]+$/g);
  return (parts ?? [paragraph])
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
}
