"""Chat management, documents, images, tool events and regenerate/edit support."""

import base64
import json
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from langchain_core.messages import AIMessage, HumanMessage, RemoveMessage, ToolMessage
from pydantic import BaseModel

from .agent import get_agent
from .database import (
    ChatMessage,
    Conversation,
    SessionLocal,
    message_meta,
)
from .rag import vectorstore

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
IMAGE_DIR = UPLOAD_DIR / "images"
IMAGE_DIR.mkdir(parents=True, exist_ok=True)

MAX_IMAGE_BYTES = 5 * 1024 * 1024
IMAGE_NAME = re.compile(r"^[0-9a-f]{32}\.(png|jpg|gif|webp)$")
MIME_TYPES = {"png": "image/png", "jpg": "image/jpeg", "gif": "image/gif", "webp": "image/webp"}
UUID_PREFIX = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_")

router = APIRouter()


def display_name(source: str) -> str:
    """Stored uploads are named <uuid>_<original name>."""
    return UUID_PREFIX.sub("", source)


# ---------- Images ----------

def _image_type(content: bytes) -> str | None:
    """Decide the type from the file's first bytes, not from what the client says."""
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if content.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if content.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return "webp"
    return None


def save_image(data_url: str) -> str:
    """Store a data: URL image and return its file name. Raises ValueError."""
    if not isinstance(data_url, str) or not data_url.startswith("data:image/"):
        raise ValueError("Attach a PNG, JPG, GIF or WEBP image.")
    encoded = data_url.partition(",")[2]
    if len(encoded) > MAX_IMAGE_BYTES * 4 // 3 + 4:
        raise ValueError("Image is too large. The limit is 5 MB.")
    content = base64.b64decode(encoded, validate=True)
    kind = _image_type(content)
    if not kind:
        raise ValueError("Attach a PNG, JPG, GIF or WEBP image.")
    name = f"{uuid.uuid4().hex}.{kind}"
    (IMAGE_DIR / name).write_bytes(content)
    return name


def human_message(text: str, message_id: int, image: str | None) -> HumanMessage:
    content = text
    if image and IMAGE_NAME.match(image) and (IMAGE_DIR / image).is_file():
        encoded = base64.b64encode((IMAGE_DIR / image).read_bytes()).decode()
        url = f"data:{MIME_TYPES[image.rsplit('.', 1)[1]]};base64,{encoded}"
        content = [
            {"type": "text", "text": text},
            {"type": "image_url", "image_url": {"url": url}},
        ]
    return HumanMessage(content=content, id=f"user-{message_id}")


def delete_image(name: str | None) -> None:
    if name and IMAGE_NAME.match(name):
        (IMAGE_DIR / name).unlink(missing_ok=True)


@router.get("/images/{name}")
def image(name: str):
    if not IMAGE_NAME.match(name) or not (IMAGE_DIR / name).is_file():
        raise HTTPException(404, "Image not found.")
    return FileResponse(IMAGE_DIR / name)


# ---------- Tool progress and sources ----------

def _sources(message: ToolMessage) -> list[dict]:
    text = message.content if isinstance(message.content, str) else json.dumps(message.content)

    if message.name == "tavily_search":
        try:
            results = json.loads(text).get("results", [])
        except (ValueError, AttributeError):
            return []
        return [
            {"title": r.get("title") or r["url"], "url": r["url"]}
            for r in results
            if str(r.get("url", "")).startswith(("http://", "https://"))
        ]

    if message.name == "search_uploaded_documents":
        names = re.findall(r"^\[Source \d+: (.+?)\]$", text, flags=re.M)
        return [{"title": display_name(n)} for n in dict.fromkeys(names)]

    return []


class ToolCollector:
    """Turns streamed chunks into tool events, and remembers them for history."""

    def __init__(self):
        self.tools: dict[str, dict] = {}
        self.sources: dict[str, dict] = {}

    def feed(self, chunk) -> list[dict]:
        if isinstance(chunk, ToolMessage):
            tool = {
                "id": chunk.tool_call_id,
                "name": chunk.name or "tool",
                "done": True,
                "failed": chunk.status == "error",
            }
            self.tools[tool["id"]] = tool
            events = [{"tool": tool}]
            found = _sources(chunk)
            if found:
                for source in found:
                    self.sources[source.get("url") or source["title"]] = source
                events.append({"sources": list(self.sources.values())})
            return events

        if not isinstance(chunk, AIMessage):
            return []

        calls = getattr(chunk, "tool_call_chunks", None) or chunk.tool_calls
        events = []
        for call in calls:
            if call.get("id") and call.get("name") and call["id"] not in self.tools:
                tool = {"id": call["id"], "name": call["name"], "done": False}
                self.tools[call["id"]] = tool
                events.append({"tool": tool})
        return events

    def meta(self) -> dict:
        meta = {}
        if self.tools:
            meta["tools"] = list(self.tools.values())
        if self.sources:
            meta["sources"] = list(self.sources.values())
        return meta


