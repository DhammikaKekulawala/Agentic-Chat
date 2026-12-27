"use client";

import { useState } from "react";
import type { Document } from "@/services/api";
import Icon from "./Icon";

type Props = { documents: Document[]; onRemove: (id: string) => void };

/** The files the agent can search in this chat. */
export default function Documents({ documents, onRemove }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);

  if (documents.length === 0) return null;

  return (
    <div className="documents" aria-label="Documents in this chat">
      {documents.map((doc) => (
        <div key={doc.id} className="doc-chip" title={`${doc.name} (${doc.chunks} chunks)`}>
          <Icon name="file" size={14} />
          <span className="doc-name">{doc.name}</span>
          {confirming === doc.id ? (
            <>
              <button
                className="small-btn danger"
                onClick={() => {
                  setConfirming(null);
                  onRemove(doc.id);
                }}
              >
                Remove
              </button>
              <button className="small-btn" onClick={() => setConfirming(null)}>
                Keep
              </button>
            </>
          ) : (
            <button className="chip-x" aria-label={`Remove ${doc.name}`} onClick={() => setConfirming(doc.id)}>
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
