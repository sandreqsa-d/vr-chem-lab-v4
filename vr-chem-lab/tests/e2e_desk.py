# Real-desk (camera see-through) mode with a fake camera and simulated hand landmarks.
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

FEED = '''() => {
  const L = __lab, E = L.scenes.experiment, T = L.THREE;
  L.hands.update = () => {};  L.hands.status = 'on';
  // aim the simulated fingertips at a point given in table space
  window.hand = (lx, ly, lz, pinch) => {
    E.table.updateMatrixWorld();
    const v = E.table.localToWorld(new T.Vector3(lx, ly, lz)).sub(new T.Vector3(0, 1.6, 0))
      .applyQuaternion(L.vr.head.quaternion.clone().invert());
    const x = .5 + (v.x / -v.z) / (2 * L.hands.tanX()), y = .5 - (v.y / -v.z) / (2 * L.hands.tanY());
    const lm = Array.from({length: 21}, () => ({x, y}));
    lm[0] = {x, y: y + .2}; lm[9] = {x, y: y + .05};
    lm[4] = {x: x - (pinch ? .004 : .06), y}; lm[8] = {x: x + (pinch ? .004 : .06), y};
    clearInterval(window.iv);
    const feed = () => L.hands.consume(lm, L.hands.aspect, performance.now()); feed(); window.iv = setInterval(feed, 60);
  };
}'''

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
                                '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    for headset in (False, True):
        ctx = b.new_context(viewport={'width': 960, 'height': 440}, permissions=['camera'])
        page = ctx.new_page(); errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route('https://**', lambda r: r.abort())
        page.goto(f'http://127.0.0.1:{srv.server_port}/index.html?test'); page.wait_for_function('window.__lab')
        page.click('#startGlasses' if headset else '#startHand'); page.wait_for_function('__lab.running'); wait = page.wait_for_timeout
        S = '__lab.scenes.experiment.state'; P = '__lab.scenes.experiment.placing'
        def shot(n):
            if SHOTS: page.screenshot(path=f'{SHOTS}/{n}-{"vr" if headset else "flat"}.png')
        def phase(n): page.wait_for_function(f'{S}.phase === "{n}" && !{S}.pouring', timeout=60000)
        def pos(i): return page.evaluate(f'__lab.scenes.experiment.items[{i}].position.toArray()')
        def tap(i):
            xy = page.evaluate(f'''() => {{ const o = __lab.vr.selectables().find(o => o.userData.id === "{i}");
              if (!o) return null; __lab.vr.head.updateMatrixWorld();
              const v = o.getWorldPosition(new __lab.THREE.Vector3()).project(__lab.vr.head);
              return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }}''')
            assert xy, f'{i} not selectable'; page.mouse.click(*xy); wait(500)

        wait(600); shot('10-placing')
        if headset:
            assert page.evaluate(f'{P}.on'), 'glasses mode must not place instantly'
            page.wait_for_function(f'!{P}.on', timeout=30000)       # hold still to place
        else:
            assert not page.evaluate(f'{P}.on'), 'handheld needs no placing'
        table = page.evaluate('__lab.scenes.experiment.table.position.toArray()')
        assert abs(table[1] - 1.15) < 1e-6, table
        wait(600); shot('11-placed')
        if not headset:
            # finger controls: press Begin, predict, drag the bottle to the beaker
            def screen(x, y, z):
                return page.evaluate(f'''() => {{ const E = __lab.scenes.experiment; __lab.vr.head.updateMatrixWorld(); E.table.updateMatrixWorld();
                  const v = E.table.localToWorld(new __lab.THREE.Vector3({x},{y},{z})).project(__lab.vr.head);
                  return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }}''')
            tap('main'); phase('predict'); shot('11b-predict'); tap('guess1'); phase('pickAcid')
            page.mouse.move(*screen(-.43, .11, 0)); page.mouse.down()
            for k in range(1, 9):
                page.mouse.move(*screen(-.43 + .043 * k, .11, 0)); wait(150)
            wait(500); shot('12-holding'); phase('pickBase'); page.mouse.up(); wait(1500)
            assert abs(pos(1)[1] - .11) < 1e-6, pos(1)
            # tap controls: tap the bottle, then the beaker
            tap('base'); phase('pourBase'); tap('beaker')
            page.wait_for_function(f'{S}.dose === 1 && !{S}.pouring', timeout=60000)
            print('touch drag and tap ok')
            page.evaluate('__lab.scenes.experiment.reset()')
        # all three modules are reachable in camera mode too
        if headset:
            for m in ('world', 'path', 'experiment'):
                page.evaluate('__lab.vr.setLook(Math.PI, 0)'); wait(400)
                assert page.evaluate(f'__lab.lookAt("nav-{m}")'), m
                page.wait_for_function(f'__lab.current === "{m}"', timeout=30000); wait(700)
                shot(f'15-{m}')
            page.evaluate('__lab.vr.setLook(0, -0.7)'); wait(500)
        else:
            for m in ('world', 'path', 'experiment'):
                page.click(f'#tabs button[data-go="{m}"]'); wait(900); assert page.evaluate('__lab.current') == m
                shot(f'15-{m}')
        print('modules ok')
        page.evaluate(FEED)
        def hand(x, y, z, pinch): page.evaluate(f'hand({x},{y},{z},{str(pinch).lower()})'); wait(900)
        def move(tx, tz, pinch):
            o = page.evaluate(f'{S}.offset.toArray()'); hand(tx - o[0], .45, tz - o[2], pinch)

        # pinch and hold on a button presses it
        m = page.evaluate('__lab.vr.selectables().find(o=>o.userData.id==="main").position.toArray()')
        hand(*m, False); hand(*m, True); phase('predict'); hand(*m, False)
        g = page.evaluate('__lab.vr.selectables().find(o=>o.userData.id==="guess1").position.toArray()')
        hand(*g, True); phase('pickAcid'); hand(*g, False)
        hand(-.43, .11, 0, False); hand(-.43, .11, 0, True); phase('pourAcid')
        assert abs(pos(1)[0] + .43) < .03 and abs(pos(1)[2]) < .03, f'bottle jumped: {pos(1)}'
        if headset: shot('12-holding')
        move(0, 0, True); phase('pickBase'); move(-.65, .15, True); move(-.65, .15, False); wait(1500)
        a = pos(1); assert abs(a[0] + .65) < .08 and abs(a[2] - .15) < .08 and abs(a[1] - .11) < 1e-6, a
        hand(.43, .11, 0, False); hand(.43, .11, 0, True); phase('pourBase')
        for dose in range(4):
            move(.6, 0, True); move(0, 0, True)
            page.wait_for_function(f'{S}.dose === {dose+1} && !{S}.pouring', timeout=60000)
        phase('neutral'); shot('13-neutral')
        hist = page.evaluate(f'{S}.history.map(h => +h[1].toFixed(2))'); assert hist == [1, 1.48, 2.28, 3, 7], hist
        move(.6, .1, True); move(.6, .1, False)
        page.evaluate('clearInterval(window.iv); __lab.hands.present = false; __lab.hands.status = "off"'); wait(900)
        if headset:
            def gaze(i):
                page.evaluate('__lab.vr.setLook(Math.PI, 0)'); wait(300)
                assert page.evaluate(f'__lab.lookAt("{i}")'), i
                page.wait_for_function('__lab.vr.gaze.locked && __lab.vr.gaze.time === 0', timeout=30000); wait(200)
            gaze('main'); phase('takeaway'); gaze('second')
        else:
            tap('main'); phase('takeaway'); shot('14-results'); tap('second')
        page.wait_for_function('!__lab.running'); assert page.is_visible('#start')
        # switching to the virtual lab afterwards restores the bench layout
        page.uncheck('#camera'); page.click('#startGlasses'); page.wait_for_function('__lab.running'); wait(500)
        assert page.evaluate('__lab.current') == 'path'
        assert page.evaluate('__lab.scenes.experiment.table.position.z') == -1.5
        assert not errors, errors
        print('PASS desk mode,', 'headset' if headset else 'no headset'); ctx.close()
    b.close()
srv.shutdown()
