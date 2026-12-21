# Ready Room: look and feel to do

Goal: Ready Room looks, sounds and feels as finished as Kris's **LotR LCG** (kbiben29-hue/lotr) and
**Arkham LCG** (kbiben29-hue/Arklcg-) games, while keeping its Star Trek / LCARS identity.

**Kris:** start a new chat and say **"Do the next step in LOOK-TODO.md"**. One step per chat.

**Claude:** do only the first unticked step (or the one Kris names), then stop.

1. Read the step, `CLAUDE.md` and `docs/ui-lcars.md`. Where a step says "like LotR" or "like Arkham",
   clone that repo read-only and copy the idea (file named in the step), not the Middle-earth/Arkham styling.
2. Look at it before and after on desktop, an iPad (1180×820) and a phone held sideways (932×430) and
   upright (430×932). Nothing in the notch or status bar. Card choices are shown as the cards themselves.
3. Saved games must still load. Undo, replay and loading a save never animate. Everything that moves stops
   under `prefers-reduced-motion`. Run `npm run lint`, `npm test`, `npm run build`.
4. In the same commit: change `[ ]` to `[x]` here with the date, and update `CLAUDE.md` / `docs/ui-lcars.md`
   if they changed. If part of the step is left over, don't tick it: write what is left under it.
5. Push to main (it publishes), then give Kris the play link and the name of the next step.

## Where Ready Room is behind (the list)

|              | LotR / Arkham                                                                    | Ready Room now                                                                                                                   |
| ------------ | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Screen       | One stage scaled into the safe area; Arkham has its own upright mode             | Fitted PC console everywhere; an upright phone stacks the same table                                                             |
| First screen | Title screen with art and mood, box → scenario → mode, decks                     | Goes straight to a toolbar of buttons and a setup form                                                                           |
| Table        | Felt / scene behind the cards, things drifting in the background                 | Flat black panels, dashed "EMPTY" boxes, debug counters ("hand 5 duty 0 loc 0…") on screen                                       |
| Cards        | Fly between deck, hand, table and discard; fanned hand; hold any card to read it | Cards never move (a design rule); hold + hover zoom only on desktop                                                              |
| Choices      | The cards themselves, in a tray that tucks away                                  | Mostly cards, some lists and text buttons                                                                                        |
| Sound        | Ambience beds per scene, a tap on every press, sounds for every kind of event    | 15 event sounds and a menu theme; silence the rest of the time                                                                   |
| Big moments  | Enemies loom in, shake / hit flash, stamps, parchment story pages, end screens   | Red alert flash; plain end screen                                                                                                |
| Toolbar      | A few buttons; the rest in menus                                                 | Session / Undo / Replay / Reference / Rules / Card list / Shorthand / Deck review / Details / Reveal all / Layout always showing |

## Part 1: The frame

- [x] **1. One layout everywhere.** _(done 2026-12-20; online games moved to the console too)_ The fitted PC console (`src/ui/console/ConsoleFit.tsx`) is the only layout on
      every device. Remove the phone / phone-wide / tablet shells (`src/ui/mobile/`), the Layout picker and
      `shell.ts`'s forced choice, keeping anything the console still borrows from them. Saved per-device layout
      choices must not break loading. Check safe-area insets on iPhone in app mode (no URL bar).
- [x] **2. Upright phone mode.** _(done 2026-12-20)_ In place of the "turn sideways" hint, a real upright layout like Arkham's vertical
      mode (`src/ui/Stage.tsx` in Arklcg-): your area and hand at the bottom, Market / Neutral Zone above, opponent
      as a thin band on top. Sideways stays exactly as it is.
- [ ] **3. Clean up the toolbar.** Keep End step, Undo and a menu button in the top bar. Move Replay, Reference,
      Rules, Card list, Shorthand, Deck review, Details, Reveal all and Session into that menu (an LCARS side panel).
      Keyboard shortcuts keep working.
