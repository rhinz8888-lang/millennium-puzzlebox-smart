## 1.39
- Prioritize legal Special Summons and Fusion target selection for Yubel - The Loving Defender Forever, whose Fusion burn and battle effect are undervalued by its 0 printed ATK.

## 1.38
- Prioritize Samsara D Lotus's Tribute effect in Main Phase when its legal activation can Special Summon a Yubel monster from the Deck.

## 1.37
- Put Yubel - The Loving Defender Forever into Attack Position when a legal position change is available and an opposing monster is present, so it can use its battle damage and banish effect.

# Millennium Puzzlebox (Smart CPU) — Changelog

## 1.36
- Remove the forced Tribute Summon fallback so a pass decision is not changed into an unnecessary Tribute Summon; preserve monsters for Fusion lines.

## 1.35
- Take a legal Tribute Summon instead of passing to Battle or ending the turn when no lower-cost Normal Summon is available.

## 1.34
- Leave Ritual Summon material selections to the engine; skip the generic hand-material swap on ritual prompts to avoid rejected responses.

## 1.33
- Decline Skull Archfiend of Chaos's self-Special-Summon effect while it is in the hand; keep its Graveyard activation available.

## 1.32
- Never use Griffoh's damage-shield mode. Only activate Griffoh when a matching Light and Darkness Ritual Quick-Play Spell/Trap remains in the current Main Deck, then choose its Deck-set mode.

## 1.31
- Strongly prioritize legal Pre-Preparation of Rites activations so its Ritual Spell/Monster search is not skipped for a weaker activation.

## 1.30
- Prioritize Griffoh's Quick Effect and its Deck-set mode for a Light and Darkness Ritual Quick-Play Spell/Trap.

## 1.29
- Prioritize Dark Magician, the Pharaoh's Servant's legal hand effect that reveals a Spell to Special Summon itself.

## 1.28
- Prefer cards with useful Graveyard effects as discard costs. For Mind Shuffle, Skull Archfiend of Chaos is selected over a Ritual monster the CPU should preserve.

## 1.27
- Add a standalone in-duel Auto toggle to the right-side controls. It appears even when the base game Auto button is unavailable and independently switches Puzzlebox Smart decisions on or off.

## 1.26
- Build a run-aware plan from the current Main and Extra Deck at every duel start. New cards acquired during a run are included in the next duel's synergy scoring.
- Improve Pendulum scale setup and choose Main Deck summon enablers that support available Xyz/Synchro lines.
- Use removal Spells more selectively and prioritize higher-value opposing targets; avoid futile direct attacks into a face-up Tornado Wall.
- Register the Smart auto wrapper with cooperative CPU mods such as Rogue Duelist Expanded 4.0.2.

## 1.25
- Add an in-duel Smart toggle beside the base Auto button. It turns Puzzlebox Smart decisions on or off and remembers the choice between duels.

## 1.24
- Take an available direct attack with the strongest remaining monster instead of ending the Battle Phase early.

## 1.23
- Set a selected flip-effect monster face-down when the matching legal Set choice is available.

## 1.22
- Include available choices in the stuck-prompt signature so successive attacks with changing attackers count as progress.

## 1.21
- Keep repeated optional 'Do not activate' chain responses as declines; do not auto-activate the offered card.

## 1.20
- Attack a lone Defense Position monster instead of giving up to Main Phase 2 or ending the turn.

## 1.19
- Diagnostics: when the stuck-prompt guard fires, the log now also shows
  in a dialog (last 25 lines, screenshot-readable) — the WebView
  download can be dropped silently, so the dialog is the reliable way
  to capture it. The guard was also refactored into `applyStuckGuard`
  and now covers the early-return prompt paths, which previously
  bypassed it entirely.

