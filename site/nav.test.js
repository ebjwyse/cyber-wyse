// nav.test.js — the platformer's navigation brain, proven before any rendering.
// Run: node nav.test.js
//
// 80s platformer enemies didn't navigate — a Goomba walked until it hit a wall
// or fell off a ledge. This builds a NAV-GRAPH over the level's platforms and
// ladders, then runs A* over it so an enemy can plan a route that WALKS along
// platforms, CLIMBS ladders, and DROPS off edges to reach the player.
//
// The critical property — the platformer equivalent of "is the case winnable" —
// is REACHABILITY: from any node an enemy can stand on, can it path to any other
// node? A broken graph link is an enemy stuck forever, invisible to the eye.

// ----------------------------------------------------------------------------
//  LEVEL MODEL
//  A level is a set of solid platforms (horizontal spans at a given height) and
//  ladders (vertical spans linking two platforms). Coordinates: x right, y DOWN
//  (screen space), so a SMALLER y is HIGHER up.
// ----------------------------------------------------------------------------
function buildLevel() {
  // Two connected screens' worth of catwalks. width ~ 1600, height ~ 720.
  // platform: { id, x1, x2, y }   ladder: { x, yTop, yBottom }
  const platforms = [
    { id: "ground",  x1: 0,    x2: 1600, y: 680 }, // full-width floor
    { id: "lowL",    x1: 120,  x2: 520,  y: 540 },
    { id: "lowR",    x1: 980,  x2: 1480, y: 540 },
    { id: "mid",     x1: 420,  x2: 1100, y: 400 },
    { id: "highL",   x1: 120,  x2: 460,  y: 260 },
    { id: "highR",   x1: 1040, x2: 1480, y: 260 },
    { id: "top",     x1: 520,  x2: 1020, y: 140 }, // the goal ledge
  ];
  const ladders = [
    { x: 200,  yTop: 540, yBottom: 680 }, // ground -> lowL
    { x: 1040, yTop: 540, yBottom: 680 }, // ground -> lowR
    { x: 480,  yTop: 400, yBottom: 540 }, // lowL -> mid
    { x: 1040, yTop: 400, yBottom: 540 }, // lowR -> mid
    { x: 200,  yTop: 260, yBottom: 540 }, // lowL -> highL  (long climb)
    { x: 1080, yTop: 260, yBottom: 540 }, // lowR -> highR
    { x: 560,  yTop: 140, yBottom: 400 }, // mid -> top
  ];
  return { platforms, ladders, width: 1600, height: 720 };
}

// ----------------------------------------------------------------------------
//  NAV-GRAPH BUILDER
//  Nodes are placed where movement decisions happen:
//   - each ladder's top and bottom (you mount/dismount here)
//   - platform endpoints (you can drop off an edge here)
//  Edges connect nodes by the MOVE an enemy would make:
//   - WALK   between two nodes on the same platform
//   - CLIMB  between a ladder's bottom and top node (bidirectional)
//   - DROP   from a platform-edge node down onto a platform below it
// ----------------------------------------------------------------------------
const SNAP = 8; // px tolerance for "a ladder meets a platform here"

function platformAtY(level, x, y) {
  // find a platform whose span contains x and whose height ~= y
  return level.platforms.find(p => x >= p.x1 - SNAP && x <= p.x2 + SNAP && Math.abs(p.y - y) <= SNAP);
}

function buildNavGraph(level) {
  const nodes = [];
  const addNode = (x, y, plat, kind) => {
    let n = nodes.find(n => Math.abs(n.x - x) < SNAP && Math.abs(n.y - y) < SNAP && n.plat === plat);
    if (!n) { n = { id: nodes.length, x, y, plat, kind, edges: [] }; nodes.push(n); }
    else if (kind && !n.kind) n.kind = kind;
    return n;
  };

  // 1) ladder mount/dismount nodes (sit ON the platform at each end)
  for (const L of level.ladders) {
    const topPlat = platformAtY(level, L.x, L.yTop);
    const botPlat = platformAtY(level, L.x, L.yBottom);
    if (!topPlat || !botPlat) continue; // a ladder that doesn't meet platforms is a bug we want to surface
    const top = addNode(L.x, L.yTop, topPlat.id, "ladder");
    const bot = addNode(L.x, L.yBottom, botPlat.id, "ladder");
    // CLIMB edge, bidirectional. cost ~ vertical distance.
    const cost = (L.yBottom - L.yTop) / 40;
    top.edges.push({ to: bot.id, move: "climb", cost });
    bot.edges.push({ to: top.id, move: "climb", cost });
    L._top = top.id; L._bot = bot.id;
  }

  // 2) platform-endpoint nodes (drop-off points)
  for (const p of level.platforms) {
    addNode(p.x1, p.y, p.id, "edge");
    addNode(p.x2, p.y, p.id, "edge");
  }

  // 3) DROP landing nodes created FIRST (edges recorded, attached later) so the
  //    walk pass stitches landings into their platforms too.
  const drops = [];
  for (const n of nodes.slice()) {
    if (n.kind !== "edge") continue;
    let best = null;
    for (const p of level.platforms) {
      if (p.y <= n.y + SNAP) continue;
      if (n.x < p.x1 - SNAP || n.x > p.x2 + SNAP) continue;
      if (!best || p.y < best.y) best = p;
    }
    if (best) {
      const landing = addNode(clampX(n.x, best), best.y, best.id, "land");
      drops.push({ from: n.id, to: landing.id, cost: (best.y - n.y) / 50 + 1 });
    }
  }

  // 4) WALK edges over the COMPLETE node set
  for (const p of level.platforms) {
    const on = nodes.filter(n => n.plat === p.id).sort((a, b) => a.x - b.x);
    for (let i = 0; i < on.length - 1; i++) {
      const a = on[i], b = on[i + 1];
      if (a.id === b.id) continue;
      const cost = Math.abs(b.x - a.x) / 60 + 0.5;
      a.edges.push({ to: b.id, move: "walk", cost });
      b.edges.push({ to: a.id, move: "walk", cost });
    }
  }

  // 5) attach the recorded one-way DROP edges
  for (const d of drops) nodes[d.from].edges.push({ to: d.to, move: "drop", cost: d.cost });

  return nodes;
}
function clampX(x, p) { return Math.max(p.x1, Math.min(p.x2, x)); }

