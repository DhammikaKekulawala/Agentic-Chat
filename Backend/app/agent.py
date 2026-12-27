import os 
import  sqlite3
from pathlib import Path

from dotenv import load_dotenv
import  certifi

load_dotenv()

os.environ["SSL_CERT_FILE"] = certifi.where()
os.environ["REQUESTS_CA_BUNDLE"] = certifi.where()

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage
from langgraph.graph import START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition
from langgraph.checkpoint.sqlite import SqliteSaver
from .tools import tools
from langchain_openai import ChatOpenAI

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DATA_DIR.mkdir(exist_ok=True)

# Update  default  and  allowed  model  to  use  Gemini  3.5  Flash  Lite  model
DEFAULT_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

ALLOWED_MODELS = {
    "gemini-3.5-flash": "Gemini 3.5 Flash",
    "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite",
    "gemini-3.1-flash-lite": "Gemini 3.1 Flash Lite",
    "gpt-6-luna": "GPT 6 Luna",
}

SYSTEM_PROMPT = """
You are a helpful Agentic AI assistant named Agentic Chat similar to ChatGPT.

You can:
1. Answer normal questions.
2. Use tools when needed.
3. Search uploaded documents using the RAG tool.
4. Search the web for latest/current information using Tavily Search.
5. Remember important user information using the memory tool.
6. Recall memory when useful.
7. Use calculator for math.

Rules:
- If the user asks about latest news, current events, recent updates, today's information, current prices, current people, current versions, new releases, or anything time-sensitive, use Tavily Search.
- If the user asks about an uploaded document, use search_uploaded_documents.
- If the user asks you to remember something, use remember_this.
- If the user asks about previous preferences or saved facts, use recall_memory.
- Use calculator for math questions.
- When using web search, summarize clearly and mention that the answer is based on web search results.
- Be clear, helpful, and concise.
"""

def normalize_model_name(model_name: str | None) -> str:
    """
    Validate selected model from frontend.
    If model is missing or not allowed, fallback to DEFAULT_MODEL.
    """

    if not model_name:
        return DEFAULT_MODEL

    model_name = model_name.strip()

    if model_name not in ALLOWED_MODELS:
        return DEFAULT_MODEL

    return model_name

def create_llm(model: str):
    """Return the chat model and its provider name."""
    if model.startswith("gpt-"):
        # No temperature: GPT-5 models can reject it.
        return ChatOpenAI(model=model, streaming=True, use_responses_api=True), "openai"

    return ChatGoogleGenerativeAI(model=model, temperature=0.3, streaming=True), "google_genai"

def for_provider(message, provider: str):
    """Reduce replies from the other provider to plain text and tool calls."""
    if isinstance(message, AIMessage) and message.response_metadata.get("model_provider") != provider:
        return AIMessage(content=message.text, tool_calls=message.tool_calls, id=message.id)
    return message




def build_agent(model_name: str):
    """
    Build one LangGraph agent for a selected Gemini model.
    """

    selected_model = normalize_model_name(model_name)

    # Initialize ChatGoogleGenerativeAI
    # llm = ChatGoogleGenerativeAI(
    #     model=selected_model,
    #     temperature=0.3,
    #     streaming=True
    # )
    llm, provider = create_llm(selected_model)

    llm_with_tools = llm.bind_tools(tools)

    def chatbot_node(state: MessagesState):
        # messages = [SystemMessage(content=SYSTEM_PROMPT)] + state["messages"]
        history = [for_provider(m, provider) for m in state["messages"]]
        messages = [SystemMessage(content=SYSTEM_PROMPT)] + history

        response = llm_with_tools.invoke(messages)

        return {
            "messages": [response]
        }

    tool_node = ToolNode(tools)

    workflow = StateGraph(MessagesState)

    workflow.add_node("chatbot", chatbot_node)
    workflow.add_node("tools", tool_node)

    workflow.add_edge(START, "chatbot")
    workflow.add_conditional_edges("chatbot", tools_condition)
    workflow.add_edge("tools", "chatbot")

    conn = sqlite3.connect(
        DATA_DIR / "langgraph_checkpoints.sqlite",
        check_same_thread=False
    )

    checkpointer = SqliteSaver(conn)

    return workflow.compile(checkpointer=checkpointer)


_AGENT_CACHE = {}

def get_agent(model_name: str | None = None):
    """
    Return cached LangGraph agent for selected model.
    If not created yet, create it once and reuse it.
    """

    selected_model = normalize_model_name(model_name)

    if selected_model not in _AGENT_CACHE:
        _AGENT_CACHE[selected_model] = build_agent(selected_model)

    return _AGENT_CACHE[selected_model]