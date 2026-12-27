"use client";

import { DragEvent, useEffect, useRef, useState } from "react";
import { useChat } from "@/hooks/useChat";
import { useDictation } from "@/hooks/useDictation";
import ChatInput, { LANGUAGES, MODELS } from "./ChatInput";
import Documents from "./Documents";
import Icon from "./Icon";
import MessageList from "./MessageList";
import Sidebar from "./Sidebar";
import Welcome from "./Welcome";

const DEFAULT_NOTICE = "Agent Chat can make mistakes. Check important info.";

const isMobile = () => window.matchMedia("(max-width: 768px)").matches;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

export default function ChatApp() {
  const chat = useChat();
  const [input, setInput] = useState("");
  const [model, setModel] = useState(MODELS[0]);
  const [notice, setNotice] = useState(DEFAULT_NOTICE);
  const [language, setLanguage] = useState(LANGUAGES[0].code);
  const [image, setImage] = useState<string | null>(null);
  const [theme, setTheme] = useState("dark");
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
    lang: language,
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
    const savedLanguage = localStorage.getItem("dictation_language");
    if (LANGUAGES.some((l) => l.code === savedLanguage)) setLanguage(savedLanguage!);
    setTheme(document.documentElement.dataset.theme ?? "dark");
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

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
    setTheme(next);
  };

  const changeLanguage = (value: string) => {
    dictation.stop();
    setLanguage(value);
    localStorage.setItem("dictation_language", value);
  };

  const send = () => {
    const text = input.trim() || (image ? "Describe this image." : "");
    if (!text || !chat.canSend()) return;

    dictation.stop(true);
    setInput("");
    setImage(null);
    scrollToBottom();
    chat.sendMessage(text, model, { image: image ?? undefined });
    focusInput();
  };

  // Pictures are attached to the next message; other files become searchable documents.
  const addFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      scrollToBottom();
      chat.uploadFile(file);
      return;
    }
    if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      setNotice("Attach a PNG, JPG, GIF or WEBP image up to 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(reader.result as string);
    reader.readAsDataURL(file);
    setNotice(DEFAULT_NOTICE);
    focusInput();
  };

  const resend = (id: string, text: string) => {
    scrollToBottom();
    chat.sendMessage(text, model, { replace: id });
  };

  const fillPrompt = (text: string) => {
    setInput(text);
    focusInput();
  };

  const newChat = () => {
    dictation.stop(true);
    setDrawerOpen(false);
    setImage(null);
    chat.newChat();
    focusInput();
  };

  const selectChat = (threadId: string) => {
    setDrawerOpen(false);
    setImage(null);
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
        onUpdate={chat.updateChat}
        onDelete={chat.deleteChat}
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
          if (file) addFile(file);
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
          <button
            className="icon-btn"
            onClick={toggleTheme}
            title={theme === "dark" ? "Light theme" : "Dark theme"}
            aria-label={theme === "dark" ? "Light theme" : "Dark theme"}
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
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
            <MessageList
              key={chat.activeThreadId}
              items={chat.items}
              busy={chat.sending}
              onResend={resend}
            />
          )}
        </div>

        <div className="composer">
          {!atBottom && (
            <button className="jump-btn" onClick={scrollToBottom} title="Jump to latest" aria-label="Jump to latest">
              <Icon name="down" />
            </button>
          )}
          <Documents documents={chat.documents} onRemove={chat.deleteDocument} />
          <ChatInput
            textareaRef={textareaRef}
            value={input}
            onChange={setInput}
            model={model}
            onModelChange={changeModel}
            notice={notice}
            language={language}
            onLanguageChange={changeLanguage}
            image={image}
            onRemoveImage={() => setImage(null)}
            sending={chat.sending}
            isDictating={dictation.isDictating}
            onToggleDictation={dictation.toggle}
            onSend={send}
            onStop={chat.stopReply}
            onFile={addFile}
          />
        </div>

        {dragging && (
          <div className="drop-overlay">
            <Icon name="file" size={32} />
            Drop a document or an image
          </div>
        )}
      </main>
    </div>
  );
}
