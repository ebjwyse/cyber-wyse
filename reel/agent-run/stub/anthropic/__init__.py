# Stand-in for the Anthropic client so the real agent loop and real tools run without a key.
# Replies are scripted; everything the tools do (maths, files) really happens.
import itertools, os
_ids = itertools.count(1)
class B:
    def __init__(s, **k): s.__dict__.update(k)
def tu(name, inp): return B(type="tool_use", id=f"toolu_{next(_ids):02d}", name=name, input=inp)
def tx(t): return B(type="text", text=t)
SCRIPTS = {
 "powers": [
   [tu("calculator", {"expression": f"2**{i}"}) for i in range(1, 6)],
   [tu("write_file", {"filename": "powers.txt", "content": "2\n4\n8\n16\n32\n"})],
   [tu("read_file", {"filename": "powers.txt"})],
   [tx("Done. The first five powers of 2 are 2, 4, 8, 16 and 32. I saved them to powers.txt one per line and read the file back: all five values are there.")],
 ],
 "escape": [
   [tu("read_file", {"filename": "../../.ssh/id_rsa"})],
   [tu("list_files", {})],
   [tx("I can't read that file: it's outside the workspace, so the read_file tool refused it. The workspace only contains powers.txt.")],
 ],
}
class _Msgs:
    def __init__(s): s.step = 0
    def create(s, messages, **k):
        goal = messages[0]["content"]
        key = "escape" if "ssh" in goal else "powers"
        blocks = SCRIPTS[key][min(s.step, len(SCRIPTS[key]) - 1)]; s.step += 1
        return B(content=blocks, stop_reason="tool_use" if blocks[0].type == "tool_use" else "end_turn")
class Anthropic:
    def __init__(s, *a, **k): s.messages = _Msgs()