// ----------------------------------------------------------------------------
//  A* over the nav-graph
// ----------------------------------------------------------------------------
function nearestNode(nodes, x, y) {
  let best = null, bd = Infinity;
  for (const n of nodes) {
    const d = (n.x - x) ** 2 + (n.y - y) ** 2;
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
function findPath(nodes, startId, goalId) {
  const goal = nodes[goalId];
  const h = (n) => Math.abs(n.x - goal.x) / 60 + Math.abs(n.y - goal.y) / 40;
  const open = new Set([startId]);
  const came = {}, g = { [startId]: 0 };
  const f = { [startId]: h(nodes[startId]) };
  while (open.size) {
    let cur = null, cf = Infinity;
    for (const id of open) if ((f[id] ?? Infinity) < cf) { cf = f[id]; cur = id; }
    if (cur === goalId) {
      const path = [cur];
      while (came[cur] !== undefined) { cur = came[cur]; path.unshift(cur); }
      return path;
    }
    open.delete(cur);
    for (const e of nodes[cur].edges) {
      const t = g[cur] + e.cost;
      if (t < (g[e.to] ?? Infinity)) {
        came[e.to] = cur; g[e.to] = t; f[e.to] = t + h(nodes[e.to]);
        open.add(e.to);
      }
    }
  }
  return null; // unreachable
}

// =================== TESTS ===================
let pass = 0, fail = 0;
const check = (n, c) => c ? (pass++, console.log("  ok  " + n)) : (fail++, console.log("FAIL  " + n));

const level = buildLevel();
const nodes = buildNavGraph(level);

// --- graph integrity ---
(() => {
  check("nav-graph built some nodes", nodes.length > 8);
  check("every ladder connects two real platforms", level.ladders.every(L => L._top !== undefined && L._bot !== undefined));
  check("no node has a dangling edge (all targets exist)", nodes.every(n => n.edges.every(e => nodes[e.to] !== undefined)));
  const climbers = nodes.filter(n => n.edges.some(e => e.move === "climb")).length;
  check("ladders produced climb edges", climbers >= level.ladders.length);
  const droppers = nodes.filter(n => n.edges.some(e => e.move === "drop")).length;
  check("platform edges produced drop edges", droppers > 0);
})();

// --- THE BIG ONE: reachability. From the ground, can an enemy reach every
//     platform in the level? (Climbing is bidirectional; drops are one-way,
//     so we check reachability FROM a ground spawn TO everywhere.) ---
(() => {
  const spawn = nearestNode(nodes, 60, 680);   // bottom-left, on the ground
  const perPlatformReachable = {};
  for (const p of level.platforms) {
    // pick any node on that platform as a representative goal
    const goalNode = nodes.find(n => n.plat === p.id);
    const path = findPath(nodes, spawn.id, goalNode.id);
    perPlatformReachable[p.id] = !!path;
  }
  const unreachable = Object.entries(perPlatformReachable).filter(([, ok]) => !ok).map(([id]) => id);
  check("an enemy on the ground can reach EVERY platform", unreachable.length === 0);
  if (unreachable.length) console.log("       unreachable platforms: " + unreachable.join(", "));
})();

// --- a concrete chase: enemy bottom-left, player on the top goal ledge ---
(() => {
  const enemy = nearestNode(nodes, 60, 680);
  const player = nearestNode(nodes, 770, 140); // on "top"
  const path = findPath(nodes, enemy.id, player.id);
  check("enemy can path from ground to the top goal ledge", !!path);
  if (path) {
    // reconstruct the move sequence for a human-readable trace
    const moves = [];
    for (let i = 0; i < path.length - 1; i++) {
      const e = nodes[path[i]].edges.find(e => e.to === path[i + 1]);
      moves.push(e.move);
    }
    const climbs = moves.filter(m => m === "climb").length;
    check("that route actually uses ladders (climbs > 1)", climbs > 1);
    console.log("       chase route: " + moves.join(" -> "));
  }
})();

// --- pathing is symmetric enough: player can also be chased downward ---
(() => {
  const enemy = nearestNode(nodes, 300, 260);  // up on highL
  const player = nearestNode(nodes, 1400, 680); // far bottom-right
  const path = findPath(nodes, enemy.id, player.id);
  check("enemy high on the left can reach player far bottom-right", !!path);
})();

console.log(`\n${pass} passed, ${fail} failed`);
if (typeof module !== "undefined") module.exports = { buildLevel, buildNavGraph, findPath, nearestNode };
process.exit(fail ? 1 : 0);
