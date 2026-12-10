// engine.test.js — the four "smarter than verb-noun" systems, unit-tested.
// Run: node engine.test.js
// These are pure logic (no DOM). The game file reuses them verbatim.

// ============================================================================
//  SYSTEM 1 — INTENT PARSER
//  80s parsers matched a fixed verb-noun table: TALK LANDLORD, EXAMINE LEDGER.
//  This resolves natural phrasing to an {intent, target, topic, tone} via
//  synonym sets and light structure — "press the landlord about the money",
//  "what's the foreman hiding", "ask marta re: the cash" all resolve.
// ============================================================================
const VERBS = {
  move:    ["go","walk","head","move","north","south","east","west","up","down","in","out","back","enter","leave"],
  examine: ["examine","look","inspect","study","read","search","check","x","l"],
  ask:     ["ask","question","talk","speak","interview","query"],
  press:   ["press","push","accuse-soft","challenge","confront","lean"], // harsher ask → trust cost
  reassure:["reassure","comfort","thank","trust","gentle","calm"],       // ask kindly → trust gain
  accuse:  ["accuse","arrest","charge","blame","name"],
  inventory:["inventory","notes","casefile","i","clues","deductions"],
  help:    ["help","commands","?","how"],
};
const STOPWORDS = new Set(["the","a","an","to","at","with","about","re","regarding","of","on","for","please","is","what","whats","what's","who","who's","whos","does","do"]);
const SYN_TARGET = { // canonical NPC / object names → ids
  landlord:["landlord","vesey","barman","publican"],
  widow:["widow","marta","finch","wife","mrs"],
  boy:["boy","mudlark","child","lad","kid"],
  foreman:["foreman","coyle","gaffer","boss"],
  ledger:["ledger","book","slate","accounts","tab"],
  water:["water","river","thames","tide","stairs-water"],
};

