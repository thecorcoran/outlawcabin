# Outlaw Cabin

A turn-based strategy game on the tide flats of Sitka Sound, for phones and desktops.
The Family, The Wild, The Feds and The Tourists each want the same islands, and every three
rounds the tide decides whether you can walk between them.

| Folder | What it is | Address |
| --- | --- | --- |
| `outlaw-cabin-v3` | The current game | `/` |
| `outlaw-cabin-v2` | The earlier 4X prototype | `/v2` |
| `outlaw-cabin` | The original cove game | `/v1` |

Pushing to `main` builds all three and publishes them to GitHub Pages.

## Playing

- Tap a unit, then a blue dot to move. Red squares are fights, with the result shown first.
- Start a turn on a camp or a rival town to claim it.
- Work the land inside your borders to grow towns. Each level brings a choice of reward.
- Learn skills to open new food, units and ground.
- Low tide: the flats are a bridge, with crab to dig and wrecks to search. High tide: they are
  water, and anyone still standing there gets hurt and washed ashore.
- Win by best score in 30 turns, or by holding every headquarters.

The game saves itself on your device after every move.

## Working on it

```bash
cd outlaw-cabin-v3
npm install
npm run dev      # play it locally
npm run build    # type-check and build
npm run sim 100  # computer players play 100 matches of each mode and report the balance
```

| File | What lives there |
| --- | --- |
| `src/engine/data.ts` | Names, costs, strengths, skills, rewards. Start here to change the balance. |
| `src/engine/rules.ts` | Every rule. No drawing code, so it runs anywhere. |
| `src/engine/mapgen.ts` | How islands, camps and resources are laid out. |
| `src/engine/ai.ts` | The rivals. They follow the same rules and only know what they have seen. |
| `src/view/models.ts` | Every character and building, made from coloured blocks in code. |
| `src/view/board.ts` | The 3D board, camera, animation and labels. |
| `src/ui/game.ts` | Turns, taps, panels and menus. |
