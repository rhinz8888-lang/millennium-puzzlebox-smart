// Millennium Puzzlebox (Smart CPU)
// Overrides the base game's Millennium Puzzlebox relic behavior: when the
// CPU is playing your duel (player 0), it
//   1. prioritizes Special Summons over Normal Summons / passing, and
//   2. when it does Normal Summon, prefers combo starters (search, draw,
//      Special Summon enablers, Tuners with a partner in hand, ...).
// Only the Puzzlebox decisions of player 0 are touched; the opponent CPU
// (player 1) is unchanged. Edit SMART below to tune the behavior.

// ---- Easy-edit settings -------------------------------------------------
const SMART = {
  enabled: true,
  specialSummonFirst: true,   // use a Special Summon whenever one is offered
  specialBeforeActivate: false, // false: still activate a Spell first if the CPU chose one
  comboNormalSummon: true,    // re-pick which monster to Normal Summon by combo score
  activateFirstScore: 200,    // activate a search/combo Spell first when it scores at least this
  activateEmptyScore: 200,    // same threshold when you control no monsters and the opponent does
  activateTributeScore: 100,  // lower bar when the CPU is about to Tribute Summon: play the Spell instead
  normalOverSetScore: 180,    // switch Set/pass -> Normal Summon when the best Normal Summon scores at least this
  setTrapScore: 100,          // Set a Trap from hand instead of passing/ending when its set score (combo + trap/battle bonuses) reaches this
  fusionPreferHand: true,     // Fusion/material picks: use same-name copies from hand before field/GY
  linkMaterialPreferMainDeck: true, // material picks: don't spend Fusion/Synchro/Xyz/Link monsters when a Main Deck monster on the field can do instead
  extraDeckMinScore: 400,     // Link/Xyz/Synchro/Fusion only when its adjusted score reaches this...
  extraDeckAtkJump: 600,      // ...or its ATK beats your strongest monster by at least this (lethal always counts)
  linkPenaltyPerRating: 150,  // Link Summons consume materials: subtract this per extra Link Rating from their score
  synchroXyzBonus: 75,        // Synchro/Xyz Summons get this score bonus (setup already invested)
  tributePenalty: 10000,      // subtract this per Tribute required from a Normal Summon's score: non-Tribute > 1-Tribute > 2-Tribute
  battleDefenseAttack: true,  // attack a lone Defense Position monster instead of going to Main Phase 2 / ending the turn
  specialScoreBonus: 0,       // flat bonus in combo scoring for Special Summons
  debug: false,               // true: toast whenever an override fires (diagnostics)
  logState: true,             // true: record game-state log (prompt + decisions) for debugging stuck prompts
  logDownloadOnStuck: true,   // true: download puzzlebox-smart-log.txt when the stuck-prompt guard fires
};
// -------------------------------------------------------------------------

const SMART_ENABLED_KEY = 'millennium-puzzlebox-smart-enabled';
let SMART_ENABLED = SMART.enabled;
let smartToggleObserver = null;
try {
  const saved = localStorage.getItem(SMART_ENABLED_KEY);
  if (saved === 'true' || saved === 'false') SMART_ENABLED = saved === 'true';
} catch {}

const PUZZLEBOX = 'cursed_millennium_puzzlebox';
const MOD_VERSION = '1.39'; // keep in sync with mod.json
const duelStrategies = new WeakMap();

