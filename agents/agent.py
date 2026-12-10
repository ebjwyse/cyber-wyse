"""
agent.py — A minimal AI agent, built from first principles.
A model in a loop with tools: the model thinks, the tools act,
the loop persists, the context remembers.

Requires:  pip install anthropic
           export ANTHROPIC_API_KEY="sk-ant-..."
Run:       python agent.py
"""

import anthropic

client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY from the environment

# A safety guard so a confused agent cannot loop forever.
MAX_STEPS = 10


# --------------------------------------------------------------------------
# 1. TOOL DESCRIPTIONS  — the only thing the model knows about the tools.
#    The wording here is effectively a prompt: it decides when the model
#    reaches for each tool.
# --------------------------------------------------------------------------
tools = [
    {
        "name": "calculator",
        "description": "Evaluate a basic arithmetic expression and return "
                       "the numeric result. Use this whenever the task "
                       "involves a calculation.",
        "input_schema": {
            "type": "object",
            "properties": {
                "expression": {
                    "type": "string",
                    "description": "A math expression, e.g. '142 * 17'",
                }
            },
            "required": ["expression"],
        },
    },
    {
        "name": "web_search",
        "description": "Search the web for current information on a topic. "
                       "Use this for facts you do not know or that may have "
                       "changed recently.",
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "The search query"}
            },
            "required": ["query"],
        },
    },
]


# --------------------------------------------------------------------------
# 2. THE REAL FUNCTIONS  — what your code actually runs. The model never
#    sees this code; it only ever sees the descriptions above.
# --------------------------------------------------------------------------
def calculator(expression):
    # NOTE: eval() is used here ONLY to keep the example short. Never ship
    # eval() on untrusted input — use a real expression parser in production.
    return str(eval(expression))


def web_search(query):
    # Mocked so the example runs with zero setup. Replace the body with a
    # real search API call and nothing else in this file needs to change.
    fake_results = {
        "speed of light": "299,792,458 metres per second",
        "population of france": "About 68 million (2024)",
    }
    for key, value in fake_results.items():
        if key in query.lower():
            return value
    return "No results found."


# A lookup so the loop can find the real function by the tool's name.
TOOL_FUNCTIONS = {
    "calculator": calculator,
    "web_search": web_search,
}


# --------------------------------------------------------------------------
# 3. THE AGENT LOOP  — the heart of everything. 'messages' is the context:
#    the running transcript, appended to on every pass so the model always
#    sees the full history.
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

        # Record what the model said into the transcript.
        messages.append({"role": "assistant", "content": response.content})

        # Did it finish, or does it want a tool?
        if response.stop_reason != "tool_use":
            return "".join(
                block.text for block in response.content
                if block.type == "text"
            )

        # It asked for one or more tools. Run each one.
        tool_results = []
        for block in response.content:
            if block.type == "tool_use":
                if verbose:
                    print(f"  [step {step + 1}] calling "
                          f"{block.name}({block.input})")
                try:
                    fn = TOOL_FUNCTIONS[block.name]
                    result = fn(**block.input)
                except Exception as e:
                    # Hand the failure back to the model as the result;
                    # it can then adapt rather than crash.
                    result = f"Error running {block.name}: {e}"
                tool_results.append({
                    "type": "tool_result",
                    "tool_use_id": block.id,
                    "content": result,
                })

        # Feed the results back as the next turn, then loop.
        messages.append({"role": "user", "content": tool_results})

    return "Stopped: reached the maximum number of steps."


# --------------------------------------------------------------------------
# 4. ENTRY POINT  — runs only when you execute this file directly.
# --------------------------------------------------------------------------
if __name__ == "__main__":
    goal = ("What is the speed of light in metres per second, "
            "and how far does light travel in 7 seconds?")
    print(f"Goal: {goal}\n")
    answer = run_agent(goal)
    print(f"\nAnswer: {answer}")
