"use client";

import { DragEvent, useEffect, useRef, useState } from "react";
import { useChat } from "@/hooks/useChat";
import { useDictation } from "@/hooks/useDictation";
import ChatInput, { MODELS } from "./ChatInput";
import Icon from "./Icon";
import MessageList from "./MessageList";
import Sidebar from "./Sidebar";
import Welcome from "./Welcome";

const DEFAULT_NOTICE = "Agent Chat can make mistakes. Check important info.";

const isMobile = () => window.matchMedia("(max-width: 768px)").matches;

export default function ChatApp() {
  const chat = useChat();
  const [input, setInput] = useState("");
  const [model, setModel] = useState(MODELS[0]);
  const [notice, setNotice] = useState(DEFAULT_NOTICE);
  // Desktop collapses the sidebar; mobile slides it over the chat.
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const stickRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const focusInput = () => textareaRef.current?.focus();

  const dictation = useDictation({
    onFinal: (text) =>
      setInput((current) => (current.trim() ? `${current.trim()} ${text}` : text)),
    onInterim: (text) => setNotice("Listening: " + text),
    onStart: () => chat.setStatus("Listening..."),
    onStop: () => {
      chat.setStatus("Ready");
      setNotice(DEFAULT_NOTICE);
      focusInput();
    },
  });

  useEffect(() => {
    const savedModel = localStorage.getItem("selected_model");
    if (savedModel && MODELS.includes(savedModel)) setModel(savedModel);
  }, []);

  const scrollToBottom = () => {
    const container = containerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
    stickRef.current = true;
    setAtBottom(true);
  };

  // Follow new text only while the reader is already at the bottom.
  useEffect(() => {
    if (chat.items.length === 0) scrollToBottom();
    else if (stickRef.current) {
      const container = containerRef.current;
      if (container) container.scrollTop = container.scrollHeight;
    }
  }, [chat.items]);

  const handleScroll = () => {
    const container = containerRef.current;
    if (!container) return;
    const near = container.scrollHeight - container.scrollTop - container.clientHeight < 80;
    stickRef.current = near;
    setAtBottom(near);
  };

  const changeModel = (value: string) => {
    setModel(value);
    localStorage.setItem("selected_model", value);
    setNotice(`Selected model: ${value}`);
  };

  const send = () => {
    const text = input.trim();
    if (!text || !chat.canSend()) return;

    dictation.stop(true);
    setInput("");
    scrollToBottom();
    chat.sendMessage(text, model);
    focusInput();
  };

  const upload = (file: File) => {
    scrollToBottom();
    chat.uploadFile(file);
  };

  const fillPrompt = (text: string) => {
    setInput(text);
    focusInput();
  };

  const newChat = () => {
    dictation.stop(true);
    setDrawerOpen(false);
    chat.newChat();
    focusInput();
  };

  const selectChat = (threadId: string) => {
    setDrawerOpen(false);
    scrollToBottom();
    chat.loadConversation(threadId);
  };

  const toggleSidebar = () => {
    if (isMobile()) setDrawerOpen((open) => !open);
    else setCollapsed((value) => !value);
  };

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

  const title = chat.conversations.find((c) => c.thread_id === chat.activeThreadId)?.title;

  return (
    <div className={`app${collapsed ? " collapsed" : ""}${drawerOpen ? " drawer-open" : ""}`}>
      <Sidebar
        conversations={chat.conversations}
        activeThreadId={chat.activeThreadId}
        onNewChat={newChat}
        onSelect={selectChat}
        onClose={toggleSidebar}
      />
      <div className="backdrop" onClick={() => setDrawerOpen(false)} />

      <main
        className="main"
        onDragOver={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files[0];
          if (file) upload(file);
        }}
      >
        <header className="topbar">
          <button
            className="icon-btn sidebar-toggle"
            onClick={toggleSidebar}
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
          >
            <Icon name="panel" />
          </button>
          <div className="chat-title">{title || "New chat"}</div>
          <div className={`status${chat.status === "Ready" ? "" : " busy"}`} role="status">
            <span className="status-dot" />
            {chat.status}
          </div>
        </header>

        <div className="chat-container" ref={containerRef} onScroll={handleScroll}>
          {chat.loading ? (
            <div className="thread" aria-label="Loading chat">
              <div className="skeleton short" />
              <div className="skeleton" />
              <div className="skeleton medium" />
            </div>
          ) : chat.items.length === 0 ? (
            <Welcome onPrompt={fillPrompt} />
          ) : (
            <MessageList items={chat.items} />
          )}
        </div>

        <div className="composer">
          {!atBottom && (
            <button className="jump-btn" onClick={scrollToBottom} title="Jump to latest" aria-label="Jump to latest">
              <Icon name="down" />
            </button>
          )}
          <ChatInput
            textareaRef={textareaRef}
            value={input}
            onChange={setInput}
            model={model}
            onModelChange={changeModel}
            notice={notice}
            sending={chat.sending}
            isDictating={dictation.isDictating}
            onToggleDictation={dictation.toggle}
            onSend={send}
            onStop={chat.stopReply}
            onUpload={upload}
          />
        </div>

        {dragging && (
          <div className="drop-overlay">
            <Icon name="file" size={32} />
            Drop a PDF, DOCX, TXT, MD, PY or CSV file
          </div>
        )}
      </main>
    </div>
  );
}