## 1.18
- Diagnostics: added a game-state log (`logState`, on by default). Every
  Puzzlebox `auto()` call appends one JSON line — timestamp, prompt
  (type/code/selects/summons/specials/activates/choices), snapshot
  (turn/phase/LP, both players' hand/monsters/spells/grave/banished/deck
  counts), the vanilla decision, the smart override (if any), the final
  decision returned, and the stuck-prompt counter. The last 400 lines
  are kept in a ring buffer and flushed to localStorage key
  `millennium-puzzlebox-smart-log`. When the stuck-prompt guard fires,
  `puzzlebox-smart-log.txt` downloads automatically — attach that file
  to freeze reports. In the console, `__puzzleboxSmart.download()`
  re-downloads it on demand. Set `logState: false` in the SMART block
  to turn it off.

## 1.17
- Fix: the duel could freeze, repeating the same prompt with nothing
  happening (seen on the "Discard · Hand" prompt for Dark Magician Girl
  the Magician's Apprentice's Special Summon). Added a stuck-prompt
  guard in the Puzzlebox wrapper: if the engine re-asks the exact same
  prompt with the exact same decision three times in a row, the mod
  forces a different pick (next selectable card / next choice) so the
  duel advances instead of looping.
- Costly Special Summons are now detected when the cost comes after the
  words "Special Summon" (e.g. "You can Special Summon this card from
  your hand by discarding 1 card") — they rank below free Special
  Summons again. The material-swap also no longer treats a missing
  location as "not in hand".

## 1.16
- Tribute Summons rank last: each Tribute required subtracts
  `tributePenalty` (10000, in the SMART settings) from the Normal Summon
  score, so any non-Tribute Normal Summon beats a 1-Tribute Summon (Level
  5–6), which beats a 2-Tribute Summon (Level 7+). A Tribute Summon is
  only picked when no lower-cost Normal Summon is offered, and it never
  overrides a Set/pass decision.

## 1.15
- Set Traps before passing: when the CPU would Set/pass/go to Battle
  while a useful Trap (battle/destroy/banish/negate/bounce/Special
  Summon/draw effects) sits in hand, it Sets the best Trap instead —
  e.g. Eyelluring Mirror Wall instead of ending the turn with it unSet.
  Normal Spells are not Set by this rule.

## 1.14
- Trust/install popup: on first load of each version, a dialog confirms
  the mod is installed, trusted and running (once per version, tracked
  in localStorage). Untrusted installs never reach this code, so seeing
  the popup proves the Trust step is done.

## 1.13
- Enabler-first Normal Summons: a monster that satisfies a hand card's
  free Special Summon condition (Level + archetype, Attribute, or named
  monster — e.g. a Level 5+ Harpie enabling Harpie Oracle) gets a large
  score bonus, so it is summoned before other combo starters and the
  free Special Summon follows the same turn.
- Link Summons are forbidden when they would require Fusion/Synchro/Xyz/
  Link monsters as material: enough Main Deck monsters must be on the
  field to meet the Link Rating. (Material picks still prefer Main Deck
  monsters when a Link Summon does happen.)

## 1.12
- Activate-first upgrade: if the CPU chose a weak activation, switch to a
  far better combo Spell (best score at least chosen score + 200) — e.g.
  Elegant Tri-Mirror instead of a vanilla Equip, with no monsters out
  against enemy monsters.
- Patch loading retries on the game's `ready` event, and shows a failure
  toast ("FAILED to load duel engine — reinstall and Trust") if the duel
  chunk cannot be resolved, instead of failing silently.

## 1.11
- Special Summon selection now ranks by cost: free Special Summons
  (condition-only, no card returned/discarded/Tributed — e.g. Harpie
  Oracle, Harpie Lady - Elegant Egotist, Elegant Egotist Spell) always
  go before costly ones (e.g. Harpie Lady - Alluring Dance returning
  your monster to hand), regardless of raw combo score. Costly specials
  are still used when no free special is available.

## 1.10
- Field Spell activation gating: a Field Spell with a mandatory
  destroy-on-Summon effect (e.g. Harpies' Hunting Ground) is no longer
  activated while a Harpie Lady/Sisters Summon is pending and there is
  nothing worth popping — previously it would pop itself or another own
  Spell. It is allowed when the copy was bounced back to hand (tracked
  per duel), when an opponent Spell/Trap is a valid pop target, or when
  your own floater Spell/Trap (e.g. Harpie Lady Elegance) is the target.

## 1.09
- Chain-window activations are now considered: when the CPU would pass
  on chaining, a strong bounce/removal Trap (score at least the activate
  threshold, e.g. Amazoness Dramatic Rescue bouncing an opponent monster
  while Special Summoning) is activated instead.
- Forced self-destroy selections (e.g. Harpies' Hunting Ground must
  destroy 1 of your Spells) now pick the Spell/Trap with the best
  destruction float (e.g. Harpie Lady Elegance, which searches when
  destroyed) instead of a dead card. Opponent-card destroy prompts are
  untouched.

## 1.08
- Activate-first is now robust when the CPU's chosen response does not
  match any listed choice (previously the rule was skipped entirely).
- Lower activation bar (`activateTributeScore` 100) when the CPU is about
  to Tribute Summon: play the combo Spell (e.g. Elegant Egotist / Elegant
  Tri-Mirror) instead of wasting Tributes.
- Never (re)activate a duplicate Field Spell that is already face-up on
  your side (e.g. a second Harpies' Hunting Ground); Normal Summon or go
  to Battle Phase instead.

## 1.07
- Material picks no longer spend your Fusion/Synchro/Xyz/Link monsters as
  Link material when a Main Deck monster on the field can do instead:
  an Extra Deck monster selected as material is swapped for the weakest
  unselected Main Deck candidate with the same Link Rating contribution
  and Tuner status (`linkMaterialPreferMainDeck`). Opponent cards are
  never swapped. This also covers single-pick material prompts.

## 1.06
- No duplicate Extra Deck monsters: a Link/Xyz/Synchro/Fusion whose copy
  is already on your field is suppressed (unless its adjusted score is
  exceptional, >= 600, or it is lethal on its own). Previously a second
  Harpie Conductor could be Link Summoned over the first because the
  lethal check credited its ATK on top of the board it consumed.
- `debug: true` now also toasts "Puzzlebox Smart: loaded" when the patch
  is applied, for diagnosing load failures.

## 1.05
- Activate-first threshold lowered to 200 for all field states, so combo
  Spells like Elegant Egotist are actually played (previously only fired
  with an empty field; a score-200 search/Special Summon Spell was skipped
  whenever a monster was already out).
- Extra Deck Summons are scored by advantage, not by type: Links pay a
  material penalty per Rating (`linkPenaltyPerRating`), Synchro/Xyz get a
  bonus (`synchroXyzBonus`), and the worth threshold rises to
  `extraDeckMinScore` 400. The CPU now takes the Synchro route over a
  mindless Link (e.g. Harpie Conductor) when both are available, and
  suppresses not-worthwhile Links in favor of Normal Summoning/attacking.

## 1.04
- Extra Deck Summons (Link / Xyz / Synchro / Fusion) are no longer made
  mindlessly: they are only chosen when they gain advantage — combo score
  at least `extraDeckMinScore` (250), lethal damage, or an ATK jump of at
  least `extraDeckAtkJump` (600) over your strongest monster.
- If the CPU chose a not-worthwhile Extra Deck monster, it now keeps its
  board instead: Normal Summons the best combo available, or enters the
  Battle Phase to attack with what it already has.

## 1.03
- Fusion (and other) material picks spend same-name copies from the hand
  before field/GY copies (`fusionPreferHand`), preserving the board.

## 1.02
- Activate-first: combo Spells (search/draw/Special Summon enablers) are
  activated before Summoning/passing, with a lower threshold
  (`activateEmptyScore` 200) when your field is empty and the opponent's
  is not — e.g. Elegant Tri-Mirror instead of ending the turn.

## 1.01
- Set/pass override: if the CPU chose to Set a monster or pass while a
  combo Normal Summon was available (score at least
  `normalOverSetScore`, 180), it Normal Summons that combo piece instead.

## 1.00
- Initial release. Overrides the Millennium Puzzlebox relic
  (`cursed_millennium_puzzlebox`) for player 0 only: prioritizes Special
  Summons when offered, and re-picks Normal Summons by combo score
  (search/draw/Special Summon enablers, Tuner + partner, disruption, ATK).









