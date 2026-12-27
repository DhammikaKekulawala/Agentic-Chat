"use client";

import { RefObject, useEffect } from "react";
import Icon from "./Icon";

export const MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
  "gpt-6-luna",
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
  onStop: () => void;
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
        <textarea
          ref={textareaRef}
          placeholder="Ask anything..."
          aria-label="Message"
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

        <div className="toolbar">
          <label className="icon-btn" title="Upload document">
            <Icon name="clip" />
            <input
              type="file"
              className="visually-hidden"
              aria-label="Upload document"
              accept=".pdf,.docx,.txt,.md,.py,.csv"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) props.onUpload(file);
                event.target.value = "";
              }}
            />
          </label>

          <select
            className="model-select"
            title="Select model"
            aria-label="Model"
            value={props.model}
            onChange={(event) => props.onModelChange(event.target.value)}
          >
            {MODELS.map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>

          <span className="spacer" />

          <button
            className={`icon-btn${props.isDictating ? " recording" : ""}`}
            onClick={props.onToggleDictation}
            title={props.isDictating ? "Stop dictation" : "Dictate"}
            aria-label={props.isDictating ? "Stop dictation" : "Dictate"}
          >
            <Icon name={props.isDictating ? "stop" : "mic"} />
          </button>

          {props.sending ? (
            <button className="send-btn" onClick={props.onStop} title="Stop reply" aria-label="Stop reply">
              <Icon name="stop" />
            </button>
          ) : (
            <button
              className="send-btn"
              onClick={props.onSend}
              disabled={!value.trim()}
              title="Send"
              aria-label="Send"
            >
              <Icon name="send" />
            </button>
          )}
        </div>
      </div>

      <div className="notice">{props.notice}</div>
    </div>
  );
}