- [ ] **4. Take the debug text off the table.** Drop or hide behind Details the counter strings ("hand 5 duty 0
      loc 0 fleet 1 staging 0 dev 7"), "SKIPPED / failed entries explain…", "Resolution not triggered" and similar.
      Show counts as small badges on the piles instead. Empty zones become faint outlines with the zone name, not
      dashed "EMPTY" boxes.

## Part 2: The table

- [ ] **5. A bridge behind the cards.** A slow starfield / nebula layer behind the play area (stars drifting, an
      occasional distant ship), a soft viewscreen glow on the Neutral Zone, card shadows and a lift on hover / touch.
      The LCARS frame stays; only the black ground gets depth. Off under reduced motion. Update the thesis in
      `docs/ui-lcars.md` §1.
- [ ] **6. Cards move.** Like LotR's `src/ui/motion.ts`: measure cards by instance id every render and fly the
      difference: Market → hand or fleet, hand → table, played cards → discard, deck → hand when drawing, the
      Market refilling, Away Teams beaming down. This replaces the "no card moves between zones" rule in
      `docs/ui-lcars.md` (say so there). Token flights (`flow.ts`, `flight.tsx`) stay.
- [ ] **7. Hold any card to read it.** One long-press listener for the whole screen, like LotR's
      `src/ui/look.ts`: hold (touch, pen or mouse) any card (table, Market, hand, piles, prompts, log) to see it
      big and readable, with a little buzz on phones. The hand fans like LotR's and keeps its drag to play.
- [ ] **8. Every choice is cards.** Go through every `PendingChoice` renderer in `src/ui/choice.tsx`: anything still
      shown as a list or text buttons (pick a Location, a crew member, a Market card, an op option) shows the cards
      or Locations themselves. The choice window can tuck away to look at the table, like LotR's `.tray`.

## Part 3: Sound and big moments

- [ ] **9. The bridge hums.** Ambience under the game, like Arkham's `src/ui/sound.ts` beds: engine hum, computer
      chirps, a far comm voice now and then; a quieter, tenser bed in Red Alert; the theme stays on the title.
      A soft tap on every button or card press. Keep the `sounds/` folder rule (a file named for a moment
      replaces it). Sound on/off and a volume slider in the menu, saved.
- [ ] **10. Event effects.** Like Arkham's `src/ui/fx.tsx`: compare the old and new game and fire an effect plus a
      sound: transporter shimmer on beamed cards, a small shake and flash when attacked or taking an Incident, a
      warp streak when a mission is completed, the Stardate card flipping over, a stamp-like "MISSION COMPLETE".
- [ ] **11. The opponent's turn plays out.** The House AI / opponent's moves happen one at a time at a readable
      pace, each card it plays shown big for a moment (like Arkham's enemies looming in), with a skip button and a
      short "what happened" recap at the end of its turn.
- [ ] **12. End of game.** Both captains' cards side by side, VP counted up line by line (missions, Glory, cards),
      victory or defeat music, and buttons for Rematch, New game and Title.

## Part 4: Screens

- [ ] **13. Title screen.** A proper start: the Ready Room logo over a slow space scene, the theme playing, big
      LCARS buttons: Continue, New game, Online, Saved games, Settings. Like Arkham's home in `src/ui/Select.tsx`.
- [ ] **14. New game as pictures.** Box (Captain's Chair / To Boldly Go, Second Contact on top) → mode (vs House AI,
      Cadet Training, hot-seat, online) → each player picks their captain by tapping the captain's card, with their
      crew deck shown beside it. Same choices as now, no form fields.
- [ ] **15. Full check on every device.** Play a whole game on desktop, iPad and phone (both ways) and fix whatever
      overlaps, is cut off, is too small to tap or sits under the notch. Update `docs/screenshots/`.

## Part 5: The game itself

- [ ] **16. Expansions finished.** Check which To Boldly Go and Second Contact captains are still missing or have
      cards played by hand, list them under this step, then finish them one captain per chat. Run `npm run bot:check`
      after each.
- [ ] **17. Play link for friends.** Finish the public `readyroom-play` repo (the `PLAY_TOKEN` secret, its Pages
      site) so the link works, then make the main repo private again, as planned.
- [ ] **18. Official solo Bot** _(blocked until the solo rulebook is in the repo: `docs/open-questions.md` B2)_.
