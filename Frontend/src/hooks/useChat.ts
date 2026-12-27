"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Conversation,
  Document,
  Source,
  StreamData,
  Tool,
  deleteConversation,
  fetchConversations,
  fetchDocuments,
  fetchHistory,
  imageUrl,
  removeDocument,
  streamChat,
  updateConversation,
  uploadDocument,
} from "@/services/api";

export type Message = {
  id: string;
  kind: "message";
  role: "user" | "assistant";
  content: string;
  serverId?: number;
  image?: string;
  tools?: Tool[];
  sources?: Source[];
};

export type ChatItem = Message | { id: string; kind: "upload"; done: boolean };

const newId = () => crypto.randomUUID();

const message = (
  role: "user" | "assistant",
  content: string,
  extra: Partial<Message> = {},
): Message => ({ ...extra, id: newId(), kind: "message", role, content });

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function useChat() {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [activeThreadId, setActiveThreadId] = useState("");
  const [status, setStatus] = useState("Ready");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);

  const abortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<ChatItem[]>([]);
  const threadRef = useRef("");
  const streamingRef = useRef<string | null>(null);
  // Bumped whenever the visible chat is replaced, so late responses can tell.
  const viewRef = useRef(0);
  const loadingRef = useRef(false);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const patch = useCallback((id: string, change: (m: Message) => Partial<Message>) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id && item.kind === "message" ? { ...item, ...change(item) } : item,
      ),
    );
  }, []);

  const selectThread = useCallback((threadId: string) => {
    threadRef.current = threadId;
    localStorage.setItem("thread_id", threadId);
    setActiveThreadId(threadId);
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      setConversations(await fetchConversations());
    } catch (error) {
      console.warn("Failed to load conversations:", error);
      setStatus("Cannot reach the backend");
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    const view = viewRef.current;
    try {
      const found = await fetchDocuments(threadRef.current);
      if (view === viewRef.current) setDocuments(found);
    } catch (error) {
      console.warn("Failed to load documents:", error);
    }
  }, []);

  const loadConversation = useCallback(
    async (threadId: string) => {
      selectThread(threadId);
      const view = ++viewRef.current;
      loadingRef.current = true;
      setLoading(true);
      setItems([]);
      setDocuments([]);
      loadDocuments();

      try {
        const history = await fetchHistory(threadId);
        if (view !== viewRef.current) return;
        setItems(
          history.map((m) =>
            message(m.role === "user" ? "user" : "assistant", m.content, {
              serverId: m.id,
              image: m.image ? imageUrl(m.image) : undefined,
              tools: m.tools,
              sources: m.sources,
            }),
          ),
        );
      } catch (error) {
        console.warn("Failed to load conversation:", error);
      } finally {
        if (view === viewRef.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }

      await loadConversations();
    },
    [selectThread, loadConversations, loadDocuments],
  );

  const newChat = useCallback(async () => {
    selectThread(newId());
    viewRef.current++;
    loadingRef.current = false;
    setLoading(false);
    setItems([]);
    setDocuments([]);
    await loadConversations();
  }, [selectThread, loadConversations]);

  useEffect(() => {
    loadConversation(localStorage.getItem("thread_id") || newId());
  }, [loadConversation]);

  const canSend = useCallback(() => streamingRef.current === null && !loadingRef.current, []);

  /**
   * `replace` is the id of a user message being edited or regenerated: it and
   * everything after it are dropped, here and on the server.
   */
  const sendMessage = useCallback(
    async (text: string, model: string, options: { image?: string; replace?: string } = {}) => {
      if (!canSend()) return;

      const replaced = itemsRef.current.find(
        (item): item is Message => item.id === options.replace && item.kind === "message",
      );
      if (options.replace && replaced?.serverId === undefined) return;

      const threadId = threadRef.current;
      const view = viewRef.current;
      streamingRef.current = threadId;
      setSending(true);

      const question = message("user", text, { image: options.image ?? replaced?.image });
      const reply = message("assistant", "");

      setItems((prev) => {
        const cut = prev.findIndex((item) => item.id === options.replace);
        return [...(cut >= 0 ? prev.slice(0, cut) : prev), question, reply];
      });
      setStatus(`Thinking with ${model}...`);

      const append = (chunk: string) => patch(reply.id, (m) => ({ content: m.content + chunk }));
      let firstToken = false;
      let failed = false;
      const abort = new AbortController();
      abortRef.current = abort;

      const handleData = (data: StreamData) => {
        if (data.user_message_id !== undefined) {
          patch(question.id, () => ({ serverId: data.user_message_id }));
        }
        if (data.tool) {
          const tool = data.tool;
          patch(reply.id, (m) => {
            const others = m.tools ?? [];
            return {
              tools: others.some((t) => t.id === tool.id)
                ? others.map((t) => (t.id === tool.id ? tool : t))
                : [...others, tool],
            };
          });
          if (!tool.done) setStatus("Using a tool...");
        }
        if (data.sources) patch(reply.id, () => ({ sources: data.sources }));
        if (data.token) {
          if (!firstToken) setStatus(`Generating with ${model}...`);
          firstToken = true;
          append(data.token);
        }
        if (data.error) {
          failed = true;
          append((firstToken ? "\n\n" : "") + "Error: " + data.error);
        }
      };

      try {
        await streamChat(
          {
            message: text,
            thread_id: threadId,
            model,
            image: options.image,
            replace_message_id: replaced?.serverId,
          },
          handleData,
          abort.signal,
        );
        if (!firstToken && !failed) append("No response was generated.");
      } catch (error) {
        const gap = firstToken ? "\n\n" : "";
        if (abort.signal.aborted) {
          append(gap + "*Stopped.*");
        } else {
          console.warn("Streaming error:", error);
          append(gap + "Something went wrong: " + reasonOf(error));
        }
      } finally {
        abortRef.current = null;
        patch(reply.id, (m) => ({ tools: m.tools?.map((t) => ({ ...t, done: true })) }));
        streamingRef.current = null;
        setSending(false);
        setStatus("Ready");

        // The user left this chat and came back mid-reply: reload to show the answer.
        if (view !== viewRef.current && threadRef.current === threadId) {
          await loadConversation(threadId);
        } else {
          await loadConversations();
        }
      }
    },
    [canSend, patch, loadConversation, loadConversations],
  );

  const stopReply = useCallback(() => abortRef.current?.abort(), []);

  const uploadFile = useCallback(
    async (file: File) => {
      const threadId = threadRef.current;
      const view = viewRef.current;
      const progress: ChatItem = { id: newId(), kind: "upload", done: false };

      setItems((prev) => [...prev, message("user", `📎 Uploaded document: ${file.name}`), progress]);
      setStatus("Reading document...");

      let reply: string;
      try {
        const data = await uploadDocument(file, threadId);
        reply = data.success
          ? `**${file.name}** is ready. You can now ask questions about it.`
          : `Upload failed: ${data.message}`;
      } catch (error) {
        reply = "Upload failed: " + reasonOf(error);
      }

      if (view === viewRef.current) {
        setItems((prev) => [
          ...prev.map((item) => (item.id === progress.id ? { ...progress, done: true } : item)),
          message("assistant", reply),
        ]);
        await loadDocuments();
      }
      setStatus("Ready");
      await loadConversations();
    },
    [loadConversations, loadDocuments],
  );

  const deleteDocument = useCallback(
    async (id: string) => {
      try {
        await removeDocument(threadRef.current, id);
      } catch (error) {
        setStatus(reasonOf(error));
      }
      await loadDocuments();
    },
    [loadDocuments],
  );

  const renameChat = useCallback(
    async (threadId: string, change: { title?: string; pinned?: boolean }) => {
      try {
        await updateConversation(threadId, change);
      } catch (error) {
        setStatus(reasonOf(error));
      }
      await loadConversations();
    },
    [loadConversations],
  );

  const deleteChat = useCallback(
    async (threadId: string) => {
      if (streamingRef.current === threadId) {
        setStatus("Stop the reply before deleting this chat");
        return;
      }
      try {
        await deleteConversation(threadId);
      } catch (error) {
        setStatus(reasonOf(error));
        return;
      }
      if (threadRef.current === threadId) await newChat();
      else await loadConversations();
    },
    [newChat, loadConversations],
  );

  return {
    items,
    conversations,
    documents,
    activeThreadId,
    status,
    setStatus,
    sending,
    loading,
    canSend,
    sendMessage,
    stopReply,
    uploadFile,
    deleteDocument,
    loadConversation,
    newChat,
    updateChat: renameChat,
    deleteChat,
  };
}
