// case.test.js — the case as data, plus proof it is SOLVABLE.
// Run: node case.test.js
// This is the foundation. If the deduction chain can't be completed from the
// available clues, nothing else matters — so we test that first, before UI.

// ============================================================================
//  THE CASE  —  "The Lighterman's Tide"
//  A vignette in the world of the Rachel Vane novels. Contemporary London.
//  Original to this demo; does not touch the plot of *Quarry*.
//
//  Premise: Aldous Finch, a Thames lighterman (barge-hand), is found drowned
//  below Wapping at dawn. Ruled an accident — he fell, the tide took him.
//  Rachel is asked, quietly, to be sure. It was not an accident; nor was it
//  what the obvious suspect's guilt suggests. The truth harms no one to reach,
//  which is the point: Rachel confronts everyone, accuses correctly, kills no one.
// ============================================================================

const CASE = {
  title: "The Lighterman's Tide",

  locations: {
    stairs:  { name: "Wapping Old Stairs", exits: { up: "tavern", east: "wharf" } },
    tavern:  { name: "The Town of Ramsgate", exits: { down: "stairs", back: "wharf" } },
    wharf:   { name: "Bell Wharf", exits: { west: "stairs", in: "tavern" } },
  },

  npcs: {
    landlord: { name: "Vesey, the landlord",   at: "tavern", startTrust: 0 },
    widow:    { name: "Marta Finch, the widow", at: "wharf",  startTrust: 1 },
    boy:      { name: "the mudlark boy",         at: "stairs", startTrust: 0 },
    foreman:  { name: "Coyle, the wharf foreman",at: "wharf",  startTrust: -1 },
  },

  // Clues are nodes. Each is discoverable by an ACTION (examine / ask), some
  // gated behind trust or behind already knowing a prior clue.
  clues: {
    wet_ledger:    { found_by: "examine ledger@tavern", text: "The tavern ledger shows Finch paid his slate in full the night he died — in new notes." },
    new_notes:     { requires: ["wet_ledger"], found_by: "ask landlord about notes", trust_min: 1,
                     text: "Vesey admits the notes were crisp, sequential. A man who never had two coins suddenly flush." },
    tide_time:     { found_by: "examine water@stairs", text: "Low water was at 4:50. Finch was found at dawn ABOVE the low-tide line — he went in AFTER the tide turned, not before." },
    boy_saw:       { found_by: "ask boy about night", trust_min: 1,
                     text: "The mudlark saw two men on the stairs near five. One was Finch. The other wore a wharf foreman's oilskin." },
    foreman_lie:   { requires: ["tide_time","boy_saw"], found_by: "ask foreman about alibi",
                     text: "Coyle says he was abed by four. But the boy puts an oilskin on the stairs at five, and the tide puts the death after 4:50." },
    widow_knew:    { requires: ["new_notes"], found_by: "ask widow about money", trust_min: 2,
                     text: "Marta weeps: Finch had taken hush-money to look away from cargo skimmed off Coyle's barges. He meant to give it back — to confess." },
    // the resolving insight: it was not murder for gain, but a man silenced
    // the night he chose to come clean. Coyle followed him to the stairs.
    solution_chain: { requires: ["foreman_lie","widow_knew"], derived: true,
                     text: "Finch was paid to ignore Coyle's skimming, repented, and tried to return the money and confess. Coyle followed him to the stairs after the tide turned and put him in the water. The crisp notes, the tide line, and the oilskin all point one way." },
  },

  // Trust changes from how the player treats NPCs (set by intent, see parser).
  // Accusation is correct only against this NPC, and only with the full chain.
  guilty: "foreman",
  required_for_accusation: ["solution_chain"],
};

// ----- derive: can the solution_chain be reached from a cold start? -----
// Simulate an *ideal* investigator who does everything in a valid order, and
// confirm every clue's prerequisites can actually be satisfied.
function solvable(c) {
  const known = new Set();
  const trust = {}; for (const k in c.npcs) trust[k] = c.npcs[k].startTrust;

  // The ideal player can raise trust by being decent; model max reachable trust.
  // Each NPC can be brought to trust 2 except the foreman (hostile, caps at 0).
  const maxTrust = { landlord: 2, widow: 3, boy: 2, foreman: 0 };

  // Fixed-point: keep discovering any clue whose gates are now satisfied.
  let changed = true, guard = 0;
  const order = [];
  while (changed && guard++ < 50) {
    changed = false;
    for (const id in c.clues) {
      if (known.has(id)) continue;
      const cl = c.clues[id];
      const reqOk = (cl.requires || []).every(r => known.has(r));
      // trust_min is checked against the NPC the clue is asked of; infer from found_by
      let trustOk = true;
      if (cl.trust_min != null) {
        const who = (cl.found_by.match(/ask (\w+)/) || [])[1];
        trustOk = who ? maxTrust[who] >= cl.trust_min : true;
      }
      if (reqOk && trustOk) { known.add(id); order.push(id); changed = true; }
    }
  }
  return { solved: known.has("solution_chain"), known, order };
}

// =================== TESTS ===================
let pass = 0, fail = 0;
const check = (n, c) => c ? (pass++, console.log("  ok  " + n)) : (fail++, console.log("FAIL  " + n));

(() => {
  const r = solvable(CASE);
  check("the case is solvable from a cold start", r.solved);
  check("the resolving chain is reachable, not orphaned", r.known.has("solution_chain"));
  check("every clue is reachable by an ideal player", Object.keys(CASE.clues).every(id => r.known.has(id)));
  console.log("       discovery order: " + r.order.join(" -> "));
})();

// No clue should be self-referential or require a clue that doesn't exist.
(() => {
  let ok = true;
  for (const id in CASE.clues) for (const r of (CASE.clues[id].requires || [])) {
    if (!CASE.clues[r]) { ok = false; console.log("       broken requires: " + id + " -> " + r); }
    if (r === id) ok = false;
  }
  check("no broken or circular clue prerequisites", ok);
})();

// The guilty party must exist and the accusation gate must be the derived chain.
(() => {
  check("guilty NPC exists in the cast", !!CASE.npcs[CASE.guilty]);
  check("accusation requires the full deduction", CASE.required_for_accusation.includes("solution_chain"));
})();

// Every NPC is reachable via the location graph from the start room.
(() => {
  const start = "stairs", seen = new Set([start]), stack = [start];
  while (stack.length) {
    const here = stack.pop();
    for (const d in CASE.locations[here].exits) {
      const to = CASE.locations[here].exits[d];
      if (!seen.has(to)) { seen.add(to); stack.push(to); }
    }
  }
  const npcRooms = Object.values(CASE.npcs).map(n => n.at);
  check("all locations reachable from the start", Object.keys(CASE.locations).every(l => seen.has(l)));
  check("every NPC stands in a reachable room", npcRooms.every(r => seen.has(r)));
})();

console.log(`\n${pass} passed, ${fail} failed`);
if (typeof module !== "undefined") module.exports = { CASE, solvable };
process.exit(fail ? 1 : 0);
