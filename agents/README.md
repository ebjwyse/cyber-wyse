# agents

The agent loops from *Building an AI Agent* (write-up: cyber-wyse.com/work-building-an-agent.html).

| File | What it is |
|---|---|
| `agent.py` | The teaching version: the loop, with mocked tools |
| `agent_local.py` | Real tools (safe calculator, file read/write/list), all confined to `./agent_workspace` |
| `agent_live.py` | The live version |

```bash
pip install anthropic
export ANTHROPIC_API_KEY="sk-ant-..."
python agent_local.py
```
