import type { Conversation } from "@/services/api";

type Props = {
  conversations: Conversation[];
  activeThreadId: string;
  onNewChat: () => void;
  onSelect: (threadId: string) => void;
};

export default function Sidebar({ conversations, activeThreadId, onNewChat, onSelect }: Props) {
  return (
    <aside className="sidebar">
      <div className="brand">Agent Chat</div>

      <button className="new-chat" onClick={onNewChat}>
        + New chat
      </button>

      <div className="history-title">Recent Chats</div>
      <div className="conversation-list">
        {conversations.length === 0 ? (
          <div className="history-item">No chats yet</div>
        ) : (
          conversations.map((conv) => (
            <button
              key={conv.thread_id}
              className={`history-item${conv.thread_id === activeThreadId ? " active" : ""}`}
              onClick={() => onSelect(conv.thread_id)}
            >
              {conv.title || "New Chat"}
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
