# Runs the real agent_local.py and also prints what each real tool returned.
import sys, agent_local as a
def wrap(name, fn):
    def w(**k):
        try: r = fn(**k)
        except Exception as e: print(f"      ✗ {e}"); raise
        print("      → " + str(r).strip().replace("\n", " · ")); return r
    return w
a.TOOL_FUNCTIONS = {n: wrap(n, f) for n, f in a.TOOL_FUNCTIONS.items()}
g = sys.argv[1]
print(f"Goal: {g}\n"); print(a.run_agent(g))
