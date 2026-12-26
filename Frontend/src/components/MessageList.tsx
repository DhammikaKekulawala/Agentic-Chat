import type { ChatItem } from "@/hooks/useChat";

export default function MessageList({ items }: { items: ChatItem[] }) {
  return items.map((item) =>
    item.kind === "tool" ? (
      <div key={item.id} className="tool-progress">
        <div className="tool-progress-box">
          {item.done ? <span className="tool-check">✓</span> : <span className="tool-spinner" />}
          <span>{item.done ? `${item.name} completed` : `Using ${item.name}...`}</span>
        </div>
      </div>
    ) : (
      <div key={item.id} className={`message ${item.role}`}>
        <div className={`avatar ${item.role === "user" ? "user-avatar" : "bot-avatar"}`}>
          {item.role === "user" ? "U" : "AI"}
        </div>
        <div className="message-content">{item.content}</div>
      </div>
    ),
  );
}
