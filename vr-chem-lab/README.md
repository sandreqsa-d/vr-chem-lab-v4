# Acid-Base VR Lab

HCl + NaOH neutralization on your real desk (camera see-through) or in a virtual lab.

## Run it
**Phone (needs internet):** drag this folder onto https://app.netlify.com/drop, open the https link on the phone.
Sign in to Netlify to keep the site. Firebase also works: `npx firebase-tools deploy --only hosting --project YOUR_PROJECT_ID`.

**Computer (needs Node.js):** double-click `start-windows.bat` or `start-mac.command` (or run `node serve.js`).
If macOS blocks the file: System Settings > Privacy & Security > Open Anyway.

## Two ways to use it
**Without glasses (hold in hand):** the lab is fixed on the screen over the camera picture, so it stays steady.
Point the phone at the desk, landscape. Drag a bottle to the beaker, or tap the bottle then the beaker.
Pinching in front of the camera with your free hand also works.

**With VR glasses:** look at a clear spot, then pinch or hold still for the countdown to place the lab.
Pinch = grab, open hand = let go. Pinch and hold on a button (or look at it) to press it.

Untick "Use camera" for the virtual lab with all three modules.

## Hand tracking check
The start screen shows "Hand tracking ready (background mode)" or "(basic mode)", or the reason it failed.
Basic mode is the automatic fallback and is less smooth.

## Experiment flow
Briefing, colour prediction, acid, base in doses, results.

## Limits
- Glasses mode follows head turns, not head movement. Stay seated.
- The desk is not detected. Position comes from the "eyes above desk" setting.
- One camera: no depth sensing.
- Glasses must leave the rear camera uncovered for hand tracking.
- The hand tracker downloads from jsDelivr and Google on first load.

## Tuning
Object size `AR_SCALE`, carry height `CARRY` (js/experiment.js). Pinch thresholds (js/hands.js).
Dwell time `DWELL` (js/vr.js). Doses (js/chem.js).

## Tests
`python3 tests/e2e.py` (virtual lab), `python3 tests/e2e_desk.py` (desk mode, fake camera, simulated hand).