// ---- Game-state diagnostic log -------------------------------------------
// Ring buffer (max 400 lines) of one JSON line per Puzzlebox auto() call:
// prompt, selectable cards, snapshot zones/LP, the vanilla decision, any
// smart override, the final decision actually returned, and the stuck-loop
// counter. Flushed to localStorage key 'millennium-puzzlebox-smart-log'
// every 10 entries and immediately when a stuck prompt is detected (which
// also downloads puzzlebox-smart-log.txt). In the browser console:
// __puzzleboxSmart.download() re-downloads it at any time.
export const smartLog = [];
export function flushSmartLog() {
  try { localStorage.setItem('millennium-puzzlebox-smart-log', smartLog.join('\n')); } catch {}
}
export function downloadSmartLog() {
  flushSmartLog();
  try {
    const url = URL.createObjectURL(new Blob([smartLog.join('\n')], {type: 'text/plain'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'puzzlebox-smart-log.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch { return false; }
}
export function logSmart(entry) {
  if (!SMART.logState) return;
  try {
    smartLog.push(JSON.stringify({t: new Date().toISOString(), ...entry}));
    if (smartLog.length > 400) smartLog.shift();
    if (smartLog.length % 10 === 0) flushSmartLog();
  } catch {}
}
export function summarizeSnap(snap) {
  if (!snap) return null;
  const side = p => {
    const s = snap.players?.[p] || {};
    const codes = list => (list || []).filter(Boolean).map(c => c.code);
    return {
      hand: codes(s.hand),
      mons: (s.monsters || []).map(c => c ? [c.code, c.position] : null),
      spells: codes(s.spells),
      grave: codes(s.grave).slice(0, 20),
      banished: codes(s.banished).slice(0, 20),
      deck: s.deck,
    };
  };
  return {turn: snap.turn, phase: snap.phase, lp: snap.lp, p0: side(0), p1: side(1), finished: snap.finished};
}
// Last lines of the log as escaped HTML for api.dialog (screenshot-readable,
// unlike the WebView download which may be dropped silently).
export function formatLogForDialog(lines, maxLines = 25, maxChars = 3500) {
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tail = (Array.isArray(lines) ? lines : []).slice(-maxLines).map(esc);
  let text = tail.join('\n');
  if (text.length > maxChars) text = '…(truncated)\n' + text.slice(-maxChars);
  return `<pre style="white-space:pre-wrap;word-break:break-all;font-size:11px;max-height:60vh;overflow:auto">${text}</pre>`;
}
export function summarizePrompt(m, promptSelects, choices) {
  return {
    type: m?.type, player: m?.player, code: m?.code, hint: m?.hint, min: m?.min, max: m?.max,
    selects: (promptSelects || []).slice(0, 20).map(c => ({code: c?.code, loc: c?.location, seq: c?.sequence, ctrl: c?.controller})),
    summons: (m?.summons || []).map(c => c?.code),
    specials: (m?.special_summons || []).map(c => c?.code),
    monsterSets: (m?.monster_sets || []).map(c => c?.code),
    activates: (m?.activates || []).map(c => c?.code),
    choices: (choices || []).slice(0, 40).map(e => ({label: String(e?.label || '').slice(0, 60), response: e?.response, code: e?.code})),
  };
}

const descOf = (cardData, code) => String(cardData?.get(Number(code))?.desc || '').toLowerCase();
const atkOf = (cardData, code) => Number(cardData?.get(Number(code))?.atk || 0);
const levelOf = (cardData, code) => Number(cardData?.get(Number(code))?.level || 0);
const typeOf = (cardData, code) => String(cardData?.get(Number(code))?.type || '');

// How good is summoning this monster right now (higher = more combo value)?
export function comboScore(code, cardData, handCodes = []) {
  const card = cardData?.get(Number(code));
  if (!card) return 0;
  const d = String(card.desc || '').toLowerCase();
  let score = 0;
  if (/add 1 .* from your deck to your hand|search your deck/.test(d)) score += 300;
  if (/special summon/.test(d)) score += 200;
  if (/draw \d|draw a card|draw cards/.test(d)) score += 120;
  if (/ritual spell|fusion summon|synchro summon|xyz summon/.test(d)) score += 80;
  if (/destroy|banish|return .* to (your )?hand|bounce/.test(d)) score += 60;
  if (/send .* (from your deck|to the graveyard)/.test(d)) score += 50;
  if (/normal or special summoned|if this card is normal summoned|when this card is normal summoned/.test(d)) score += 70;
  if (/tuner/i.test(typeOf(cardData, code))) {
    const lvl = levelOf(cardData, code);
    // Tuner + a partner in hand reaching a Synchro Level (5-12) is a combo.
    if (handCodes.some(c => { const t = lvl + levelOf(cardData, c); return t >= 5 && t <= 12; })) score += 150;
  }
  // Enabler: summoning this unlocks a free Special Summon in hand whose
  // condition it satisfies (e.g. a Level 5+ "Harpie" for Harpie Oracle, or a
  // WIND/EARTH monster for Harpie Lady - Elegant Egotist). Summon the
  // enabler first so the free Special Summon is available this same turn.
  const self = cardData?.get(Number(code));
  if (self) {
    const selfName = String(self.name || '');
    for (const hc of handCodes) {
      if (Number(hc) === Number(code)) continue;
      const hd = descOf(cardData, hc);
      const lvlMatch = hd.match(/control a level (\d+) or higher "([^"]+)"/);
      if (lvlMatch && levelOf(cardData, code) >= Number(lvlMatch[1])
        && selfName.toLowerCase().includes(lvlMatch[2].toLowerCase())) { score += 400; break; }
      const attrMatch = hd.match(/control an? (wind|earth|fire|water|light|dark)(?: or (wind|earth|fire|water|light|dark))? monster/);
      if (attrMatch && [attrMatch[1], attrMatch[2]].filter(Boolean).includes(String(self.attribute || '').toLowerCase())) { score += 400; break; }
      const namedMatch = hd.match(/control a "([^"]+)"/);
      if (namedMatch && selfName === namedMatch[1]) { score += 400; break; }
    }
  }
  score += Math.min(200, Math.max(0, atkOf(cardData, code)) / 15);
  return score;
}

// Build a compact, run-specific plan at the start of each duel. The engine
// supplies the current Main and Extra Deck lists, so cards acquired during a
// run are included automatically on the next duel. We only keep aggregate
// counts and synergy weights; deck order is neither stored nor inspected.
export function buildDeckStrategy(duel, mainIds = [], extraIds = []) {
  const ids = list => (Array.isArray(list) ? list : []).map(x => Number(x?.code ?? x?.id ?? x)).filter(Number.isFinite);
  const counts = list => {
    const out = new Map();
    for (const id of list) out.set(id, (out.get(id) || 0) + 1);
    return out;
  };
  const deck = counts(ids(mainIds)), targets = counts(ids(extraIds));
  const weights = new Map(), families = new Map(), ranks = new Set(), synchros = new Set();
  const data = id => duel?.data?.[id] || {};
  const sets = id => Array.from(data(id).setcodes || [], n => Number(n) & 4095).filter(Boolean);
  const mainBodies = [];
  const scales = [];
  let spells = 0, traps = 0, ritualSpells = 0, ritualMonsters = 0, fusionTargets = 0, linkTargets = 0;
  for (const [id, count] of deck) {
    const c = data(id), type = Number(c.type || 0);
    for (const family of sets(id)) families.set(family, (families.get(family) || 0) + count);
    if (type & 2) spells += count;
    if (type & 4) traps += count;
    if ((type & 130) === 130) ritualSpells += count;
    if ((type & 129) === 129) ritualMonsters += count;
    if (type & 1) mainBodies.push(id);
    if (type & 0x1000000) scales.push({id, scale: Number(c.lscale ?? 0), level: Number(c.level || 0)});
  }
  for (const id of targets.keys()) {
    const c = data(id), type = Number(c.type || 0);
    if (type & 0x800000) ranks.add(Number(c.level || 0));
    if (type & 8192) synchros.add(Number(c.level || 0));
    if (type & 64) fusionTargets++;
    if (type & 0x4000000) linkTargets++;
  }
  const low = scales.length ? Math.min(...scales.map(x => x.scale)) : Infinity;
  const high = scales.length ? Math.max(...scales.map(x => x.scale)) : -Infinity;
  const reserve = high - low > 1;
  const fitsScale = id => Number(data(id).level || 0) > low && Number(data(id).level || 0) < high;
  const pendulumReady = reserve && mainBodies.some(fitsScale);
  for (const [id, count] of deck) {
    const c = data(id), type = Number(c.type || 0), familiesForCard = sets(id);
    let score = Math.min(120, 20 * Math.max(0, ...familiesForCard.map(k => (families.get(k) || 0) - count)));
    if (type & 1) {
      let partners = 0;
      for (const other of mainBodies) {
        const o = data(other), level = Number(c.level || 0), otherLevel = Number(o.level || 0);
        if (otherLevel <= 4 && !(Number(o.type || 0) & 128)
          && ((level === otherLevel && ranks.has(level))
            || (!!((type ^ Number(o.type || 0)) & 4096) && synchros.has(level + otherLevel)))) {
          partners += (deck.get(other) || 0) - Number(other === id);
        }
      }
      score += Math.min(280, partners * 40);
      if (linkTargets && Number(c.level || 0) <= 4) score += 35;
      if (pendulumReady && fitsScale(id)) score += 65;
    }
    if (pendulumReady && (type & 0x1000000) && (Number(c.lscale ?? 0) === low || Number(c.lscale ?? 0) === high)) score += 140;
    if ((type & 128) && ritualSpells && ritualMonsters) score += 140;
    if (id === 24094653 && fusionTargets) score += 120;
    if (traps > spells && (type & 4)) score += 35;
    weights.set(id, score);
  }
  const griffohSetTargets = [...deck].reduce((total, [id, count]) => {
    const c = data(id);
    const type = Number(c.type || 0);
    return total + (((type & 0x10000) || (type & 4))
      && /light and darkness ritual/i.test(String(c.desc || '')) ? count : 0);
  }, 0);
  return {deck, targets, weights, scaleCodes: new Set(scales.map(x => x.id)), reserve, pendulumReady, low, high, mainBodies, griffohSetTargets};
}

// Anti-loop fallback: if the engine re-asks the exact same prompt with the
// exact same decision (e.g. a discard pick it keeps rejecting), return a
// different legal-looking pick so the duel advances instead of repeating.
export function stuckAlternative(decision, promptSelects, choices) {
  if (!decision) return null;
  const selects = Array.isArray(promptSelects) ? promptSelects : [];
  const key = Array.isArray(decision.indicies) ? 'indicies' : Array.isArray(decision.indices) ? 'indices' : null;
  if (key && selects.length > decision[key].length) {
    const taken = new Set(decision[key]);
    const result = decision[key].map(i => {
      let n = (Number(i) + 1) % selects.length;
      while (taken.has(n)) n = (n + 1) % selects.length;
      taken.add(n);
      return n;
    });
    return {...decision, [key]: result};
  }
  if (Number.isInteger(decision.index) && selects.length > 1) {
    return {...decision, index: (decision.index + 1) % selects.length};
  }
  if (Array.isArray(choices) && choices.length > 1) {
    const cur = JSON.stringify(decision);
    const alt = choices.find(e => e.response && JSON.stringify(e.response) !== cur);
    if (alt) return {...alt.response};
  }
  return null;
}

// Decide whether to override the CPU's answer. Returns a response object
// ({type, action, index}) or null to keep the original decision.
const LOC_HAND = 2; // LOCATION_HAND in duel prompts
const LOC_MZONE = 4; // LOCATION_MZONE in duel prompts

// Material picks (e.g. Fusion/Link Summon):
//  1. swap a selected field/GY copy for a same-name copy in hand, and
//  2. swap a selected Extra Deck monster (Fusion/Synchro/Xyz/Link) on the
//     field for an unselected Main Deck monster on the field with the same
//     Link Rating contribution and Tuner status (weakest first) — so Link
//     Summons don't mindlessly consume your Fusion/Synchro monsters.
// Same-name hand swaps keep the group legal by construction; rule 2 keeps
// the material count/rating identical, which is what Link Summons check.
export function preferHandMaterials(decision, promptSelects, cardData = new Map()) {
  if (!SMART_ENABLED || !Array.isArray(promptSelects) || !promptSelects.length) return null;
  const isExtraType = c => /link|xyz|synchro|fusion/i.test(typeOf(cardData, c?.code));
  const isTuner = c => /tuner/i.test(typeOf(cardData, c?.code));
  const ratingOf = c => /link/i.test(typeOf(cardData, c?.code)) ? Math.max(1, levelOf(cardData, c.code)) : 1;
  const mainDeckAlt = (sel, taken) => {
    let best = -1, bestAtk = Infinity;
    promptSelects.forEach((c, i) => {
      if (taken.has(i) || !c || c.location !== LOC_MZONE || isExtraType(c)) return;
      if (ratingOf(c) !== ratingOf(sel) || isTuner(c) !== isTuner(sel)) return;
      const atk = atkOf(cardData, c.code);
      if (atk < bestAtk) { best = i; bestAtk = atk; }
    });
    return best;
  };

  if (SMART.fusionPreferHand) {
    const key = Array.isArray(decision?.indicies) ? 'indicies' : Array.isArray(decision?.indices) ? 'indices' : null;
    if (key) {
      const chosen = new Set(decision[key]);
      const result = [...decision[key]];
      let changed = false;
      result.forEach((selIdx, pos) => {
        const sel = promptSelects[selIdx];
        if (!sel) return;
        if (sel.location !== undefined && sel.location !== LOC_HAND) {
          const alt = promptSelects.findIndex((c, i) => !chosen.has(i) && i !== selIdx && c.code === sel.code && c.location === LOC_HAND);
          if (alt >= 0) { chosen.delete(selIdx); chosen.add(alt); result[pos] = alt; changed = true; return; }
        }
        if (SMART.linkMaterialPreferMainDeck && sel.location === LOC_MZONE && sel.controller !== 1 && isExtraType(sel)) {
          const alt = mainDeckAlt(sel, chosen);
          if (alt >= 0) { chosen.delete(selIdx); chosen.add(alt); result[pos] = alt; changed = true; }
        }
      });
      if (changed) return {...decision, [key]: result};
    }
  }

  // Single-pick material prompts (one material at a time). Restricted to
  // own-card candidate pools, which is what material selections look like.
  if (SMART.linkMaterialPreferMainDeck && Number.isInteger(decision?.index)
    && promptSelects.every(c => c.controller === undefined || c.controller === 0)) {
    const sel = promptSelects[decision.index];
    if (sel && sel.location === LOC_MZONE && isExtraType(sel)) {
      const alt = mainDeckAlt(sel, new Set([decision.index]));
      if (alt >= 0) return {...decision, index: alt};
    }
  }
  return null;
}

const LOC_SZONE = 8; // LOCATION_SZONE in duel prompts

// Value of a card being destroyed (float/search effects on destruction).
export function floatScore(code, cardData) {
  const d = descOf(cardData, code);
  if (!/destroyed by/.test(d)) return 0;
  let s = 100;
  if (/add 1 .* from your deck|search|special summon/.test(d)) s += 300;
  return s;
}

// Forced self-destroy picks (e.g. Harpies' Hunting Ground must destroy 1 of
// your Spells): choose the Spell/Trap with the best destruction float
// (e.g. Harpie Lady Elegance searches when destroyed) instead of wasting a
// dead card. Only applies when every selected card is your own Spell/Trap.
export function preferFloaterDestroy(decision, promptSelects, cardData) {
  if (!SMART_ENABLED || !Array.isArray(promptSelects) || !promptSelects.length) return null;
  const key = Array.isArray(decision?.indicies) ? 'indicies' : Array.isArray(decision?.indices) ? 'indices' : null;
  if (!key || !decision[key].length) return null;
  const ownSz = c => c && c.location === LOC_SZONE && c.controller !== 1;
  if (!decision[key].every(i => ownSz(promptSelects[i]))) return null;
  const taken = new Set(decision[key]);
  const result = [...decision[key]];
  let changed = false;
  for (;;) {
    let worstPos = -1, worstScore = Infinity;
    result.forEach((idx, pos) => {
      const s = floatScore(promptSelects[idx].code, cardData);
      if (s < worstScore) { worstScore = s; worstPos = pos; }
    });
    let bestIdx = -1, bestScore = worstScore;
    promptSelects.forEach((c, i) => {
      if (taken.has(i) || !ownSz(c)) return;
      const s = floatScore(c.code, cardData);
      if (s > bestScore) { bestScore = s; bestIdx = i; }
    });
    if (bestIdx < 0) break;
    taken.delete(result[worstPos]); taken.add(bestIdx); result[worstPos] = bestIdx; changed = true;
  }
  return changed ? {...decision, [key]: result} : null;
}

export function smartDecision(decision, choices, cardData, handCodes = [], field = {own: 0, enemy: 0}, promptSelects = [], plan = null, effectCode = 0) {
  if (!SMART_ENABLED) return null;
  const combo = code => comboScore(code, cardData, handCodes) + Number(plan?.weights?.get(Number(code)) || 0);
  const effectText = descOf(cardData, effectCode);
  const removalTarget = /destroy|banish|return|send/.test(effectText) && /monster|spell|trap|card/.test(effectText);
  // When an effect asks for a card from the hand to be discarded, prefer a
  // card whose Graveyard trigger turns that cost into value (e.g. Skull
  // Archfiend of Chaos searches a Ritual Spell/Monster when sent to the GY).
  const isDiscardCost = /discard(?:ing)?\s+(?:1|one|a)\s+card/.test(effectText);
  const discardValue = code => {
    const d = descOf(cardData, code);
    let score = 0;
    if (/if this card is sent to the graveyard|when this card is sent to the graveyard/.test(d)) score += 600;
    else if (/if this card is discarded|when this card is discarded/.test(d)) score += 450;
    if (/add 1 .{0,100} from your deck to your hand|search your deck/.test(d)) score += 240;
    if (/send 1 .{0,100} from your deck to the graveyard/.test(d)) score += 160;
    if (/special summon/.test(d)) score += 120;
    return score;
  };
  if (isDiscardCost && promptSelects.length) {
    const handOptions = promptSelects.map((card, index) => ({card, index}))
      .filter(({card}) => card?.location === LOC_HAND && card.controller !== 1);
    if (handOptions.length > 1) {
      const best = handOptions.reduce((a, b) => discardValue(b.card.code) > discardValue(a.card.code) ? b : a);
      if (Number.isInteger(decision?.index)) {
        const current = handOptions.find(option => option.index === decision.index);
        if (current && discardValue(best.card.code) > discardValue(current.card.code))
          return {...decision, index: best.index};
      }
      const key = Array.isArray(decision?.indicies) ? 'indicies' : Array.isArray(decision?.indices) ? 'indices' : null;
      if (key && decision[key].length) {
        const chosen = new Set(decision[key]);
        const result = [...decision[key]];
        let changed = false;
        for (let pos = 0; pos < result.length; pos++) {
          const current = promptSelects[result[pos]];
          if (!current || current.location !== LOC_HAND || current.controller === 1) continue;
          if (discardValue(best.card.code) <= discardValue(current.code)) continue;
          if (chosen.has(best.index)) continue;
          chosen.delete(result[pos]); chosen.add(best.index); result[pos] = best.index; changed = true;
          break;
        }
        if (changed) return {...decision, [key]: result};
      }
    }
  }
  if (removalTarget && Number.isInteger(decision?.index) && promptSelects.length > 1) {
    const valid = promptSelects.map((c, index) => ({c, index})).filter(({c}) => c?.controller === 1
      && (c.location === LOC_MZONE || c.location === LOC_SZONE));
    const threat = c => {
      const d = descOf(cardData, c.code);
      const faceUp = !!(c.position & 5);
      let score = c.location === LOC_MZONE
        ? (faceUp ? Math.max(atkOf(cardData, c.code), Number(cardData?.get(Number(c.code))?.def || 0)) : 120)
        : (faceUp ? 320 : 140);
      if (faceUp && /negate|destroy|banish|special summon|draw|cannot attack|cannot activate|each turn/.test(d)) score += 360;
      if (/destroyed|sent to the graveyard/.test(d) && /if this card|when this card|when .* is/.test(d)) score -= 320;
      return score;
    };
    if (valid.length > 1) {
      const current = valid.find(x => x.index === decision.index);
      const best = valid.reduce((a, b) => threat(b.c) > threat(a.c) ? b : a);
      if (current && best.index !== current.index && threat(best.c) >= threat(current.c) + 120)
        return {...decision, index: best.index};
    }
  }
  const setupBonus = code => {
    if (!plan?.targets?.size) return 0;
    const level = levelOf(cardData, code), tuner = /tuner/i.test(typeOf(cardData, code));
    let bonus = 0;
    for (const boardCode of field.ownCodes || []) {
      const boardLevel = levelOf(cardData, boardCode), boardTuner = /tuner/i.test(typeOf(cardData, boardCode));
      for (const targetCode of plan.targets.keys()) {
        const targetLevel = levelOf(cardData, targetCode), targetType = typeOf(cardData, targetCode);
        if (/xyz/i.test(targetType) && level > 0 && level === boardLevel && level === targetLevel) bonus = Math.max(bonus, 520);
        if (/synchro/i.test(targetType) && tuner !== boardTuner && level + boardLevel === targetLevel) bonus = Math.max(bonus, 620);
      }
    }
    return bonus;
  };
  const activationScore = code => {
    const d = descOf(cardData, code);
    // Some hand monsters have an optional Quick Effect that Special Summons
    // themselves after revealing a card (for example, Pharaoh's Servant
    // reveals a Spell). If the game offers that activation, its condition is
    // already legal; make this free body a clear priority over pass/weak plays.
    const selfSummonFromHand = /reveal (?:1|one) spell in your hand/.test(d)
      && /special summon this card from your hand/.test(d);
    const setRitualQuickPlay = Number(plan?.griffohSetTargets || 0) > 0
      && /set (?:1|one) quick-play spell or trap/.test(d)
      && /from your deck/.test(d) && /light and darkness ritual/.test(d);
    const prePreparation = String(cardData?.get(Number(code))?.name || '') === 'Pre-Preparation of Rites'
      && /ritual spell/.test(d) && /ritual monster/.test(d);
    const samsaraLotusYubel = String(cardData?.get(Number(code))?.name || '') === 'Samsara D Lotus'
      && /tribute this card[^.]*special summon 1 ["']?yubel["']? monster from your deck/.test(d);
    let score = combo(code) + (selfSummonFromHand ? 520 : 0)
      + (setRitualQuickPlay ? 620 : 0) + (prePreparation ? 900 : 0)
      + (samsaraLotusYubel ? 1100 : 0);
    const monsters = (field.enemyMons || []).filter(Boolean);
    const spells = field.enemySpellCodes || [];
    const removesMonster = /destroy|banish|return/.test(d) && /monster|card/.test(d);
    const removesSpell = /destroy|banish|return/.test(d) && /spell|trap|card/.test(d);
    if (removesMonster) {
      const threat = Math.max(0, ...monsters.map(m => atkOf(cardData, m.code) + (m.position & 1 ? 0 : 120)));
      score += monsters.length ? 220 + Math.min(300, threat / 10) : -180;
    }
    if (removesSpell) score += spells.length ? 260 : -100;
    return score;
  };
  // The hand-material heuristic is for Fusion/Extra Deck material selection.
  // Ritual material legality is card-specific; leave those selections exactly
  // as the engine chose them so a generic same-name swap cannot be rejected.
  const ritualMaterialPrompt = /ritual\s+(?:summon(?:ed)?|spell|monster)/.test(effectText);
  const materialSwap = ritualMaterialPrompt ? null : preferHandMaterials(decision, promptSelects, cardData);
  if (materialSwap) return materialSwap;
  const floaterSwap = preferFloaterDestroy(decision, promptSelects, cardData);
  if (floaterSwap) return floaterSwap;
  // When a Fusion effect is resolving and the Extra Deck choices include
  // Yubel - The Loving Defender Forever, select it even though its printed
  // ATK is 0; its Fusion burn and battle effect make it a high-value target.
  if (/fusion summon/.test(effectText) && Number.isInteger(decision?.index)) {
    const yubelIndex = promptSelects.findIndex(card =>
      String(cardData?.get(Number(card?.code))?.name || '') === 'Yubel - The Loving Defender Forever'
      && /fusion/i.test(typeOf(cardData, card?.code)));
    if (yubelIndex >= 0 && yubelIndex !== decision.index) return {...decision, index: yubelIndex};
  }
  if (!Array.isArray(choices) || !choices.length) return null;
  const label = e => String(e?.label || '');
  const nameOf = code => String(cardData?.get(Number(code))?.name || '');
  // Yubel - The Loving Defender Forever has 0 printed ATK, so the vanilla
  // position heuristic often leaves it in Defense Position. Its battle effect
  // rewards attacking an opposing monster with damage equal to that monster's
  // ATK and banishes it. When the legal position-change choice is available,
  // put this face-up Yubel into Attack Position so it can take that battle.
  if ((field.enemyMons || []).length > 0) {
    const yubel = (field.ownMons || []).find(monster =>
      nameOf(monster?.code) === 'Yubel - The Loving Defender Forever'
      && (Number(monster?.position || 0) & 4) !== 0);
    const attackPosition = yubel && choices.find(entry =>
      label(entry).startsWith('Change position ·')
      && Number(entry.code) === Number(yubel.code));
    if (attackPosition?.response) return {...attackPosition.response};
  }
  // Griffoh's SELECT_OPTION prompt has one mode that Sets a searchable
  // Light and Darkness Ritual Quick-Play Spell/Trap from the Deck. Prefer
  // that mode when offered; the generic CPU can otherwise take the damage
  // shield mode even when no damage is imminent.
  const effectName = String(cardData?.get(Number(effectCode))?.name || '');
  if (/^griffoh$/i.test(effectName) && /light and darkness ritual/.test(effectText)) {
    const setMode = choices.find(e => /set\s+(?:1|one)\s+quick-play\s+spell or trap/.test(label(e).toLowerCase())
      && /light and darkness ritual/.test(label(e).toLowerCase()) && /from your deck/.test(label(e).toLowerCase()));
    if (setMode && Number.isInteger(setMode.response?.index) && setMode.response.index !== decision?.index)
      return {...setMode.response};
    // Never resolve Griffoh's damage-shield mode. If a decline/skip response
    // is still available, use it; otherwise the no-target guard below ensures
    // the CPU never activates Griffoh just to take this mode.
    const damageShield = choices.find(e => /damage you take this turn will become 0/i.test(label(e)));
    if (damageShield && decision?.index === damageShield.response?.index) {
      const decline = choices.find(e => /^(?:do not activate|don't activate|decline|cancel|skip)/i.test(label(e)));
      if (decline?.response) return {...decline.response};
    }
  }
  const specials = choices.filter(e => label(e).startsWith('Special summon'));
  const normals = choices.filter(e => label(e).startsWith('Summon ·'));
  const activates = choices.filter(e => label(e).startsWith('Activate'));
  const chosenEntry = choices.find(e => e.response && decision
    && e.response.type === decision.type && e.response.action === decision.action && e.response.index === decision.index);
  // Tribute Summons rank last: every Tribute required subtracts
  // SMART.tributePenalty, so any non-Tribute Normal Summon beats a
  // 1-Tribute Summon, which beats a 2-Tribute Summon (Level 7+). A Tribute
  // Summon is only picked when no lower-cost Normal Summon is offered.
  const tributeCount = code => { const lvl = levelOf(cardData, code); return lvl >= 7 ? 2 : lvl >= 5 ? 1 : 0; };
  const normalScore = e => combo(e.code) + setupBonus(e.code) - tributeCount(e.code) * SMART.tributePenalty;
  const isFlipMonster = code => /flip/i.test(typeOf(cardData, code)) || /^\s*flip\s*:/i.test(descOf(cardData, code));
  const setForFlip = e => isFlipMonster(e.code)
    ? choices.find(x => label(x).startsWith('Set ·') && Number(x.code) === Number(e.code))
    : null;
  const normalCandidates = normals.filter(e => !setForFlip(e));
  const bestNormal = () => normalCandidates.length
    ? normalCandidates.reduce((a, b) => normalScore(b) > normalScore(a) ? b : a)
    : null;

  // Duplicate Field Spell already face-up on your side: never (re)activate it.
  const isFieldSpell = code => {
    const card = cardData?.get(Number(code));
    return /field/i.test(String(card?.type || '')) || /field/i.test(String(card?.race || ''));
  };
  const dupField = e => !!e && isFieldSpell(e.code) && (field.activeSpellCodes || []).includes(Number(e.code));
  const chosenIsDupField = !!chosenEntry && label(chosenEntry).startsWith('Activate') && dupField(chosenEntry);

  // Field Spells whose effect destroys a Spell/Trap when a monster is Summoned
  // (e.g. Harpies' Hunting Ground on Harpie Lady/Sisters Summon) must not be
  // activated while such a Summon is still pending and there is nothing worth
  // popping — otherwise it pops itself/your own spells (see floater rule).
  // Exceptions: it was already active this duel and bounced back to hand, or
  // there is a good pop target (opponent's Spell/Trap, or your own floater).
  const skullSummonEffectFromHand = code => nameOf(code) === 'Skull Archfiend of Chaos'
    && handCodes.some(handCode => Number(handCode) === Number(code))
    && /if this card is in your hand or (?:the )?graveyard/.test(descOf(cardData, code));
  const chosenHandSkullActivation = chosenEntry && activates.includes(chosenEntry)
    && skullSummonEffectFromHand(chosenEntry.code);
  if (chosenHandSkullActivation) {
    // Its self-Summon effect is only allowed from the GY. Decline the optional
    // hand activation even if the base CPU selected it; the same effect stays
    // available when its source is in the Graveyard.
    const decline = choices.find(e => e.response && e.response.type === 8 && e.response.index == null)
      || choices.find(e => e.response && /^(?:do not activate|don't activate|decline|cancel|skip)/i.test(label(e)));
    return decline ? {...decline.response} : {type: 8, index: null};
  }
  const pendingHarpieLadySummon = [...normals, ...specials].some(e => /harpie lady/i.test(nameOf(e.code)));
  const hasPopTarget = (field.enemySpellCodes || []).length > 0
    || (field.activeSpellCodes || []).some(c => floatScore(c, cardData) > 0);
  const selfPopRisk = e => !!e && isFieldSpell(e.code)
    && /destroy/i.test(descOf(cardData, e.code)) && /summon/i.test(descOf(cardData, e.code))
    && pendingHarpieLadySummon && !hasPopTarget
    && !(field.seenFieldSpellCodes || []).includes(Number(e.code));
  const chosenSelfPop = !!chosenEntry && label(chosenEntry).startsWith('Activate') && selfPopRisk(chosenEntry);
  const chosenBadFieldActivate = chosenIsDupField || chosenSelfPop;

  // 0) Activate a combo Spell first (search / draw / Special Summon enabler),
  //    especially with an empty field against enemy monsters — e.g. Elegant
  //    Tri-Mirror with no monsters out. Skipped only if the CPU already chose
  //    a (non-duplicate) Activate; does not require matching the chosen entry.
  const activateCandidates = activates.filter(e => !dupField(e) && !selfPopRisk(e)
    && !skullSummonEffectFromHand(e.code)
    && !(nameOf(e.code) === 'Griffoh' && /set (?:1|one) quick-play spell or trap/i.test(descOf(cardData, e.code))
      && /light and darkness ritual/i.test(descOf(cardData, e.code))
      && Number(plan?.griffohSetTargets || 0) < 1));
  if (activateCandidates.length) {
    const pendulumScale = e => !!plan?.pendulumReady && plan.scaleCodes?.has(Number(e.code));
    const plannedActivationScore = e => activationScore(e.code) + (pendulumScale(e) ? 260 : 0);
    const best = activateCandidates.reduce((a, b) =>
      plannedActivationScore(b) > plannedActivationScore(a) ? b : a);
    const bestScore = plannedActivationScore(best);
    const tributeSummonChosen = chosenEntry && label(chosenEntry).startsWith('Summon ·')
      && levelOf(cardData, chosenEntry.code) >= 5;
    const threshold = tributeSummonChosen ? SMART.activateTributeScore
      : field.own === 0 && field.enemy > 0 ? SMART.activateEmptyScore : SMART.activateFirstScore;
    const chosenIsActivate = chosenEntry && label(chosenEntry).startsWith('Activate') && !chosenBadFieldActivate;
    // Fire when the best Spell clears the bar — unless the CPU already chose
    // an Activate, in which case only switch when ours is far better (+200).
    if (bestScore >= threshold
      && (!chosenIsActivate || bestScore >= activationScore(chosenEntry.code) + 200)) {
      return {...best.response};
    }
  }

  // 1) Special Summon first (unless the CPU chose to activate a card first).
  //    Main Deck Special Summons always qualify; Extra Deck Summons (Link /
  //    Xyz / Synchro / Fusion) only when they actually gain advantage —
  //    combo score, lethal, or a real ATK jump over your strongest monster.
  const isExtraDeck = code => /link|xyz|synchro|fusion/i.test(typeOf(cardData, code));
  // Adjusted Extra Deck score: Links pay for their materials, Synchro/Xyz
  // (setup already invested) get a bonus — so the CPU takes the Synchro
  // route over a mindless Link when both are offered.
  const adjScore = code => {
    let s = combo(code);
    const t = typeOf(cardData, code);
    if (/link/i.test(t)) s -= Math.max(0, levelOf(cardData, code) - 1) * SMART.linkPenaltyPerRating;
    else if (/synchro|xyz/i.test(t)) s += SMART.synchroXyzBonus;
    return s;
  };
  // A Special Summon that costs you a card (return your monster to hand/Deck,
  // discard, Tribute, pay LP) ranks below every free Special Summon
  // (condition-only, e.g. Harpie Oracle / Harpie Lady - Elegant Egotist),
  // regardless of raw combo score.
  const hasSummonCost = code => {
    const d = descOf(cardData, code);
    if (!/special summon/.test(d)) return false;
    return /(discard|tribute|pay \d+ [^.]*?life points)[^.]*special summon/.test(d)
      || /special summon[^.]*\bby (discarding|tributing|paying|returning)\b/.test(d)
      || /return (it|that|the targeted|1 [^.]*?you control) [^.]*?(to the hand|to your hand|to the extra deck|into the deck)/.test(d)
      || /return it to/.test(d);
  };
  const extraWorth = code => {
    // No second copy of an Extra Deck monster already on the field, unless
    // it is exceptional (very high adjusted score) or lethal on its own.
    if ((field.ownCodes || []).includes(Number(code))
      && adjScore(code) < 600 && atkOf(cardData, code) < (field.enemyLp || Infinity)) return false;
    if (adjScore(code) >= SMART.extraDeckMinScore) return true;
    const atk = atkOf(cardData, code);
    const ownAtks = (field.ownCodes || []).map(c => atkOf(cardData, c)).filter(v => v > 0);
    const strongest = ownAtks.length ? Math.max(...ownAtks) : 0;
    // Materials are consumed, so credit at most the remaining field ATK.
    if (field.enemyLp > 0 && atk + ownAtks.reduce((s, v) => s + v, 0) - strongest >= field.enemyLp) return true;
    return atk >= strongest + SMART.extraDeckAtkJump;
  };
  // Never Link Summon if it would have to spend Fusion/Synchro/Xyz/Link
  // monsters as material: require enough Main Deck monsters on the field
  // to meet the Link Rating with Main Deck monsters alone.
  const linkForbidden = code => {
    if (!/link/i.test(typeOf(cardData, code))) return false;
    const ownMain = (field.ownCodes || []).filter(c => !isExtraDeck(c)).length;
    return ownMain < Math.max(1, levelOf(cardData, code));
  };
  let chosenBadExtra = false;
  if (SMART.specialSummonFirst && specials.length) {
    const choseActivate = chosenEntry && label(chosenEntry).startsWith('Activate') && !chosenBadFieldActivate;
    const mainSpecials = specials.filter(e => !isExtraDeck(e.code));
    const extraSpecials = specials.filter(e => isExtraDeck(e.code));
    // This Fusion has 0 printed ATK, so generic Extra Deck scoring misses its
    // material-based burn and its battle damage/banish effect. If the engine
    // offers it as a legal Special Summon, take the Yubel Fusion line before
    // other summon choices (unless the CPU already chose an activation).
    const yubelForever = extraSpecials.find(e =>
      nameOf(e.code) === 'Yubel - The Loving Defender Forever'
      && /fusion/i.test(typeOf(cardData, e.code)));
    if (yubelForever && !choseActivate) return {...yubelForever.response};
    const pool = mainSpecials.length ? mainSpecials : extraSpecials.filter(e => !linkForbidden(e.code) && extraWorth(e.code, cardData, handCodes, field));
    if (pool.length && (!choseActivate || SMART.specialBeforeActivate)) {
      const scoreOf = e => (mainSpecials.length ? combo(e.code) : adjScore(e.code))
        + SMART.specialScoreBonus - (hasSummonCost(e.code) ? 10000 : 0);
      const best = pool.reduce((a, b) => scoreOf(b) > scoreOf(a) ? b : a);
      if (!chosenEntry || best.response !== chosenEntry.response) return {...best.response};
      return null;
    }
    // CPU chose a not-worthwhile Extra Deck summon: undo it below.
    chosenBadExtra = !!chosenEntry && extraSpecials.includes(chosenEntry);
  }

  // 1a) CPU chose to (re)activate a duplicate/self-popping Field Spell:
  //     don't waste it — Normal Summon instead, else go to Battle.
  if (chosenBadFieldActivate) {
    if (normals.length) {
      const best = bestNormal();
      if (best) return {...best.response};
    }
    const battle = choices.find(e => label(e).startsWith('Enter battle phase'));
    if (battle) return {...battle.response};
    const end = choices.find(e => label(e).startsWith('End turn'));
    if (end) return {...end.response};
  }

  // 1b) CPU chose a not-worthwhile Link/Xyz/Synchro/Fusion: keep the board
  //     instead — Normal Summon the best available monster, else go to Battle.
  if (chosenBadExtra) {
    if (normals.length) {
      const best = bestNormal();
      if (best) return {...best.response};
    }
    const battle = choices.find(e => label(e).startsWith('Enter battle phase'));
    if (battle) return {...battle.response};
    const end = choices.find(e => label(e).startsWith('End turn'));
    if (end) return {...end.response};
  }

  // Set a flip-effect monster instead of summoning it face-up whenever the
  // engine offers the matching legal Set action. It can then be Flip Summoned
  // later to use its effect. Non-flip combo Normal Summons remain preferred.
  if (chosenEntry && normals.includes(chosenEntry)) {
    const flipSet = setForFlip(chosenEntry);
    if (flipSet) return {...flipSet.response};
  }
  // 2) Combo Normal Summon: re-pick among the offered Normal Summons.
  if (SMART.comboNormalSummon && normals.length > 1 && chosenEntry && label(chosenEntry).startsWith('Summon ·')) {
    const best = bestNormal();
    if (best.response !== chosenEntry.response
      && normalScore(best) <= normalScore(chosenEntry)) return null;
    return {...best.response};
  }

  // 3) Don't Set/pass while a combo Normal Summon is available: if the CPU
  //    chose to Set a monster (or enter Battle/End Phase) but a Normal Summon
  //    scores at/above the threshold, summon that combo piece instead.
  if (SMART.comboNormalSummon && normals.length && chosenEntry) {
    const l = label(chosenEntry);
    if (l.startsWith('Set ·') || l.startsWith('Enter battle phase') || l.startsWith('End turn')) {
      const best = bestNormal();
      if (best && normalScore(best) >= SMART.normalOverSetScore) return {...best.response};
    }
  }

  // 4) Set your Trap before passing: traps in hand do nothing unSet, and
  //    setting is free (slots permitting) — e.g. Eyelluring Mirror Wall
  //    protecting the board. Only when the CPU chose Set/pass/Battle.
  const trapSets = choices.filter(e => label(e).startsWith('Set ·') && /trap/i.test(typeOf(cardData, e.code)));
  if (trapSets.length && (!chosenEntry
    || label(chosenEntry).startsWith('Set ·') || label(chosenEntry).startsWith('Enter battle phase') || label(chosenEntry).startsWith('End turn'))) {
    const setScore = e => combo(e.code) + 100
      + (/battle|destroy|banish|negate|halve|return .* to (the )?hand|special summon|draw/.test(descOf(cardData, e.code)) ? 60 : 0);
    const best = trapSets.reduce((a, b) => setScore(b) > setScore(a) ? b : a);
    if (setScore(best) >= SMART.setTrapScore) return {...best.response};
  }

  // 5) Follow through on battle: when the CPU would leave the Battle
  //    Phase and direct attacks are available, use the strongest remaining
  //    attacker. If only Defense Position monsters remain, also attack
  //    rather than passing (the vanilla CPU may refuse hidden targets).
  if (SMART.battleDefenseAttack) {
    const attacks = choices.filter(e => label(e).startsWith('Attack'));
    const givingUp = chosenEntry && (label(chosenEntry).startsWith('Main phase 2') || label(chosenEntry).startsWith('End turn'));
    const enemyMons = Array.isArray(field.enemyMons) ? field.enemyMons.filter(Boolean) : [];
    const tornadoWall = (field.enemySpellNames || []).some(n => /tornado wall/i.test(n));
    if (attacks.length && tornadoWall && enemyMons.length === 0 && chosenEntry && label(chosenEntry).startsWith('Attack')) {
      const safe = choices.find(e => label(e).startsWith('Main phase 2'))
        || choices.find(e => label(e).startsWith('End turn'));
      if (safe) return {...safe.response};
    }
    if (attacks.length && givingUp && enemyMons.length === 0 && !tornadoWall) {
      const best = attacks.reduce((a, b) => atkOf(cardData, b.code) > atkOf(cardData, a.code) ? b : a);
      if (atkOf(cardData, best.code) > 0) return {...best.response};
    }
    const anyFaceUpAttack = enemyMons.some(mn => (mn.position & 1) !== 0);
    if (attacks.length && givingUp && enemyMons.length && !anyFaceUpAttack) {
      const best = attacks.reduce((a, b) => atkOf(cardData, b.code) > atkOf(cardData, a.code) ? b : a);
      if (atkOf(cardData, best.code) > 0) return {...best.response};
    }
  }
  return null;
}

// Resolve the game's duel chunk (like other mods do) and return MobileDuel.
async function loadMobileDuel() {
  const fromChunk = async chunkUrl => {
    const [source, live] = await Promise.all([
      fetch(chunkUrl).then(r => r.text()),
      import(chunkUrl)
    ]);
    const tail = source.slice(source.lastIndexOf('export{') + 7).split('}')[0];
    for (const part of tail.split(',')) {
      const [key, alias = key] = part.trim().split(/\s+as\s+/);
      if (key === 'MobileDuel' && live[alias]) return live[alias];
    }
    return live.MobileDuel || null;
  };
  try {
    const scriptSrc = [...document.scripts].map(s => s.src).filter(Boolean);
    const entries = [...new Set([
      scriptSrc.find(s => /\/mobile\.js$/.test(s.split(/[?#]/)[0])),
      new URL('mobile.js', document.baseURI).href
    ].filter(Boolean))];
    for (const entryUrl of entries) {
      const entry = await fetch(entryUrl).then(r => r.text()).catch(() => '');
      const files = [...entry.matchAll(/\.\/(client-duel-[\w-]+\.js)/g)].map(m => m[1]);
      for (const file of [...new Set(files)]) {
        try {
          const duelClass = await fromChunk(new URL(file, document.baseURI).href);
          if (duelClass?.prototype?.auto) return duelClass;
        } catch {}
      }
    }
  } catch {}
  try {
    const direct = await import(new URL('duel.js', document.baseURI).href);
    if (direct?.MobileDuel?.prototype?.auto) return direct.MobileDuel;
  } catch {}
  return null;
}

export default async function main(api) {
  let warnedFailure = false;
  const ensurePatched = async () => {
  const MobileDuel = await loadMobileDuel().catch(() => null);
  if (!MobileDuel?.prototype?.auto || MobileDuel.prototype.auto.__smartPuzzlebox) {
    if (!MobileDuel?.prototype?.auto && !warnedFailure) {
      warnedFailure = true;
      try { api.toast('Puzzlebox Smart: FAILED to load duel engine — reinstall and Trust this mod in the Mods menu'); } catch {}
    }
    return !!MobileDuel?.prototype?.auto;
  }
  const originalAuto = MobileDuel.prototype.auto;
  const originalStart = MobileDuel.prototype.start;
  if (typeof originalStart === 'function' && !originalStart.__smartPuzzleboxStart) {
    MobileDuel.prototype.start = function (...args) {
      const result = originalStart.apply(this, args);
      try {
        if (puzzleboxActive()) duelStrategies.set(this, buildDeckStrategy(this, args[0], args[6]));
        else duelStrategies.delete(this);
      } catch { duelStrategies.delete(this); }
      return result;
    };
    MobileDuel.prototype.start.__smartPuzzleboxStart = true;
  }

  const puzzleboxActive = () => {
    try {
      const run = api.state?.()?.run;
      return !!run && run.challenge_level !== -1 && (run.artifacts || []).includes(PUZZLEBOX);
    } catch { return false; }
  };
  const syncSmartToggle = () => {
    try {
      const tools = document.querySelector('.duel .duel-tools.duel-tools-right');
      const base = document.querySelector('.duel .duel-tools.duel-tools-right > .autobattle-button[data-do="toggle-autobattle"]');
      const old = document.querySelector('.duel .puzzlebox-smart-toggle');
      if (!tools) { old?.remove(); return; }
      const button = old || (base ? base.cloneNode(false) : document.createElement('button'));
      if (!old) {
        button.type = 'button';
        button.removeAttribute('data-do');
        button.disabled = false;
        button.classList.add('duel-square-button');
        button.classList.remove('autobattle-button');
        button.classList.add('puzzlebox-smart-toggle');
        button.setAttribute('data-puzzlebox-smart-toggle', '');
        button.textContent = 'Auto';
        button.style.width = 'auto';
        button.style.minWidth = 'clamp(34px, 6.4vmin, 46px)';
        button.style.height = 'auto';
        button.style.minHeight = 'clamp(34px, 6.4vmin, 46px)';
        button.style.padding = '0 4px';
        button.style.display = 'inline-grid';
        button.style.placeItems = 'center';
        button.style.borderRadius = '8px';
        button.style.fontSize = 'clamp(10px, 1.9vmin, 14px)';
        button.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          SMART_ENABLED = !SMART_ENABLED;
          try { localStorage.setItem(SMART_ENABLED_KEY, String(SMART_ENABLED)); } catch {}
          syncSmartToggle();
          try { api.toast(`Puzzlebox Smart: ${SMART_ENABLED ? 'On' : 'Off'}`); } catch {}
        });
      }
      if (base && base.parentElement === tools) {
        if (button.previousElementSibling !== base) base.insertAdjacentElement('afterend', button);
      } else if (button.parentElement !== tools) tools.appendChild(button);
      button.setAttribute('aria-pressed', String(SMART_ENABLED));
      button.setAttribute('aria-label', `Puzzlebox Auto ${SMART_ENABLED ? 'on' : 'off'}; click to turn ${SMART_ENABLED ? 'off' : 'on'}. Applies when Millennium Puzzlebox is active.`);
      button.title = `Puzzlebox Auto: ${SMART_ENABLED ? 'On' : 'Off'} (used when Millennium Puzzlebox is active)`;
      button.style.borderColor = SMART_ENABLED ? '#bcdff6' : '';
      button.style.color = SMART_ENABLED ? '#bcdff6' : '';
      button.style.opacity = SMART_ENABLED ? '1' : '0.75';
    } catch {}
  };
  if (!smartToggleObserver && typeof MutationObserver === 'function' && document.body) {
    smartToggleObserver = new MutationObserver(syncSmartToggle);
    smartToggleObserver.observe(document.body, {childList: true, subtree: true});
  }
  syncSmartToggle();
  const cardData = () => {
    try {
      const map = new Map();
      for (const c of api.content?.()?.cards || []) map.set(Number(c.id), c);
      return map;
    } catch { return new Map(); }
  };

  const seenFieldSpells = new Set(); // Field Spell codes seen face-up earlier this duel (bounced-back detection)
  let stuckSig = '', stuckCount = 0, stuckLast = 0; // identical prompt+decision repeats (engine re-asking)
  MobileDuel.prototype.auto = function (m = this.pending) {
    const decision = originalAuto.call(this, m);
    try {
      if (!m || m.player !== 0 || !puzzleboxActive() || !SMART_ENABLED) return decision;
      const promptSelects = m.selects || m.select_cards || m.cards || [];
      const isIdle = Array.isArray(m.summons) || Array.isArray(m.special_summons);
      const isMaterialPick = Array.isArray(decision?.indicies) || Array.isArray(decision?.indices)
        || (promptSelects.length > 0 && Number.isInteger(decision?.index));
      const choices = this.choices?.(m);
      const hasActivateChoice = choices?.some(e => String(e?.label || '').startsWith('Activate'));
      const hasAttackChoice = choices?.some(e => String(e?.label || '').startsWith('Attack'));
      let snapForLog = null;
      if (SMART.logState) { try { snapForLog = this.snapshot?.(); } catch {} }
      const logEntry = extra => logSmart({v: MOD_VERSION, snap: summarizeSnap(snapForLog),
        prompt: summarizePrompt(m, promptSelects, choices), decision, ...extra});
      // Stuck-prompt guard (all paths): same prompt + same decision three
      // times in a row means the engine is rejecting it and re-asking.
      // Force a different pick, flush/download the log, and show it in a
      // dialog so it can be screenshot even if downloads are dropped.
      const applyStuckGuard = finalDecision => {
        // Optional activation prompts are valid declines. Chain timing can
        // ask the same question again; never turn a repeated decline into
        // an automatic activation.
        if (m.type === 16 && finalDecision?.type === 8 && finalDecision.index == null) {
          stuckSig = ''; stuckCount = 0; stuckLast = 0;
          return {decision: finalDecision, forced: false};
        }
        try {
          // Turn/phase belong in the signature: chain windows legitimately
          // re-ask the same decline at each phase change. Rapid repeats
          // (<3s apart) of the same prompt+decision are the stuck loop.
          const sig = [m.type, m.player, m.code, snapForLog?.turn, snapForLog?.phase,
            promptSelects.map(c => [c?.code, c?.sequence, c?.location].join(':')).join(','),
            JSON.stringify((choices || []).map(e => [e?.label, e?.response, e?.code])),
            JSON.stringify(finalDecision)].join('|');
          const now = Date.now();
          if (sig === stuckSig && now - stuckLast <= 3000) stuckCount++;
          else { stuckSig = sig; stuckCount = 1; }
          stuckLast = now;
          if (stuckCount >= 3) {
            const alt = stuckAlternative(finalDecision, promptSelects, choices);
            if (alt) {
              stuckSig = ''; stuckCount = 0; stuckLast = 0;
              logEntry({path: 'stuck-forced', before: finalDecision, final: alt});
              flushSmartLog();
              try { api.dialog?.('Puzzlebox Smart — stuck prompt log', formatLogForDialog(smartLog)); } catch {}
              if (SMART.logDownloadOnStuck) downloadSmartLog();
              try { api.toast('Puzzlebox Smart: stuck prompt detected — log shown/downloaded'); } catch {}
              return {decision: alt, forced: true};
            }
          }
        } catch {}
        return {decision: finalDecision, forced: false};
      };
      // Idle prompts, material picks, and chain prompts with an activation
      // available (e.g. Amazoness Dramatic Rescue bouncing a monster).
      if (!isIdle && !isMaterialPick && !hasActivateChoice && !hasAttackChoice) {
        const g = applyStuckGuard(decision);
        logEntry({path: 'early:not-idle/material/activate', stuckForced: g.forced, final: g.decision});
        return g.decision;
      }
      if (!choices?.length && !isMaterialPick) {
        const g = applyStuckGuard(decision);
        logEntry({path: 'early:no-choices', stuckForced: g.forced, final: g.decision});
        return g.decision;
      }
      let handCodes = [];
      let field = {own: 0, enemy: 0, ownCodes: [], enemyCodes: [], ownMons: [], enemyMons: [], enemyLp: 0, activeSpellCodes: [], enemySpellCodes: [], enemySpellNames: [], seenFieldSpellCodes: []};
      try {
        const snap = snapForLog || this.snapshot?.();
        handCodes = (snap?.players?.[0]?.hand || []).map(c => c?.code).filter(Boolean);
        const ownMons = (snap?.players?.[0]?.monsters || []).filter(Boolean);
        const enemyMons = (snap?.players?.[1]?.monsters || []).filter(Boolean);
        const faceUpCodes = spells => (spells || []).filter(c => c?.code && (c.position & 5)).map(c => Number(c.code));
        const ownSpells = faceUpCodes(snap?.players?.[0]?.spells);
        const enemySpells = faceUpCodes(snap?.players?.[1]?.spells);
        for (const code of ownSpells) seenFieldSpells.add(code);
        field = {
          own: ownMons.length,
          enemy: enemyMons.length,
          ownCodes: ownMons.map(c => c?.code).filter(Boolean),
          enemyCodes: enemyMons.map(c => c?.code).filter(Boolean),
          ownMons: ownMons.map(c => ({code: c?.code, position: c?.position})),
          enemyMons: enemyMons.map(c => ({code: c?.code, position: c?.position})),
          enemyLp: Number(snap?.lp?.[1] || 0),
          activeSpellCodes: ownSpells,
          enemySpellCodes: enemySpells,
          enemySpellNames: enemySpells.map(code => cardData().get(Number(code))?.name).filter(Boolean),
          seenFieldSpellCodes: [...seenFieldSpells],
        };
      } catch {}
      const strategy = duelStrategies.get(this);
      const smart = smartDecision(decision, choices, cardData(), handCodes, field, promptSelects, strategy, this.effect?.code || m.code || 0);
      if (smart && SMART.debug) {
        try { api.toast('Puzzlebox Smart: override'); } catch {}
      }
      const guarded = applyStuckGuard(smart || decision);
      logEntry({path: 'smart', smart: smart || null, stuckCount, stuckForced: guarded.forced, final: guarded.decision});
      return guarded.decision;
    } catch { return decision; }
  };
  MobileDuel.prototype.auto.__smartPuzzlebox = true;
  // Register the wrapper with cooperative CPU mods such as Rogue Duelist
  // Expanded's Universal CPU. This lets its compatibility gate recognize
  // that Puzzlebox Smart calls through to the existing planner.
  try { (globalThis[Symbol.for('rd.cpu.delegates.v1')] ??= new WeakSet()).add(MobileDuel.prototype.auto); } catch {}
  try { globalThis.__puzzleboxSmart = {log: smartLog, download: downloadSmartLog, flush: flushSmartLog}; } catch {}
  if (SMART.debug) { try { api.toast('Puzzlebox Smart: loaded'); } catch {} }
  // One-time-per-version popup: seeing it proves the mod is trusted and running.
  try {
    const key = `millennium-puzzlebox-smart-seen-${MOD_VERSION}`;
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, '1');
      api.dialog?.('Millennium Puzzlebox Smart', `<p><b>v${MOD_VERSION} is installed, trusted and running.</b></p><p>While the Millennium Puzzlebox relic is active, the CPU plans from your current Main and Extra Deck, uses deck-aware summon and Pendulum lines, weighs removal against the opponent's field, and avoids direct attacks into Tornado Wall. The existing combo, summon, material, and stuck-prompt safeguards remain active.</p><p><b>Diagnostics:</b> this mod records a game-state log (localStorage key <code>millennium-puzzlebox-smart-log</code>). If a prompt sticks/repeats, <code>puzzlebox-smart-log.txt</code> downloads automatically — send that file when reporting a freeze.</p><p>If you ever update and this popup does not appear, click <b>Trust</b> for this mod in the Mods menu — untrusted code does not run.</p>`);
    }
  } catch {}
  return true;
  };
  await ensurePatched();
  try { api.on?.('ready', () => { void ensurePatched(); }); } catch {}
}
