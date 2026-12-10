"""
agent_live.py — A working AI agent that can reach the internet.

This extends agent_local.py with a real web_search tool. The search is
provider-agnostic: it speaks to whatever search API you configure through
environment variables, so you can swap providers (Tavily, Brave, Serper,
etc.) by changing configuration, never code.

Local tools (calculator, file read/write, list) work with only an
Anthropic key. Web search additionally needs a search provider key; if
none is configured, the agent is told so and carries on with its other
tools rather than crashing.

Requires:  pip install anthropic requests
           export ANTHROPIC_API_KEY="sk-ant-..."

To enable web search, set BOTH of:
           export SEARCH_API_URL="https://api.tavily.com/search"
           export SEARCH_API_KEY="your-provider-key"
(Adjust SEARCH_API_URL to your chosen provider's endpoint.)

Run:       python agent_live.py
"""

import ast
import operator
import os
import json
import anthropic

try:
    import requests
except ImportError:
    requests = None  # web search will report this clearly if used

client = anthropic.Anthropic()
MAX_STEPS = 15

WORKSPACE = os.path.abspath("./agent_workspace")
os.makedirs(WORKSPACE, exist_ok=True)

# Search configuration, read from the environment. Nothing here names a
# specific vendor — point these at any compatible JSON search API.
SEARCH_API_URL = os.environ.get("SEARCH_API_URL")
SEARCH_API_KEY = os.environ.get("SEARCH_API_KEY")


# --------------------------------------------------------------------------
# TOOL DESCRIPTIONS
# --------------------------------------------------------------------------
tools = [
    {
        "name": "web_search",
        "description": "Search the web for current information. Use for "
                       "facts you do not know or that may have changed "
                       "recently.",
        "input_schema": {
            "type": "object",
            "properties": {"query": {"type": "string"}},
            "required": ["query"],
        },
    },
    {
        "name": "calculator",
        "description": "Evaluate an arithmetic expression (+ - * / ** and "
                       "parentheses) and return the result.",
        "input_schema": {
            "type": "object",
            "properties": {"expression": {"type": "string"}},
            "required": ["expression"],
        },
    },
    {
        "name": "write_file",
        "description": "Write text to a file in the workspace (creates or "
                       "overwrites).",
        "input_schema": {
            "type": "object",
            "properties": {
                "filename": {"type": "string"},
                "content": {"type": "string"},
            },
            "required": ["filename", "content"],
        },
    },
    {
        "name": "read_file",
        "description": "Read the contents of a file in the workspace.",
        "input_schema": {
            "type": "object",
            "properties": {"filename": {"type": "string"}},
            "required": ["filename"],
        },
    },
]


# --------------------------------------------------------------------------
# THE REAL FUNCTIONS
# --------------------------------------------------------------------------

def web_search(query):
    """Provider-agnostic search. Sends the query to whatever JSON search
    API is configured and returns a compact text summary of the results.
    The exact request/response shape varies by provider; this targets the
    common pattern of a POST with the key, returning a list of results.
    Adapt the parsing to your provider if its shape differs."""
    if requests is None:
        return "Web search unavailable: the 'requests' package is not installed."
    if not (SEARCH_API_URL and SEARCH_API_KEY):
        return ("Web search is not configured. Set SEARCH_API_URL and "
                "SEARCH_API_KEY to enable it. Other tools still work.")
    try:
        resp = requests.post(
            SEARCH_API_URL,
            headers={"Content-Type": "application/json"},
            json={"api_key": SEARCH_API_KEY, "query": query,
                  "max_results": 5},
            timeout=15,
        )
        resp.raise_for_status()
        data = resp.json()
        # Most providers return a list under 'results' with title/content/url.
        results = data.get("results") or data.get("organic") or []
        if not results:
            return "No results found."
        lines = []
        for r in results[:5]:
            title = r.get("title", "")
            snippet = r.get("content") or r.get("snippet") or ""
            url = r.get("url") or r.get("link") or ""
            lines.append(f"- {title}: {snippet} ({url})")
        return "\n".join(lines)
    except Exception as e:
        # Hand the failure back to the model, which can adapt.
        return f"Web search failed: {e}"


_ALLOWED_OPS = {
    ast.Add: operator.add, ast.Sub: operator.sub,
    ast.Mult: operator.mul, ast.Div: operator.truediv,
    ast.Pow: operator.pow, ast.USub: operator.neg,
    ast.Mod: operator.mod, ast.FloorDiv: operator.floordiv,
}


def _safe_eval(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in _ALLOWED_OPS:
        return _ALLOWED_OPS[type(node.op)](_safe_eval(node.left),
                                           _safe_eval(node.right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _ALLOWED_OPS:
        return _ALLOWED_OPS[type(node.op)](_safe_eval(node.operand))
    raise ValueError("Unsupported expression")


def calculator(expression):
    return str(_safe_eval(ast.parse(expression, mode="eval").body))


def _safe_path(filename):
    full = os.path.abspath(os.path.join(WORKSPACE, filename))
    if os.path.commonpath([full, WORKSPACE]) != WORKSPACE:
        raise ValueError("Path is outside the workspace")
    return full


def write_file(filename, content):
    with open(_safe_path(filename), "w") as f:
        f.write(content)
    return f"Wrote {len(content)} characters to {filename}."


def read_file(filename):
    path = _safe_path(filename)
    if not os.path.exists(path):
        return f"No file named {filename} in the workspace."
    with open(path) as f:
        return f.read()


TOOL_FUNCTIONS = {
    "web_search": web_search,
    "calculator": calculator,
    "write_file": write_file,
    "read_file": read_file,
}


# --------------------------------------------------------------------------
# THE AGENT LOOP  (unchanged in shape — the whole point of the design)
# --------------------------------------------------------------------------
def run_agent(user_goal, verbose=True):
    messages = [{"role": "user", "content": user_goal}]

    for step in range(MAX_STEPS):
        response = client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=1024,
            tools=tools,
            messages=messages,
        )
        messages.append({"role": "assistant", "content": response.content})

        if response.stop_reason != "tool_use":
            return "".join(b.text for b in response.content
                           if b.type == "text")

        tool_results = []
        for block in response.content:
            if block.type == "tool_use":
                if verbose:
                    print(f"  [step {step + 1}] {block.name}({block.input})")
                try:
                    result = TOOL_FUNCTIONS[block.name](**block.input)
                except Exception as e:
                    result = f"Error running {block.name}: {e}"
                tool_results.append({
                    "type": "tool_result",
                    "tool_use_id": block.id,
                    "content": result,
                })
        messages.append({"role": "user", "content": tool_results})

    return "Stopped: reached the maximum number of steps."


if __name__ == "__main__":
    if not (SEARCH_API_URL and SEARCH_API_KEY):
        print("Note: web search is not configured (set SEARCH_API_URL and "
              "SEARCH_API_KEY to enable). Local tools still work.\n")
    goal = ("Find the current population of France, then calculate what 2% "
            "of that number is, and save both figures to france.txt.")
    print(f"Goal: {goal}\n")
    print(run_agent(goal))
    print(f"\n(Workspace: {WORKSPACE})")
