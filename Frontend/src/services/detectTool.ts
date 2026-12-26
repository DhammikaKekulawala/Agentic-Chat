/** Guesses which backend tool a message will use, for the progress badge only. */
export function detectLikelyTool(message: string): string | null {
  const text = message.toLowerCase();

  if (/remember that|save this|store this|keep in memory|memorize/.test(text)) {
    return "Memory Save";
  }
  if (/what do you remember|recall|my memory|remember about me/.test(text)) {
    return "Memory Recall";
  }
  if (/document|pdf|file|uploaded|summarize|summary|according to|based on/.test(text)) {
    return "Document Search";
  }
  if (
    /latest|current|today|now|recent|news|search web|web search|internet|online|price|version|update|2025|2026|who is|what is happening|trending|release|new model|current ceo|latest version/.test(
      text,
    )
  ) {
    return "Web Search";
  }
  if (/(\d+\s*[+\-*/]\s*\d+)|calculate|calculation|math|solve/.test(text)) {
    return "Calculator";
  }
  return null;
}
