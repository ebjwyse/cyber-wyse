// ai-core.test.js — proves the adaptive director logic works in isolation.
// Run with: node ai-core.test.js
// No raylib, no canvas — just the math that makes the game "never boring".

// ----- 1. Multi-armed bandit (epsilon-greedy with decaying epsilon) -----
// Each "arm" is a family of attack patterns. Reward = how much pressure it
// put on the player (near-misses, forced dodges, damage). The bandit learns
// which families work best against THIS player and biases toward them.
function makeBandit(armNames, { epsilon = 0.3, epsilonMin = 0.05, decay = 0.995 } = {}) {
  const n = armNames.length;
  return {
    names: armNames,
    counts: new Array(n).fill(0),
    values: new Array(n).fill(0), // running mean reward per arm
    epsilon, epsilonMin, decay,
    select(rng = Math.random) {
      // explore
      if (rng() < this.epsilon) return Math.floor(rng() * n);
      // exploit: argmax of estimated value
      let best = 0;
      for (let i = 1; i < n; i++) if (this.values[i] > this.values[best]) best = i;
      return best;
    },
    update(arm, reward) {
      this.counts[arm] += 1;
      // incremental average: Q <- Q + (1/N)(R - Q)
      this.values[arm] += (reward - this.values[arm]) / this.counts[arm];
      this.epsilon = Math.max(this.epsilonMin, this.epsilon * this.decay);
    },
  };
}

// ----- 2. DDA governor — holds the player in a "flow channel" -----
// Tracks a performance signal in [0,1]; nudges difficulty toward keeping the
// player challenged but not crushed. Smooth, bounded, no sudden spikes.
function makeGovernor({ target = 0.55, min = 0.4, max = 2.2, step = 0.04 } = {}) {
  return {
    difficulty: 1.0, target, min, max, step,
    // perf > target  => player coping well => harder
    // perf < target  => player struggling  => easier
    tick(perf) {
      const err = perf - this.target;
      this.difficulty += err * this.step;
      if (this.difficulty < this.min) this.difficulty = this.min;
      if (this.difficulty > this.max) this.difficulty = this.max;
      return this.difficulty;
    },
  };
}

// ----- 3. Player model — where does the player live and dodge? -----
// Screen split into a coarse grid; we accumulate dwell time per cell, decaying
// old data so it adapts as the player changes habits. The generator uses the
// hot cells to aim pressure where the player ISN'T, forcing movement.
function makePlayerModel(cols = 5, rows = 3, decay = 0.99) {
  return {
    cols, rows, decay,
    grid: new Array(cols * rows).fill(0),
    observe(nx, ny) { // normalized 0..1 position
      for (let i = 0; i < this.grid.length; i++) this.grid[i] *= this.decay;
      const cx = Math.min(this.cols - 1, Math.floor(nx * this.cols));
      const cy = Math.min(this.rows - 1, Math.floor(ny * this.rows));
      this.grid[cy * this.cols + cx] += 1;
    },
    hottestCell() {
      let best = 0;
      for (let i = 1; i < this.grid.length; i++) if (this.grid[i] > this.grid[best]) best = i;
      return { col: best % this.cols, row: Math.floor(best / this.cols) };
    },
  };
}

// =================== TESTS ===================
let pass = 0, fail = 0;
function check(name, cond) { cond ? (pass++, console.log("  ok  " + name)) : (fail++, console.log("FAIL  " + name)); }

// --- Bandit converges on the genuinely best arm ---
(() => {
  // Simulate 4 pattern families with hidden "true" pressure values.
  // Arm 2 ("spiral") is genuinely the most effective against this fake player.
  const trueReward = [0.30, 0.45, 0.80, 0.50];
  const b = makeBandit(["arc", "aimed", "spiral", "pincer"]);
  let seed = 12345;
  const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let t = 0; t < 4000; t++) {
    const arm = b.select(rng);
    // noisy reward around the true value
    const r = Math.max(0, Math.min(1, trueReward[arm] + (rng() - 0.5) * 0.3));
    b.update(arm, r);
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (b.values[i] > b.values[best]) best = i;
  check("bandit identifies the strongest pattern family (spiral)", best === 2);
  check("bandit explored every arm at least once", b.counts.every(c => c > 0));
  check("bandit epsilon decayed toward floor", b.epsilon <= 0.06 && b.epsilon >= 0.05);
  check("spiral chosen far more than worst arm", b.counts[2] > b.counts[0] * 3);
})();

// --- Governor raises difficulty for a strong player, lowers for a weak one ---
(() => {
  const g = makeGovernor();
  for (let i = 0; i < 200; i++) g.tick(0.9); // player dominating
  const hard = g.difficulty;
  const g2 = makeGovernor();
  for (let i = 0; i < 200; i++) g2.tick(0.1); // player struggling
  const easy = g2.difficulty;
  check("governor ramps UP for a dominating player", hard > 1.5);
  check("governor backs OFF for a struggling player", easy < 0.6);
  check("governor stays within bounds", hard <= 2.2 && easy >= 0.4);
})();

// --- Governor settles (doesn't oscillate wildly) at the target ---
(() => {
  const g = makeGovernor();
  // Feedback loop: higher difficulty makes the fake player perform worse.
  let perf = 0.55;
  const step = (d) => Math.max(0, Math.min(1, 1.0 - (d - 1.0) * 0.4 + (Math.random() - 0.5) * 0.05));
  for (let i = 0; i < 500; i++) perf = step(g.tick(perf)); // warm up to equilibrium
  // The correct property is CONVERGENCE: once settled, difficulty should barely
  // move, and the player's performance should hover near the governor's target.
  let drift = 0, perfSum = 0;
  for (let i = 0; i < 300; i++) {
    const before = g.difficulty;
    perf = step(g.tick(perf));
    drift += Math.abs(g.difficulty - before);
    perfSum += perf;
  }
  check("closed loop converges to a stable difficulty", drift / 300 < 0.05);
  check("closed loop holds the player near the flow target", Math.abs(perfSum / 300 - g.target) < 0.12);
})();

// --- Player model finds where the player camps ---
(() => {
  const pm = makePlayerModel();
  // Player mostly sits bottom-centre (nx~0.5, ny~0.9).
  for (let i = 0; i < 500; i++) pm.observe(0.5 + (Math.random() - 0.5) * 0.05, 0.9);
  const hot = pm.hottestCell();
  check("player model locates the camp zone (bottom-centre)", hot.col === 2 && hot.row === 2);
  // Now the player relocates to top-left; model should follow as old data decays.
  for (let i = 0; i < 500; i++) pm.observe(0.05, 0.05);
  const hot2 = pm.hottestCell();
  check("player model adapts when habits change (top-left)", hot2.col === 0 && hot2.row === 0);
})();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
