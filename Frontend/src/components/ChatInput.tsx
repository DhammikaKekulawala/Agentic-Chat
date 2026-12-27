"use client";

import { RefObject, useEffect } from "react";
import Icon from "./Icon";

export const MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
  "gpt-6-luna",
];

export const LANGUAGES = [
  { code: "en-US", label: "EN" },
  { code: "si-LK", label: "සිං" },
  { code: "ta-LK", label: "தமிழ்" },
];

type Props = {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  model: string;
  onModelChange: (model: string) => void;
  language: string;
  onLanguageChange: (language: string) => void;
  image: string | null;
  onRemoveImage: () => void;
  notice: string;
  sending: boolean;
  isDictating: boolean;
  onToggleDictation: () => void;
  onSend: () => void;
  onStop: () => void;
  onFile: (file: File) => void;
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
        {props.image && (
          <div className="attachment">
            <img src={props.image} alt="Ready to send" />
            <button className="chip-x" onClick={props.onRemoveImage} aria-label="Remove image">
              <Icon name="x" size={14} />
            </button>
          </div>
        )}

        <textarea
          ref={textareaRef}
          placeholder={props.image ? "Ask about this image..." : "Ask anything..."}
          aria-label="Message"
          rows={1}
          value={value}
          onChange={(event) => props.onChange(event.target.value)}
          onPaste={(event) => {
            const file = [...event.clipboardData.files].find((f) => f.type.startsWith("image/"));
            if (file) {
              event.preventDefault();
              props.onFile(file);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              props.onSend();
            }
          }}
        />

        <div className="toolbar">
          <label className="icon-btn" title="Attach a document or image">
            <Icon name="clip" />
            <input
              type="file"
              className="visually-hidden"
              aria-label="Attach a document or image"
              accept=".pdf,.docx,.txt,.md,.py,.csv,image/png,image/jpeg,image/gif,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) props.onFile(file);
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

          <select
            className="model-select language"
            title="Dictation language"
            aria-label="Dictation language"
            value={props.language}
            onChange={(event) => props.onLanguageChange(event.target.value)}
          >
            {LANGUAGES.map(({ code, label }) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>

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
              disabled={!value.trim() && !props.image}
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
