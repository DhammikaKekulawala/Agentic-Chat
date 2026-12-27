import type { ChatItem } from "@/hooks/useChat";
import CopyButton from "./CopyButton";
import Icon from "./Icon";
import Markdown from "./Markdown";

export default function MessageList({ items }: { items: ChatItem[] }) {
  return (
    <div className="thread">
      {items.map((item) => {
        if (item.kind === "tool") {
          return (
            <div key={item.id} className={`tool-chip${item.done ? " done" : ""}`}>
              {item.done ? <Icon name="check" size={14} /> : <span className="tool-spinner" />}
              {item.done ? `${item.name} completed` : `Using ${item.name}...`}
            </div>
          );
        }

        if (item.role === "user") {
          return (
            <div key={item.id} className="message user">
              <div className="bubble">{item.content}</div>
              <CopyButton getText={() => item.content} />
            </div>
          );
        }

        return (
          <div key={item.id} className="message assistant">
            <div className="bot-avatar">
              <Icon name="spark" size={16} />
            </div>
            <div className="reply">
              {item.content ? (
                <>
                  <Markdown text={item.content} />
                  <CopyButton getText={() => item.content} />
                </>
              ) : (
                <div className="typing" role="status" aria-label="Writing a reply">
                  <span />
                  <span />
                  <span />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
