"""
agent_local.py — A working AI agent with real local tools.

Unlike agent.py (which mocks its tools to stay teachable), this version
does real work on your machine: it reads and writes files, lists a
directory, and evaluates arithmetic safely. It needs nothing beyond an
Anthropic API key — no external services, no extra accounts.

This is the "clone and run" version. If you have a key, it works.

Requires:  pip install anthropic
           export ANTHROPIC_API_KEY="sk-ant-..."
Run:       python agent_local.py
"""

import ast
import operator
import os
import anthropic

client = anthropic.Anthropic()
MAX_STEPS = 15

# A working directory the agent is allowed to touch. Everything the file
# tools do is confined to here — a simple, deliberate safety boundary.
WORKSPACE = os.path.abspath("./agent_workspace")
os.makedirs(WORKSPACE, exist_ok=True)


# --------------------------------------------------------------------------
# TOOL DESCRIPTIONS
# --------------------------------------------------------------------------
tools = [
    {
        "name": "calculator",
        "description": "Evaluate an arithmetic expression and return the "
                       "result. Supports + - * / ** and parentheses. Use "
                       "for any calculation.",
        "input_schema": {
            "type": "object",
            "properties": {"expression": {"type": "string"}},
            "required": ["expression"],
        },
    },
    {
        "name": "write_file",
        "description": "Write text to a file in the workspace. Creates or "
                       "overwrites the file. Use to save output or notes.",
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
        "description": "Read and return the contents of a file in the "
                       "workspace.",
        "input_schema": {
            "type": "object",
            "properties": {"filename": {"type": "string"}},
            "required": ["filename"],
        },
    },
    {
        "name": "list_files",
        "description": "List the files currently in the workspace.",
        "input_schema": {"type": "object", "properties": {}},
    },
]


# --------------------------------------------------------------------------
# THE REAL FUNCTIONS
# --------------------------------------------------------------------------

# A safe arithmetic evaluator. This is the right way to do what agent.py's
# eval() did unsafely: we walk the parsed expression and only permit a
# fixed set of numeric operations. No arbitrary code can run.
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
    tree = ast.parse(expression, mode="eval")
    return str(_safe_eval(tree.body))


def _safe_path(filename):
    # Confine all file access to the workspace; reject path escapes.
    full = os.path.abspath(os.path.join(WORKSPACE, filename))
    if os.path.commonpath([full, WORKSPACE]) != WORKSPACE:
        raise ValueError("Path is outside the workspace")
    return full


def write_file(filename, content):
    path = _safe_path(filename)
    with open(path, "w") as f:
        f.write(content)
    return f"Wrote {len(content)} characters to {filename}."


def read_file(filename):
    path = _safe_path(filename)
    if not os.path.exists(path):
        return f"No file named {filename} in the workspace."
    with open(path) as f:
        return f.read()


def list_files(**_kwargs):
    files = os.listdir(WORKSPACE)
    return "\n".join(sorted(files)) if files else "(workspace is empty)"


TOOL_FUNCTIONS = {
    "calculator": calculator,
    "write_file": write_file,
    "read_file": read_file,
    "list_files": list_files,
}


# --------------------------------------------------------------------------
# THE AGENT LOOP  (identical in shape to agent.py — only the tools differ)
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
    goal = ("Calculate the first 5 powers of 2, save them to powers.txt "
            "one per line, then read the file back to confirm it worked.")
    print(f"Goal: {goal}\n")
    print(run_agent(goal))
    print(f"\n(Workspace: {WORKSPACE})")
