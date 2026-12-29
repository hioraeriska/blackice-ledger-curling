# BLACKICE LEDGER — 8 Ends, 128 Stones, the Sheet Cracks Under Every Stone

![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)
![rank](https://make.fun/badge/best-curling-game-20261228-2125/hioraeriska/blackice-ledger-curling/rank.svg)
![reward](https://make.fun/badge/best-curling-game-20261228-2125/hioraeriska/blackice-ledger-curling/reward.svg)

Entry for the make.fun bounty
[Make the best curling game](https://make.fun/bounty/best-curling-game-20261228-2125).

Original curling game: you (crimson) vs the Ledger AI skip (teal), 8 ends,
8 stones each per end (128 stones a match), hammer throws last, closest
stone to the button scores, blank end keeps the hammer. The sheet is black
ice under pressure: every stone carves a crack line into the surface as it
slows, the pressure-vein web grows denser every end, and a stone crossing a
crack is grabbed and shoved off line. Sweeping melts a fast lane that cuts
friction and curl but drains brush stamina. The ledger HUD keeps the whole
account on screen: end-by-end scores, stones left, live counting stones,
shot-stone distance in centimetres, ice integrity, weight zones.

## Play
Open `game/index.html` in desktop Chrome (static files, no network), or
serve the folder: `python3 -m http.server -d game 8080`.

## Controls
- Mouse / ArrowUp / ArrowDown: aim (projected stop marker shown)
- Hold SPACE or mouse: charge weight (GUARD / DRAW / TAKEOUT zones), release throws
- A / D: curl in / out
- Hold mouse or S while sliding: sweep (brush stamina drains)
- 1 / 2 / 3: AI difficulty Club / Pro / Skip
- P pause · R restart · M mute · H help

## Rules implemented
Hammer order, closest-stone scoring with counting-stone highlight, blank-end
hammer retention, hog-line removal, out-of-play removal, elastic stone
collisions, curl that grows as the stone slows, sweep straightening, an AI
skip that searches candidate draw/guard/takeout shots on a physics clone.

## Testing
Headless Chromium QA: load errors, frame rate, autoplay through full ends,
pause/resume and sweep-release checks; physics calibration verified by
simulation (draw weight stops on the button).
