Millennium Puzzlebox (Smart CPU)
================================

Overrides the base game's Millennium Puzzlebox relic
(cursed_millennium_puzzlebox): while the CPU is playing your duel
(player 0) and the Puzzlebox relic is active, it

  0. plans around your current Main and Extra Deck at each duel start,
     including cards gained during the run,
  1. activates a combo Spell first when it scores high (search/draw/
     Special Summon enabler) -- threshold drops when your field is empty
     and the opponent's is not,
  2. prioritizes Special Summons when one is offered (unless it chose to
     activate a Spell/Trap first),
  3. picks Normal Summons by combo and deck synergy (search/draw/Special Summon
     enablers, Tuners with a Synchro partner in hand, disruption, ATK), and
  4. weighs Pendulum scale setup and available Xyz/Synchro lines,
  5. overrides Set/pass decisions to Normal Summon a combo piece whose
     score is at least normalOverSetScore (default 180), and
  6. uses removal Spells more selectively and avoids direct attacks into a
     face-up Tornado Wall,
  7. for Fusion (and other) material picks, spends same-name copies from
     the hand before field/GY copies (fusionPreferHand), and
  8. only makes Link/Xyz/Synchro/Fusion Summons that actually gain
     advantage (combo score, lethal, or a real ATK jump) -- otherwise it
     keeps its board and Normal Summons / attacks instead.
See CHANGELOG.md for version history (current: 1.39).
An Auto toggle appears in the right-side duel controls even if the base game Auto button is unavailable. It turns Puzzlebox Smart decisions on or off and remembers the choice between duels. The strategy itself applies when the Millennium Puzzlebox relic is active. For effects that ask for a hand discard, the CPU prefers cards with useful Graveyard triggers; it also prioritizes legal self-Special Summon effects that reveal a Spell, uses Skull Archfiend of Chaos's self-Summon effect only from the Graveyard, uses Griffoh's Quick Effect only to Set a Ritual Quick-Play Spell/Trap (never its damage-shield mode), and prioritizes Pre-Preparation of Rites.
Diagnostics: if a duel freezes/repeats a prompt, a log dialog pops up
(screenshot it) and puzzlebox-smart-log.txt downloads (also in
localStorage key millennium-puzzlebox-smart-log) — send either when
reporting it. Fully restart the game after updating the mod folder.

The opponent CPU (player 1) is unchanged. No save data of its own.

Easy edits: the SMART settings block at the top of code/main.js
(enabled, specialSummonFirst, specialBeforeActivate, comboNormalSummon).
Rezip after editing with rezip-millennium-puzzlebox-smart.bat, then
reinstall the zip from the Mods menu.







The CPU now prioritizes Samsara D Lotus's legal Tribute effect to summon Yubel from the Deck during Main Phase.


The CPU prioritizes a legal Yubel - The Loving Defender Forever Fusion Summon and selects it over other targets when a Fusion effect offers it.