# ---------- Regenerate / edit ----------

def rewind(agent, thread_id: str, message_id: int) -> str | None:
    """
    Remove a user message and everything after it, from the chat history and
    from the agent's memory. Returns the removed message's image, if any.
    """
    db = SessionLocal()
    try:
        rows = (
            db.query(ChatMessage)
            .filter(ChatMessage.thread_id == thread_id, ChatMessage.id >= message_id)
            .order_by(ChatMessage.id)
            .all()
        )
        if not rows or rows[0].id != message_id or rows[0].role != "user":
            raise ValueError("That message can no longer be edited.")

        config = {"configurable": {"thread_id": thread_id}}
        messages = agent.get_state(config).values.get("messages", [])
        humans = [i for i, m in enumerate(messages) if isinstance(m, HumanMessage)]
        start = next((i for i in humans if messages[i].id == f"user-{message_id}"), None)
        if start is None and humans:
            # Older messages have no matching ID, so count back from the end.
            turns = sum(1 for row in rows if row.role == "user")
            start = humans[-min(turns, len(humans))]
        if start is not None:
            agent.update_state(
                config,
                {"messages": [RemoveMessage(id=m.id) for m in messages[start:]]},
                as_node="tools",
            )

        image = message_meta(rows[0]).get("image")
        for row in rows[1:]:
            delete_image(message_meta(row).get("image"))
        for row in rows:
            db.delete(row)
        db.commit()
        return image
    finally:
        db.close()


# ---------- Documents ----------

def _documents(thread_id: str) -> dict[str, list[str]]:
    """Map each uploaded file in a chat to the IDs of its stored chunks."""
    stored = vectorstore.get(where={"thread_id": thread_id})
    files: dict[str, list[str]] = {}
    for chunk_id, meta in zip(stored["ids"], stored["metadatas"]):
        files.setdefault(meta.get("source", "document"), []).append(chunk_id)
    return files


def _remove_document(source: str, chunk_ids: list[str]) -> None:
    vectorstore.delete(ids=chunk_ids)
    # Only names that came from the index get here; keep just the file name anyway.
    (UPLOAD_DIR / Path(source).name).unlink(missing_ok=True)


@router.get("/conversations/{thread_id}/documents")
def list_documents(thread_id: str):
    return {
        "documents": [
            {"id": source, "name": display_name(source), "chunks": len(ids)}
            for source, ids in _documents(thread_id).items()
        ]
    }


@router.delete("/conversations/{thread_id}/documents/{source}")
def remove_document(thread_id: str, source: str):
    files = _documents(thread_id)
    if source not in files:
        raise HTTPException(404, "Document not found.")
    _remove_document(source, files[source])
    return {"success": True}


# ---------- Rename, pin, delete ----------

class ConversationUpdate(BaseModel):
    title: str | None = None
    pinned: bool | None = None


@router.patch("/conversations/{thread_id}")
def update_conversation(thread_id: str, update: ConversationUpdate):
    db = SessionLocal()
    try:
        conversation = db.query(Conversation).filter(Conversation.thread_id == thread_id).first()
        if not conversation:
            raise HTTPException(404, "Chat not found.")
        if update.title is not None:
            title = update.title.strip()[:80]
            if not title:
                raise HTTPException(400, "Title cannot be empty.")
            conversation.title = title
        if update.pinned is not None:
            conversation.pinned = update.pinned
        db.commit()
        return {"success": True}
    finally:
        db.close()


@router.delete("/conversations/{thread_id}")
def delete_conversation(thread_id: str):
    """Delete a chat, its documents, images and agent state. Saved memories stay."""
    for source, ids in _documents(thread_id).items():
        _remove_document(source, ids)

    get_agent().checkpointer.delete_thread(thread_id)

    db = SessionLocal()
    try:
        for row in db.query(ChatMessage).filter(ChatMessage.thread_id == thread_id):
            delete_image(message_meta(row).get("image"))
            db.delete(row)
        db.query(Conversation).filter(Conversation.thread_id == thread_id).delete()
        db.commit()
    finally:
        db.close()
    return {"success": True}
