"use client";

import { useState } from "react";
import type { Conversation } from "@/services/api";
import Icon from "./Icon";

type Props = {
  conversations: Conversation[];
  activeThreadId: string;
  onNewChat: () => void;
  onSelect: (threadId: string) => void;
  onUpdate: (threadId: string, change: { title?: string; pinned?: boolean }) => void;
  onDelete: (threadId: string) => void;
  onClose: () => void;
};

type Mode = { threadId: string; type: "menu" | "rename" | "delete" } | null;

function groupOf(conv: Conversation): string {
  if (conv.pinned) return "Pinned";
  if (!conv.updated_at) return "Older";
  // The backend sends UTC times without a zone suffix.
  const value = conv.updated_at;
  const date = new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);

  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days <= 7) return "Previous 7 days";
  return "Older";
}

export default function Sidebar(props: Props) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>(null);
  const [draft, setDraft] = useState("");
  const needle = query.trim().toLowerCase();

  // Conversations arrive pinned first, then newest, so the groups come out in order.
  const groups = new Map<string, Conversation[]>();
  for (const conv of props.conversations) {
    if (needle && !(conv.title || "New Chat").toLowerCase().includes(needle)) continue;
    const group = groupOf(conv);
    groups.set(group, [...(groups.get(group) ?? []), conv]);
  }

  const saveTitle = (threadId: string) => {
    if (draft.trim()) props.onUpdate(threadId, { title: draft.trim() });
    setMode(null);
  };

  const row = (conv: Conversation) => {
    const id = conv.thread_id;
    const title = conv.title || "New Chat";
    const current = mode?.threadId === id ? mode.type : null;

    if (current === "rename") {
      return (
        <input
          key={id}
          className="rename-input"
          aria-label="Chat name"
          autoFocus
          maxLength={80}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => setMode(null)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setMode(null);
            if (event.key === "Enter" && !event.nativeEvent.isComposing) saveTitle(id);
          }}
        />
      );
    }

    return (
      <div key={id}>
        <div className={`history-row${id === props.activeThreadId ? " active" : ""}`}>
          <button className="history-item" onClick={() => props.onSelect(id)} title={title}>
            {title}
          </button>
          <button
            className="more-btn"
            aria-label={`Options for ${title}`}
            aria-expanded={current !== null}
            onClick={() => setMode(current ? null : { threadId: id, type: "menu" })}
          >
            <Icon name="more" size={16} />
          </button>
        </div>

        {current === "menu" && (
          <div className="row-menu">
            <button
              onClick={() => {
                props.onUpdate(id, { pinned: !conv.pinned });
                setMode(null);
              }}
            >
              <Icon name="pin" size={14} />
              {conv.pinned ? "Unpin" : "Pin"}
            </button>
            <button
              onClick={() => {
                setDraft(title);
                setMode({ threadId: id, type: "rename" });
              }}
            >
              <Icon name="pencil" size={14} />
              Rename
            </button>
            <button className="danger" onClick={() => setMode({ threadId: id, type: "delete" })}>
              <Icon name="trash" size={14} />
              Delete
            </button>
          </div>
        )}

        {current === "delete" && (
          <div className="row-confirm">
            <span>Delete this chat and its files? This cannot be undone.</span>
            <button className="small-btn" onClick={() => setMode(null)}>
              Cancel
            </button>
            <button
              className="small-btn danger"
              onClick={() => {
                setMode(null);
                props.onDelete(id);
              }}
            >
              Delete
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-inner">
        <div className="brand-row">
          <div className="brand">
            <span className="brand-mark">
              <Icon name="spark" size={16} />
            </span>
            Agent Chat
          </div>
          <button className="icon-btn" onClick={props.onClose} title="Close sidebar" aria-label="Close sidebar">
            <Icon name="panel" />
          </button>
        </div>

        <button className="new-chat" onClick={props.onNewChat}>
          <Icon name="plus" size={16} />
          New chat
        </button>

        <label className="search">
          <Icon name="search" size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
          />
        </label>

        <nav className="conversation-list">
          {groups.size === 0 && (
            <div className="empty-list">{needle ? "No matching chats" : "No chats yet"}</div>
          )}
          {[...groups].map(([group, conversations]) => (
            <div key={group}>
              <div className="group-title">{group}</div>
              {conversations.map(row)}
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
}
