"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Conversation,
  StreamData,
  fetchConversations,
  fetchHistory,
  streamChat,
  uploadDocument,
} from "@/services/api";
import { detectLikelyTool } from "@/services/detectTool";

export type ChatItem =
  | { id: string; kind: "message"; role: "user" | "assistant"; content: string }
  | { id: string; kind: "tool"; name: string; done: boolean };

const newId = () => crypto.randomUUID();

const message = (role: "user" | "assistant", content: string): ChatItem => ({
  id: newId(),
  kind: "message",
  role,
  content,
});

export function useChat() {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeThreadId, setActiveThreadId] = useState("");
  const [status, setStatus] = useState("Ready");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  const threadRef = useRef("");
  // Bumped whenever the visible chat is replaced, so late responses can tell.
  const viewRef = useRef(0);
  const loadingRef = useRef(false);
  const sendingRef = useRef(false);

  const selectThread = useCallback((threadId: string) => {
    threadRef.current = threadId;
    localStorage.setItem("thread_id", threadId);
    setActiveThreadId(threadId);
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      setConversations(await fetchConversations());
    } catch (error) {
      console.error("Failed to load conversations:", error);
    }
  }, []);

  const loadConversation = useCallback(
    async (threadId: string) => {
      selectThread(threadId);
      const view = ++viewRef.current;
      loadingRef.current = true;
      setLoading(true);
      setItems([]);

      try {
        const history = await fetchHistory(threadId);
        if (view !== viewRef.current) return;
        setItems(
          history.map((m) => message(m.role === "user" ? "user" : "assistant", m.content)),
        );
      } catch (error) {
        console.error("Failed to load conversation:", error);
        if (view === viewRef.current) setItems([]);
      } finally {
        if (view === viewRef.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }

      await loadConversations();
    },
    [selectThread, loadConversations],
  );

  const newChat = useCallback(async () => {
    selectThread(newId());
    viewRef.current++;
    loadingRef.current = false;
    setLoading(false);
    setItems([]);
    await loadConversations();
  }, [selectThread, loadConversations]);

  useEffect(() => {
    let threadId = localStorage.getItem("thread_id");
    if (!threadId) threadId = newId();
    loadConversations();
    loadConversation(threadId);
  }, [loadConversation, loadConversations]);

  /** Returns false if the message was not accepted, so the input can be kept. */
  const canSend = useCallback(() => !sendingRef.current && !loadingRef.current, []);

  const sendMessage = useCallback(
    async (text: string, model: string) => {
      const threadId = threadRef.current;
      const view = viewRef.current;
      sendingRef.current = true;
      setSending(true);

      const likelyTool = detectLikelyTool(text);
      const tool: ChatItem | null = likelyTool
        ? { id: newId(), kind: "tool", name: likelyTool, done: false }
        : null;
      const reply = message("assistant", "");

      setItems((prev) => [...prev, message("user", text), ...(tool ? [tool] : []), reply]);
      setStatus(likelyTool ? `Using ${likelyTool}...` : `Thinking with ${model}...`);

      const appendToReply = (chunk: string) =>
        setItems((prev) =>
          prev.map((item) =>
            item.id === reply.id && item.kind === "message"
              ? { ...item, content: item.content + chunk }
              : item,
          ),
        );

      const completeTool = () =>
        setItems((prev) =>
          prev.map((item) =>
            item.id === tool?.id && item.kind === "tool" ? { ...item, done: true } : item,
          ),
        );

      let firstTokenReceived = false;
      let failed = false;
      const abort = new AbortController();
      abortRef.current = abort;

      const handleData = (data: StreamData) => {
        if (data.token) {
          if (!firstTokenReceived) {
            firstTokenReceived = true;
            completeTool();
            setStatus(`Generating with ${model}...`);
          }
          appendToReply(data.token);
        }
        if (data.error) {
          failed = true;
          appendToReply((firstTokenReceived ? "\n\n" : "") + "Error: " + data.error);
        }
      };

      try {
        await streamChat(
          { message: text, thread_id: threadId, model },
          handleData,
          abort.signal,
        );
        if (!firstTokenReceived && !failed) appendToReply("No response was generated.");
      } catch (error) {
        const gap = firstTokenReceived ? "\n\n" : "";
        if (abort.signal.aborted) {
          appendToReply(gap + "*Stopped.*");
        } else {
          console.error("Streaming error:", error);
          const reason = error instanceof Error ? error.message : String(error);
          appendToReply(gap + "Something went wrong: " + reason);
        }
      } finally {
        abortRef.current = null;
        completeTool();
        sendingRef.current = false;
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
    [loadConversation, loadConversations],
  );

  const stopReply = useCallback(() => abortRef.current?.abort(), []);

  const uploadFile = useCallback(
    async (file: File) => {
      const threadId = threadRef.current;
      const view = viewRef.current;
      const tool: ChatItem = {
        id: newId(),
        kind: "tool",
        name: "Document Ingestion",
        done: false,
      };

      setItems((prev) => [...prev, message("user", `📎 Uploaded document: ${file.name}`), tool]);
      setStatus("Using Document Ingestion...");

      let reply: string;
      try {
        const data = await uploadDocument(file, threadId);
        reply = data.success
          ? `${data.message}\n\nYou can now ask questions about this document.`
          : `Upload failed: ${data.message}`;
      } catch (error) {
        reply = "Upload failed: " + (error instanceof Error ? error.message : String(error));
      }

      if (view === viewRef.current) {
        setItems((prev) => [
          ...prev.map((item) => (item.id === tool.id ? { ...tool, done: true } : item)),
          message("assistant", reply),
        ]);
      }
      setStatus("Ready");
      await loadConversations();
    },
    [loadConversations],
  );

  return {
    items,
    conversations,
    activeThreadId,
    status,
    setStatus,
    sending,
    loading,
    stopReply,
    canSend,
    sendMessage,
    uploadFile,
    loadConversation,
    newChat,
  };
}
