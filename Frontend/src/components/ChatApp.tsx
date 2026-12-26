"use client";

import { useEffect, useRef, useState } from "react";
import { useChat } from "@/hooks/useChat";
import { useDictation } from "@/hooks/useDictation";
import ChatInput, { MODELS } from "./ChatInput";
import MessageList from "./MessageList";
import Sidebar from "./Sidebar";
import Welcome from "./Welcome";

const DEFAULT_NOTICE = "Agent Chat can make mistakes. Check important info.";

export default function ChatApp() {
  const chat = useChat();
  const [input, setInput] = useState("");
  const [model, setModel] = useState(MODELS[0]);
  const [notice, setNotice] = useState(DEFAULT_NOTICE);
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

  useEffect(() => {
    const container = containerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [chat.items]);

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
    chat.sendMessage(text, model);
    focusInput();
  };

  const usePrompt = (text: string) => {
    setInput(text);
    focusInput();
  };

  const newChat = () => {
    dictation.stop(true);
    chat.newChat();
    focusInput();
  };

  return (
    <>
      <Sidebar
        conversations={chat.conversations}
        activeThreadId={chat.activeThreadId}
        onNewChat={newChat}
        onSelect={chat.loadConversation}
      />

      <main className="main">
        <div className="topbar">
          <div>Agentic AI Chatbot</div>
          <div className="status">{chat.status}</div>
        </div>

        <div className="chat-container" ref={containerRef}>
          {chat.items.length === 0 ? (
            <Welcome onPrompt={usePrompt} />
          ) : (
            <MessageList items={chat.items} />
          )}
        </div>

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
          onUpload={chat.uploadFile}
        />
      </main>
    </>
  );
}
