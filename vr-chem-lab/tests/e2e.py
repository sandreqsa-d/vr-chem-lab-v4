# End-to-end run: python3 tests/e2e.py  (needs Playwright + Chromium)
import functools, http.server, math, os, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/index.html?test'

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    page = b.new_page(viewport={'width': 960, 'height': 480})
    errors = []
    page.route('https://**', lambda r: r.abort())     # offline: gaze flow must not need the CDN
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: m.type == 'error' and 'net::ERR_' not in m.text and errors.append(m.text))
    page.goto(URL); page.wait_for_function('window.__lab')
    page.uncheck('#camera'); page.click('#startGlasses'); page.wait_for_function('__lab.running')
    wait = page.wait_for_timeout
    def shot(n):
        if SHOTS: page.screenshot(path=f'{SHOTS}/{n}.png')
    def gaze(i):
        """Look away, then stare at a target until the dwell ring fires."""
        page.evaluate('__lab.lookAway()'); wait(300)
        assert page.evaluate(f'__lab.lookAt("{i}")'), f'{i} not selectable'
        page.wait_for_function(f'__lab.vr.gaze.locked?.userData && __lab.vr.gaze.time === 0', timeout=30000)
        wait(150)
    S = '__lab.scenes.experiment.state'
    def phase(n):
        page.wait_for_function(f'{S}.phase === "{n}" && !{S}.pouring', timeout=60000)
    def look(yaw, pitch): page.evaluate(f'__lab.vr.setLook({yaw},{pitch})'); wait(500)

    def resting(label):
        """Looking straight ahead must never be on a button."""
        look(0, 0); assert page.evaluate('__lab.vr.gaze.target === null'), f'resting gaze hits a target: {label}'
    resting('path intro')
    # module 1: quiz, one right and one wrong -> start at step 2
    look(0, 0); shot('01-path')
    gaze('quizStart'); gaze('answer0'); gaze('answer0'); look(0, 0)
    assert page.evaluate('__lab.scenes.path.result') == 1; resting('quiz result'); shot('02-quiz-result')
    gaze('step1'); gaze('next'); gaze('next'); assert page.evaluate('__lab.current') == 'experiment'
    # module 2
    gaze('nav-world'); gaze('topic1'); resting('world'); shot('03-world')
    # module 3, gaze only
    gaze('nav-experiment'); resting('ready'); look(0, -0.1); shot('04-ready')
    gaze('main'); phase('predict'); resting('predict'); gaze('guess1'); phase('pickAcid'); gaze('acid'); gaze('beaker'); phase('pickBase')
    look(0, -0.15); shot('05-acid')
    gaze('base')
    for dose in range(4):
        gaze('beaker'); page.wait_for_function(f'{S}.dose === {dose+1} && !{S}.pouring', timeout=60000)
    phase('neutral'); resting('neutral'); look(0, -0.1); shot('06-neutral')
    hist = page.evaluate(f'{S}.history.map(h => +h[1].toFixed(2))')
    print('gaze pH history:', hist); assert hist == [1.0, 1.48, 2.28, 3.0, 7.0]
    gaze('beaker'); phase('over'); assert abs(page.evaluate(f'{S}.history.at(-1)[1]') - 10.996) < 0.01
    gaze('main'); phase('takeaway'); resting('takeaway'); look(0, 0); shot('07-takeaway')
    gaze('main'); phase('ready')

    # module 3 again, driven by simulated hand landmarks (camera + MediaPipe not exercised)
    gaze('main'); gaze('guess1'); phase('pickAcid'); page.evaluate('__lab.lookAway()')
    page.evaluate('__lab.vr.setLook(0,0)')
    page.evaluate('''() => {
      const h = __lab.hands; h.status = 'on';
      window.hand = (wx, wy, pinch) => {          // world point on the bench plane -> camera coords
        const T = Math.tan(33*Math.PI/180)*1.25, d = 1.38, a = 4/3;
        const x = .5 + (wx/d)/(2*T), y = .5 - ((wy-1.6)/d)*a/(2*T);
        const lm = Array.from({length:21}, () => ({x, y}));
        lm[0] = {x, y:y+.2}; lm[9] = {x, y:y+.05};
        lm[4] = {x:x-(pinch?.004:.06), y}; lm[8] = {x:x+(pinch?.004:.06), y};
        clearInterval(window.iv); const feed = () => h.consume(lm, a, performance.now()); feed(); window.iv = setInterval(feed, 60);
      };
    }''')
    def hand(x, y, pinch): page.evaluate(f'hand({x},{y},{str(pinch).lower()})'); wait(900)
    def move(tx, wy, pinch):
        """Move the HELD object to table x = tx, world height wy (it keeps the offset it was grabbed with)."""
        o = page.evaluate(f'{S}.offset.toArray()'); hand(tx - o[0], wy - o[1], pinch)
    look(0, 0)
    hand(-0.43, 1.06, False); hand(-0.43, 1.06, True); phase('pourAcid')
    pos = page.evaluate('__lab.scenes.experiment.items[1].position.toArray()')
    assert abs(pos[0] + 0.43) < 0.03, f'bottle jumped when grabbed: {pos}'
    move(-0.7, 1.45, True); shot('08-hand-holding')
    move(0, 1.45, True); phase('pickBase'); hand(0.6, 1.3, False)
    hand(0.43, 1.06, False); hand(0.43, 1.06, True); phase('pourBase')
    for dose in range(4):
        move(0.65, 1.45, True); move(0, 1.45, True)
        page.wait_for_function(f'{S}.dose === {dose+1} && !{S}.pouring', timeout=60000)
    phase('neutral'); print('hand run reached neutral')
    # opening the hand lets go: the bottle stays where it was released and drops to the bench
    page.evaluate('clearInterval(window.iv); __lab.hands.present=false; __lab.scenes.experiment.reset()')
    look(0, 0); gaze('main'); gaze('guess1'); phase('pickAcid'); look(0, 0)
    hand(-0.43, 1.06, False); hand(-0.43, 1.06, True); phase('pourAcid'); move(-0.7, 1.35, True); move(-0.7, 1.35, False)
    phase('pickAcid'); wait(1500)
    pos = page.evaluate('__lab.scenes.experiment.items[1].position.toArray()')
    assert abs(pos[0] + 0.7) < 0.08 and abs(pos[1] - 0.11) < 0.001, pos
    # the beaker itself can be grabbed and moved
    hand(0, 1.15, False); hand(0, 1.15, True); move(0.2, 1.4, True); move(0.2, 1.4, False); wait(1500)
    pos = page.evaluate('__lab.scenes.experiment.items[0].position.toArray()')
    assert abs(pos[0] - 0.2) < 0.08 and pos[1] == 0, pos
    print('let go keeps position; beaker movable')
    page.evaluate('clearInterval(window.iv); __lab.hands.status="off"; __lab.hands.present=false')
    # finish -> end session from inside VR
    page.evaluate('__lab.scenes.experiment.reset()')
    gaze('main'); gaze('guess1'); gaze('acid'); gaze('beaker'); phase('pickBase'); gaze('base')
    for dose in range(4):
        gaze('beaker'); page.wait_for_function(f'{S}.dose === {dose+1} && !{S}.pouring', timeout=60000)
    gaze('main'); gaze('second')
    page.wait_for_function('!__lab.running'); assert page.is_visible('#start'); print('end session ok')
    print('draw calls:', page.evaluate('(()=>{__lab.vr.state.stereo=false;__lab.vr.render();return __lab.vr.renderer.info.render.calls})()'))
    assert not errors, errors
    print('PASS')
    b.close()
srv.shutdown()