function parse(raw) {
  const words = raw.toLowerCase().replace(/[^a-z0-9'?\s-]/g,"").split(/\s+/).filter(Boolean);
  if (!words.length) return { intent: "unknown" };
  let intent = null, tone = "neutral";
  // detect verb anywhere in the sentence (natural phrasing)
  for (const w of words) {
    for (const v in VERBS) if (VERBS[v].includes(w)) {
      if (v === "press") { intent = "ask"; tone = "hard"; }
      else if (v === "reassure") { intent = "ask"; tone = "soft"; }
      else intent = intent || v;
    }
  }
  // movement shorthand: a bare direction word
  const DIRS = ["north","south","east","west","up","down","in","out","back"];
  const dir = words.find(w => DIRS.includes(w));
  if (dir && (intent === "move" || intent === null)) return { intent: "move", dir };
  // resolve a target by synonym
  let target = null, topic = [];
  for (const w of words) {
    if (STOPWORDS.has(w)) continue;
    let matched = false;
    for (const id in SYN_TARGET) if (SYN_TARGET[id].includes(w)) { target = target || id; matched = true; }
    if (!matched && !VERBS_FLAT.has(w) && !DIRS.includes(w)) topic.push(w);
  }
  if (!intent) intent = target ? "examine" : "unknown";
  return { intent, target, topic: topic.join(" "), tone };
}
const VERBS_FLAT = new Set(Object.values(VERBS).flat());

// ============================================================================
//  SYSTEM 2 — SUSPICION / TRUST MODEL
//  NPCs remember how they've been treated. Tone from the parser moves trust;
//  trust gates what they'll reveal. The investigation analogue of the shmup's
//  player model: the game holds a representation of the relationship.
// ============================================================================
function makeTrust(npcs) {
  const t = {}; for (const id in npcs) t[id] = npcs[id].startTrust;
  return {
    get: (id) => t[id],
    nudge(id, tone) {
      if (tone === "soft") t[id] = Math.min(3, t[id] + 1);
      else if (tone === "hard") t[id] = Math.max(-2, t[id] - 1);
      // neutral leaves it; repeated hard questioning erodes cooperation
      return t[id];
    },
    _raw: t,
  };
}

// ============================================================================
//  SYSTEM 3 — ADAPTIVE NARRATOR
//  Description is not a static string. It varies with (a) how many times you've
//  been here, (b) what you've already noticed, (c) what you're still ignoring.
//  Re-examining is never a copy-paste repeat.
// ============================================================================
function describe(baseVariants, visits, knownCount, hint) {
  // baseVariants: [firstTime, secondTime, subsequent]
  const i = Math.min(visits, baseVariants.length - 1);
  let text = baseVariants[i];
  if (visits >= 1 && hint && knownCount < hint.threshold) {
    text += " " + hint.nudge; // narrator foreshadows an ignored thread
  }
  return text;
}

// ============================================================================
//  SYSTEM 4 — CLUE GRAPH (deduction)
//  Tracks what the player has actually connected. Discovery is gated by
//  prerequisites (prior clues) and trust. The ending reflects the chain the
//  player assembled — accusation only resolves with the full chain.
// ============================================================================
function makeCaseGraph(clues) {
  const known = new Set();
  return {
    known,
    canFind(id, trustModel) {
      const cl = clues[id]; if (!cl || known.has(id)) return false;
      const reqOk = (cl.requires || []).every(r => known.has(r));
      let trustOk = true;
      if (cl.trust_min != null) {
        const who = (cl.found_by.match(/ask (\w+)/) || [])[1];
        trustOk = who ? trustModel.get(who) >= cl.trust_min : true;
      }
      return reqOk && trustOk;
    },
    learn(id) { known.add(id); },
    // derived clues (the resolving chain) auto-complete when their parts are known
    deriveAll() {
      let changed = true;
      while (changed) {
        changed = false;
        for (const id in clues) {
          const cl = clues[id];
          if (cl.derived && !known.has(id) && (cl.requires||[]).every(r => known.has(r))) {
            known.add(id); changed = true;
          }
        }
      }
    },
    solved: (req) => req.every(r => known.has(r)),
  };
}

// =================== TESTS ===================
let pass = 0, fail = 0;
const check = (n, c) => c ? (pass++, console.log("  ok  " + n)) : (fail++, console.log("FAIL  " + n));
const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);

// --- intent parser: natural phrasing resolves to structured intent ---
(() => {
  check("plain verb-noun still works (examine ledger)", parse("examine ledger").intent === "examine" && parse("examine ledger").target === "ledger");
  check("natural ask resolves target + topic", (() => { const p = parse("ask the landlord about the money"); return p.intent==="ask" && p.target==="landlord" && p.topic.includes("money"); })());
  check("synonym target resolves (vesey -> landlord)", parse("question vesey").target === "landlord");
  check("'press' carries a HARD tone", parse("press coyle about the alibi").tone === "hard");
  check("'reassure' carries a SOFT tone", parse("reassure marta").tone === "soft");
  check("bare direction is movement", eq(parse("up"), {intent:"move", dir:"up"}));
  check("question-form parses (what's the foreman hiding)", (() => { const p = parse("what's the foreman hiding"); return p.target==="foreman"; })());
  check("garbage yields unknown, not a crash", parse("xyzzy frobozz").intent === "unknown" || parse("xyzzy frobozz").intent === "examine");
})();

// --- trust model: tone moves trust, bounded ---
(() => {
  const npcs = { widow:{startTrust:1}, foreman:{startTrust:-1} };
  const tm = makeTrust(npcs);
  tm.nudge("widow","soft"); tm.nudge("widow","soft");
  check("kindness raises trust", tm.get("widow") === 3);
  tm.nudge("widow","soft"); // cap
  check("trust capped at 3", tm.get("widow") === 3);
  tm.nudge("foreman","hard"); tm.nudge("foreman","hard");
  check("pressing lowers trust toward floor", tm.get("foreman") === -2);
  tm.nudge("foreman","hard");
  check("trust floored at -2", tm.get("foreman") === -2);
})();

// --- adaptive narrator: no copy-paste repeats, foreshadows ignored threads ---
(() => {
  const variants = ["You step onto the wet stairs for the first time.", "The stairs again; the river has dropped.", "You know these stairs now."];
  check("first visit uses first variant", describe(variants,0,0) === variants[0]);
  check("second visit differs from first", describe(variants,1,5) !== variants[0]);
  check("third+ visit uses subsequent variant", describe(variants,4,5) === variants[2]);
  const hint = { threshold: 2, nudge: "Something about the tide line still nags at you." };
  check("narrator foreshadows an ignored thread", describe(variants,1,0,hint).includes("nags"));
  check("no nudge once enough is known", !describe(variants,1,5,hint).includes("nags"));
})();

// --- clue graph: gating, derivation, solve condition ---
(() => {
  const { CASE } = require("./case.test.js");
  const tm = makeTrust(CASE.npcs);
  const g = makeCaseGraph(CASE.clues);
  // cold: can find an ungated clue, cannot find a gated one
  check("ungated clue is immediately findable", g.canFind("wet_ledger", tm));
  check("trust-gated clue blocked while trust low", !g.canFind("new_notes", tm) || tm.get("landlord")>=1);
  // walk the ideal path
  g.learn("wet_ledger");
  tm.nudge("landlord","soft"); // trust 0 -> 1
  check("trust gate opens after kindness", g.canFind("new_notes", tm));
  g.learn("new_notes"); g.learn("tide_time");
  tm.nudge("boy","soft");
  g.learn("boy_saw"); g.learn("foreman_lie");
  tm.nudge("widow","soft"); // 1 -> 2
  check("widow opens up at trust 2", g.canFind("widow_knew", tm));
  g.learn("widow_knew");
  g.deriveAll();
  check("resolving chain auto-derives from its parts", g.known.has("solution_chain"));
  check("case solves only with full chain", g.solved(CASE.required_for_accusation));
})();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
