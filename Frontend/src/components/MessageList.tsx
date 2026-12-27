"use client";

import { useState } from "react";
import type { ChatItem, Message } from "@/hooks/useChat";
import CopyButton from "./CopyButton";
import Icon from "./Icon";
import Markdown from "./Markdown";

const TOOL_NAMES: Record<string, string> = {
  calculator: "Calculator",
  search_uploaded_documents: "Document search",
  remember_this: "Memory save",
  recall_memory: "Memory recall",
  tavily_search: "Web search",
};

type Props = {
  items: ChatItem[];
  busy: boolean;
  onResend: (id: string, text: string) => void;
};

function UserMessage({ item, busy, onResend }: { item: Message } & Omit<Props, "items">) {
  const [draft, setDraft] = useState<string | null>(null);

  const submit = () => {
    const text = draft?.trim();
    if (!text || busy) return;
    setDraft(null);
    onResend(item.id, text);
  };

  return (
    <div className="message user">
      {item.image && <img className="message-image" src={item.image} alt="Attached" />}

      {draft === null ? (
        <>
          <div className="bubble">{item.content}</div>
          <div className="actions">
            <CopyButton getText={() => item.content} />
            {item.serverId !== undefined && !busy && (
              <button className="copy-btn" onClick={() => setDraft(item.content)}>
                <Icon name="pencil" size={14} />
                Edit
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="editor">
          <textarea
            autoFocus
            aria-label="Edit message"
            rows={3}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setDraft(null);
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
          />
          <div className="editor-note">Messages after this one will be replaced.</div>
          <div className="editor-buttons">
            <button className="small-btn" onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button className="small-btn primary" onClick={submit} disabled={!draft.trim() || busy}>
              Send
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MessageList({ items, busy, onResend }: Props) {
  // Regenerate only the newest reply, to the question just before it.
  const last = items.at(-1);
  const question = items.at(-2);
  const canRegenerate =
    !busy &&
    last?.kind === "message" &&
    last.role === "assistant" &&
    question?.kind === "message" &&
    question.role === "user" &&
    question.serverId !== undefined;

  return (
    <div className="thread">
      {items.map((item) => {
        if (item.kind === "upload") {
          return (
            <div key={item.id} className={`tool-chip${item.done ? " done" : ""}`}>
              {item.done ? <Icon name="check" size={14} /> : <span className="tool-spinner" />}
              {item.done ? "Document processed" : "Reading document..."}
            </div>
          );
        }

        if (item.role === "user") {
          return <UserMessage key={item.id} item={item} busy={busy} onResend={onResend} />;
        }

        return (
          <div key={item.id} className="message assistant">
            <div className="bot-avatar">
              <Icon name="spark" size={16} />
            </div>
            <div className="reply">
              {item.tools?.map((tool) => (
                <div
                  key={tool.id}
                  className={`tool-chip inline${tool.done ? " done" : ""}${tool.failed ? " failed" : ""}`}
                >
                  {tool.done ? (
                    <Icon name={tool.failed ? "x" : "check"} size={14} />
                  ) : (
                    <span className="tool-spinner" />
                  )}
                  {TOOL_NAMES[tool.name] ?? tool.name}
                  {tool.failed ? " failed" : ""}
                </div>
              ))}

              {item.content ? (
                <>
                  <Markdown text={item.content} />

                  {item.sources && item.sources.length > 0 && (
                    <div className="sources">
                      <span>Sources</span>
                      {item.sources.map((source, index) =>
                        source.url && /^https?:\/\//i.test(source.url) ? (
                          <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" title={source.url}>
                            {index + 1}. {source.title}
                          </a>
                        ) : (
                          <em key={source.title}>
                            {index + 1}. {source.title}
                          </em>
                        ),
                      )}
                    </div>
                  )}

                  <div className="actions">
                    <CopyButton getText={() => item.content} />
                    {canRegenerate && item.id === last.id && question?.kind === "message" && (
                      <button className="copy-btn" onClick={() => onResend(question.id, question.content)}>
                        <Icon name="refresh" size={14} />
                        Regenerate
                      </button>
                    )}
                  </div>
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
