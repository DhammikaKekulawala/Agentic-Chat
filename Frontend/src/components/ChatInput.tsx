"use client";

import { RefObject, useEffect } from "react";

export const MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];

type Props = {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  model: string;
  onModelChange: (model: string) => void;
  notice: string;
  sending: boolean;
  isDictating: boolean;
  onToggleDictation: () => void;
  onSend: () => void;
  onUpload: (file: File) => void;
};

export default function ChatInput(props: Props) {
  const { textareaRef, value } = props;

  // Grow the textarea with its content, however the text got there.
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    if (value) textarea.style.height = `${textarea.scrollHeight}px`;
  }, [value, textareaRef]);

  return (
    <div className="input-area">
      <div className="input-wrapper">
        <label className="attach-btn" title="Upload document">
          📎
          <input
            type="file"
            className="visually-hidden"
            accept=".pdf,.docx,.txt,.md,.py,.csv"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) props.onUpload(file);
              event.target.value = "";
            }}
          />
        </label>

        <textarea
          ref={textareaRef}
          placeholder="Ask anything..."
          rows={1}
          value={value}
          onChange={(event) => props.onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              props.onSend();
            }
          }}
        />

        <select
          className="model-select"
          title="Select model"
          value={props.model}
          onChange={(event) => props.onModelChange(event.target.value)}
        >
          {MODELS.map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </select>

        <button
          className={`mic-btn${props.isDictating ? " recording" : ""}`}
          onClick={props.onToggleDictation}
          title="Dictate"
        >
          {props.isDictating ? "⏹️" : "🎙️"}
        </button>

        <button className="send-btn" onClick={props.onSend} disabled={props.sending} title="Send">
          ➜
        </button>
      </div>

      <div className="notice">{props.notice}</div>
    </div>
  );
}
