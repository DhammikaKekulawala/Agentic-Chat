
# ==========================================
# Standard Library
# ==========================================

import json
import logging
import os
import uuid

from pathlib import Path


# ==========================================
# Environment Configuration
# ==========================================

from dotenv import load_dotenv
import certifi


BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env")

os.environ["SSL_CERT_FILE"] = certifi.where()
os.environ["REQUESTS_CA_BUNDLE"] = certifi.where()


# ==========================================
# FastAPI
# ==========================================

from fastapi import (
    FastAPI,
    Request,
    UploadFile,
    File,
    Form,
)

from fastapi.responses import (
    StreamingResponse,
    JSONResponse,
)

from fastapi.middleware.cors import CORSMiddleware


# ==========================================
# LangChain Messages
# ==========================================

from langchain_core.messages import (
    AIMessage,
    AIMessageChunk,
    ToolMessage,
)


# ==========================================
# Internal Application Modules
# ==========================================

from .agent import get_agent

from .database import (
    init_db,
    save_chat_message,
    get_chat_history,
    create_or_update_conversation,
    list_conversations,
    message_meta,
)

from .chats import (
    ToolCollector,
    delete_image,
    human_message,
    rewind,
    router as chats_router,
    save_image,
)

from .rag import add_document_to_rag



# ==========================================
# Application Directories
# ==========================================

UPLOAD_DIR = BASE_DIR / "uploads"
DATA_DIR = BASE_DIR / "data"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_MB = 10
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024


# ==========================================
# FastAPI Application
# ==========================================

app = FastAPI(
    title="Agentic Chat API",
    description="Agentic AI Chat Application",
    version="1.0.0",
)


# ==========================================
# CORS Configuration
# ==========================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(chats_router)


# ==========================================
# Database Initialization
# ==========================================

@app.on_event("startup")
async def startup_event():
    init_db()


# ==========================================
# Health Check
# ==========================================

@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "application": "Agentic Chat API",
    }


# ==========================================
# Home Endpoint
# ==========================================

@app.get("/")
async def home():
    return {
        "message": "Agentic Chat API is running",
        "status": "success",
        "version": "1.0.0",
    }


# ==========================================
# Conversations
# ==========================================

@app.get("/conversations")
async def conversations():

    items = list_conversations()

    return {
        "conversations": [
            {
                "thread_id": item.thread_id,
                "title": item.title,
                "pinned": item.pinned,
                "created_at": item.created_at.isoformat(),
                "updated_at": item.updated_at.isoformat(),
            }
            for item in items
        ]
    }


# ==========================================
# Chat History
# ==========================================

@app.get("/history/{thread_id}")
async def history(thread_id: str):

    messages = get_chat_history(thread_id)

    return {
        "messages": [
            {
                "id": msg.id,
                "role": msg.role,
                "content": msg.content,
                **message_meta(msg),
            }
            for msg in messages
        ]
    }


# ==========================================
# Document Upload
# ==========================================

@app.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    thread_id: str = Form(...),
):

    file_path = None

    try:

        allowed_extensions = {
            ".pdf",
            ".docx",
            ".txt",
            ".md",
            ".py",
            ".csv",
        }

        filename = file.filename or "uploaded_file"

        # Prevent path traversal
        safe_filename = Path(filename).name

        suffix = Path(safe_filename).suffix.lower()

        if suffix not in allowed_extensions:

            return JSONResponse(
                {
                    "success": False,
                    "message": (
                        "Unsupported file type. "
                        "Upload PDF, DOCX, TXT, MD, PY, or CSV."
                    ),
                },
                status_code=400,
            )

        file_id = str(uuid.uuid4())

        stored_filename = f"{file_id}_{safe_filename}"

        file_path = UPLOAD_DIR / stored_filename

        # Read one byte past the limit, enough to know the file is too big.
        content = await file.read(MAX_UPLOAD_BYTES + 1)

        if len(content) > MAX_UPLOAD_BYTES:
            return JSONResponse(
                {
                    "success": False,
                    "message": f"File is too large. The limit is {MAX_UPLOAD_MB} MB.",
                },
                status_code=413,
            )

        if not content:
            return JSONResponse(
                {
                    "success": False,
                    "message": "Uploaded file is empty.",
                },
                status_code=400,
            )

        with open(file_path, "wb") as f:
            f.write(content)

        create_or_update_conversation(
            thread_id,
            "Uploaded document",
        )

        result = add_document_to_rag(
            file_path=str(file_path),
            thread_id=thread_id,
        )

        return {
            "success": True,
            "message": (
                f"Uploaded {result['filename']} "
                f"and created {result['chunks']} chunks."
            ),
        }

    except Exception:

        # Avoid exposing internal exception details to API clients.
        if file_path and file_path.exists():
            file_path.unlink()

        return JSONResponse(
            {
                "success": False,
                "message": "Document upload failed.",
            },
            status_code=500,
        )

    finally:
        await file.close()


# ==========================================
# Server-Sent Events (SSE)
# ==========================================

def sse_data(payload: dict) -> str:

    return (
        f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
    )


# ==========================================
# Filter AI Streaming Chunks
# ==========================================

