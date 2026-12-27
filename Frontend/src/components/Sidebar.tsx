"use client";

import { useState } from "react";
import type { Conversation } from "@/services/api";
import Icon from "./Icon";

type Props = {
  conversations: Conversation[];
  activeThreadId: string;
  onNewChat: () => void;
  onSelect: (threadId: string) => void;
  onClose: () => void;
};

function dateGroup(updatedAt?: string): string {
  if (!updatedAt) return "Older";
  // The backend sends UTC times without a zone suffix.
  const date = new Date(/(Z|[+-]\d\d:\d\d)$/.test(updatedAt) ? updatedAt : `${updatedAt}Z`);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);

  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days <= 7) return "Previous 7 days";
  return "Older";
}

export default function Sidebar(props: Props) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();

  // Conversations arrive newest first, so the groups come out in order.
  const groups = new Map<string, Conversation[]>();
  for (const conv of props.conversations) {
    if (needle && !(conv.title || "New Chat").toLowerCase().includes(needle)) continue;
    const group = dateGroup(conv.updated_at);
    groups.set(group, [...(groups.get(group) ?? []), conv]);
  }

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
              {conversations.map((conv) => (
                <button
                  key={conv.thread_id}
                  className={`history-item${conv.thread_id === props.activeThreadId ? " active" : ""}`}
                  onClick={() => props.onSelect(conv.thread_id)}
                  title={conv.title}
                >
                  {conv.title || "New Chat"}
                </button>
              ))}
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
}
