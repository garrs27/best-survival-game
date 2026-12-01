# Emberfall — Survive the Long Night

A 2D top-down survival game for the make.fun competition
`best-survival-game-20261130-2200`. You are **Ash**, a lone forager in a pine
valley. Each day you gather, each night something hunts.

## How to play

- **WASD / arrow keys** — move
- **Mouse / click or hold Space** — chop, mine, pick, and swing the axe at wolves
- **1–6** — select a hotbar slot
- **B** — build / use the selected slot (campfire, wall, torch)
- **E** — eat a berry (+30 food)
- **P** — pause, **M** — mute

## The loop

- **Day:** chop pines for wood, mine rocks for stone, pick emberberry bushes
  for food. Hunger drains all day; at zero hunger your health drains instead.
- **Dusk:** the ember-wolves arrive from the map edge. A campfire
  (5 wood + 3 stone) lights a wide radius and scares them off; a palisade wall
  (4 wood) blocks their path; a torch (2 wood + 1 berry) is light you carry.
- **Night:** wolves hunt. Fight them off with the axe, or hold near the fire
  and let the light do the work. Survive to dawn to score.
- **Score:** days survived, wolves driven off, resources gathered. Best score
  is kept in your browser.

## Running it

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no libraries, no network requests: plain Canvas 2D, procedural
art, and WebAudio oscillator sounds. Everything the page loads lives under
`game/`.

## Screenshots

The four shots in `screenshots/` are real renders of this game's own code,
taken headlessly at 1280×720 (see `shots.json` for the `?shot=` scene behind
each one). The cover, `1-day.jpg`, shows Ash gathering at dusk with the HUD,
the inventory, gathered wood and stone, a lit campfire, and a wolf closing in.

## Handing it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` to `out/` and writes
`out/dossier.json` with the vendored make.fun library.

## License

MIT — see `LICENSE`.