def should_stream_chunk(chunk, metadata) -> bool:

    metadata = metadata or {}

    node_name = str(
        metadata.get("langgraph_node", "")
    ).lower()

    if "tool" in node_name:
        return False

    if isinstance(chunk, ToolMessage):
        return False

    if not isinstance(
        chunk,
        (AIMessage, AIMessageChunk),
    ):
        return False

    if getattr(chunk, "tool_calls", None):
        return False

    if getattr(chunk, "invalid_tool_calls", None):
        return False

    additional_kwargs = (
        getattr(chunk, "additional_kwargs", {}) or {}
    )

    if additional_kwargs.get("tool_calls"):
        return False

    return True


# ==========================================
# Extract Text from AI Chunks
# ==========================================

def extract_text_from_chunk(chunk) -> str:

    content = getattr(chunk, "content", "")

    if not content:
        return ""

    if isinstance(content, str):
        return content

    if isinstance(content, list):

        text_parts = []

        for item in content:

            if isinstance(item, str):
                text_parts.append(item)

            elif isinstance(item, dict):

                if (
                    item.get("type") == "text"
                    and isinstance(item.get("text"), str)
                ):
                    text_parts.append(item["text"])

                elif isinstance(item.get("text"), str):
                    text_parts.append(item["text"])

                elif isinstance(item.get("content"), str):
                    text_parts.append(item["content"])

        return "".join(text_parts)

    return ""


# ==========================================
# Chat Streaming Endpoint
# ==========================================

@app.post("/chat/stream")
async def chat_stream(request: Request):

    try:

        data = await request.json()

    except Exception:

        return JSONResponse(
            {"error": "Invalid JSON body."},
            status_code=400,
        )

    user_message = data.get("message", "")
    thread_id = data.get("thread_id", "default")
    selected_model = data.get(
        "model",
        "gemini-2.5-flash",
    )

    if not isinstance(user_message, str) or not user_message.strip():

        return JSONResponse(
            {"error": "Message is required."},
            status_code=400,
        )

    if not isinstance(thread_id, str) or not thread_id.strip():

        return JSONResponse(
            {"error": "Invalid thread ID."},
            status_code=400,
        )

    # Optional: an attached image (data URL), and the message being edited or regenerated.
    image_data = data.get("image")
    replace_id = data.get("replace_message_id")

    if replace_id is not None and type(replace_id) is not int:
        return JSONResponse({"error": "Invalid message ID."}, status_code=400)

    image_name = None

    if image_data:
        try:
            image_name = save_image(image_data)
        except ValueError as exc:
            return JSONResponse({"error": str(exc)}, status_code=400)

    try:

        agent = get_agent(selected_model)

        if replace_id is not None:
            try:
                old_image = rewind(agent, thread_id, replace_id)
            except ValueError as exc:
                delete_image(image_name)
                return JSONResponse({"error": str(exc)}, status_code=409)

            # Keep the original picture unless a new one was attached.
            if image_name:
                delete_image(old_image)
            else:
                image_name = old_image

        create_or_update_conversation(
            thread_id,
            user_message,
        )

        user_message_id = save_chat_message(
            thread_id,
            "user",
            user_message,
            {"image": image_name} if image_name else None,
        )

    except Exception:

        return JSONResponse(
            {"error": "Unable to initialize the chat agent."},
            status_code=500,
        )

    config = {
        "configurable": {
            "thread_id": thread_id,
        }
    }

    # ======================================
    # Event Generator
    # ======================================

    def event_generator():

        final_answer = ""
        collector = ToolCollector()

        yield sse_data({"user_message_id": user_message_id, "image": image_name})

        try:

            inputs = {
                "messages": [
                    human_message(user_message, user_message_id, image_name)
                ]
            }

            for chunk, metadata in agent.stream(
                inputs,
                config=config,
                stream_mode="messages",
            ):

                for event in collector.feed(chunk):
                    yield sse_data(event)

                if not should_stream_chunk(
                    chunk,
                    metadata,
                ):
                    continue

                token = extract_text_from_chunk(chunk)

                if token:

                    final_answer += token

                    yield sse_data({
                        "token": token,
                    })

            assistant_message_id = None

            if final_answer.strip():

                assistant_message_id = save_chat_message(
                    thread_id,
                    "assistant",
                    final_answer,
                    collector.meta(),
                )

            yield sse_data({
                "done": True,
                "assistant_message_id": assistant_message_id,
            })

        except Exception as exc:

            logging.getLogger("uvicorn.error").exception("Chat generation failed")

            message = "An error occurred while generating the response."

            # if "RESOURCE_EXHAUSTED" in str(exc):
            #     message = (
            #         "The Gemini quota for this model is used up. "
            #         "Choose another model or try again later."
            #     )
            if "RESOURCE_EXHAUSTED" in str(exc) or "insufficient_quota" in str(exc):
                message = (
                    "The quota for this model is used up. "
                    "Choose another model or check your billing."
                )

            yield sse_data({
                "error": message,
            })

            yield sse_data({
                "done": True,
            })

    # ======================================
    # Streaming Response
    # ======================================

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
