# Snowbonanza

A play-money winter tumbling slot. Match five or more of the same symbol where they touch by a side, watch the winners fall away, and chase free spins whose multiplier climbs and stays up for the rest of the feature.

Credits are virtual. Nothing in this demo is real money, and nothing can be withdrawn.

## Run it

```sh
npm install
npm run dev
```

Open the URL Vite prints. The in-game **i** button holds the paytable, the rules, and the controls. Pays follow the bet you have selected.

## How a round works

The grid is 6 columns by 5 rows. A cluster is five or more matching symbols that share a side. Corners do not connect. Winning symbols are removed, the ones above drop down, and new symbols fall in from the top until nothing else pays. The base game pays at 1×.

The aurora does not pay and does not join a cluster. Auroras that are still on the grid when the tumbles finish award free spins: 4 award 20, 5 award 25, and 6 or more award 30. The same count can award more spins during the feature, up to 50 spins in total.

The feature starts at 5×. Every winning tumble adds 1, and that multiplier carries into the next free spin. When the free spins end, the total stays on screen until you press Collect.

You start with 1,000 credits. Bets are 10, 20, 40, 80, and 160. Auto pauses briefly between spins. Turbo starts the next one as soon as the last one finishes. Both stop at the end of a feature until you collect.

## Project

Vue 3 and TypeScript draw the page. PixiJS draws the board. The game math in `src/game` does not import Pixi, so the outcome of a round can be tested without a renderer. Vitest covers the engine and the shell.

```sh
npm run test:unit
npm run type-check
npm run build
```
