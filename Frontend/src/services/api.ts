const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8080";

export type Conversation = {
  thread_id: string;
  title: string;
  updated_at?: string;
};

export type HistoryMessage = {
  role: string;
  content: string;
};

export type StreamData = {
  token?: string;
  error?: string;
  done?: boolean;
};

export async function fetchConversations(): Promise<Conversation[]> {
  const response = await fetch(`${API_URL}/conversations`, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load conversations.");
  const data = await response.json();
  return data.conversations ?? [];
}

export async function fetchHistory(threadId: string): Promise<HistoryMessage[]> {
  const response = await fetch(`${API_URL}/history/${encodeURIComponent(threadId)}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not load chat history.");
  const data = await response.json();
  return data.messages ?? [];
}

export async function uploadDocument(
  file: File,
  threadId: string,
): Promise<{ success: boolean; message: string }> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("thread_id", threadId);

  const response = await fetch(`${API_URL}/upload`, { method: "POST", body: formData });
  return response.json();
}

function parseSSEPart(part: string): StreamData | null {
  const lines = part.split(/\r?\n/).filter((line) => line.startsWith("data:"));
  if (lines.length === 0) return null;

  const jsonText = lines
    .map((line) => line.replace(/^data:\s*/, ""))
    .join("\n")
    .trim();

  if (!jsonText || jsonText === "[DONE]") return null;

  try {
    return JSON.parse(jsonText);
  } catch (error) {
    console.error("Invalid stream JSON:", jsonText, error);
    return null;
  }
}

/** POSTs a chat message and calls onData for every server-sent event. */
export async function streamChat(
  body: { message: string; thread_id: string; model: string },
  onData: (data: StreamData) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_URL}/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(
      errorData?.error || errorData?.detail || errorData?.message || "Request failed.",
    );
  }

  if (!response.body) throw new Error("Streaming is not supported by this browser.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const emit = (part: string) => {
    const data = parseSSEPart(part);
    if (data) onData(data);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? "";
    parts.forEach(emit);
  }

  // The last event may not end with a blank line.
  buffer += decoder.decode();
  if (buffer.trim()) emit(buffer);
}
