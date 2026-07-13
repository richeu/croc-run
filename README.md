# Croc Run: Temple of Tides

A responsive, one-button retro platformer built with plain HTML, CSS, and Canvas JavaScript.

## Play

Open `index.html` in a modern browser, or serve this folder locally:

```powershell
python -m http.server 4173
```

Then visit `http://localhost:4173`.

## Publish on GitHub Pages

Create an empty public repository named `croc-run` at `https://github.com/new`. Do not add a README, license, or `.gitignore` on GitHub because this folder already contains them.

From this folder, run:

```powershell
git config user.name "richeu"
git config user.email "YOUR_GITHUB_EMAIL"
git commit -m "Publish Croc Run"
git remote add origin https://github.com/richeu/croc-run.git
git push -u origin main
```

Then open the repository on GitHub and choose **Settings â†’ Pages â†’ Deploy from a branch â†’ main â†’ /(root) â†’ Save**. The published game will be available at:

`https://richeu.github.io/croc-run/`

Future updates only require:

```powershell
git add .
git commit -m "Update Croc Run"
git push
```

## Controls

- Keyboard: `Space`, `↑`, or `W`
- Mouse: click the game or **JUMP** button
- Touch: tap the game or **JUMP** button

The explorer runs automatically. Five relics can change a run: golden boots increase jump height, aqua relics permit temporary water walking, totem guards absorb one land-hazard hit, feathers provide a renewable mid-air jump, and golden idols double landing score. The crocodiles have long articulated jaws: they open while the explorer runs across their armored backs, then close as he reaches the skull and snout. Landing produces recoil and a splash without turning them into unfair traps.

The route streams procedurally without an endpoint. Every gap is constrained by the complete held-jump arc, while a separate minimum-gap calculation prevents the player from walking or passively falling between platforms. Difficult gaps occupy about four percent of generated surfacesâ€”roughly 2.6 times their previous frequencyâ€”without an on-screen jump indicator. Visible landing brackets reveal only the optional perfect-scoring zone.

Courses are deterministic and organized into repeating challenge phases: introduction, rhythm, challenge, reward, and recovery. Phase-aware running speed gradually climbs from roughly 220 to 253 pixels per second and eases during recovery sections; gap validation uses the faster of the two adjoining surfaces. Shorter land sections now contain substantially more deterministic roots, rocks, and spike beds. Start a random expedition, enter a custom seed, play the date-based daily expedition, or replay the previous seed. Holding jump produces the full arc; releasing early creates a short hop. Precise landings build a visible score multiplier.

Missing a platform now triggers a splash as soon as the explorer touches the river. Results appear quickly, and the same jump input immediately starts another expedition. Land hazards use a separate jungle-strike result message.

## Procedural validation

The validator uses the same generator module as the game. Its default run checks 300 seeds, 150,000 chunks, determinism, phase coverage, speed metadata, low-hazard placement, geometry, and every generated gap:

```powershell
node validate-course.js
```

Pass custom seed and chunk counts as the first two arguments, for example `node validate-course.js 1000 1000`.

Progress and best distance are stored locally in the browser. The game includes an original looping 16-bit expedition theme with chip percussion and a short five-note death jingle with separate water and land variations. All music and sound effects can be toggled with the note button.
