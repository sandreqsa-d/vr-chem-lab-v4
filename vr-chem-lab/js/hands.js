// Camera + single-hand gestures (MediaPipe HandLandmarker). Two gestures: PINCH = grab, OPEN = let go.
const VER = '0.10.14';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const LONG_TAN = Math.tan(33 * Math.PI / 180);  // half field of view of a typical phone main camera (long side)

export const hands = {
  status: 'off',            // tracking: off | loading | on | unavailable
  present: false, pinch: false, x: 0.5, y: 0.5, points: null, aspect: 4 / 3,
  video: null, mirror: false,
  _stream: null, _worker: null, _model: null, _errors: 0, engine: '', error: '', _loading: null, _busy: false, _last: 0, _seen: 0, _flip: 0,

  // Half-width / half-height of the camera image, as tangents of the view angle.
  tanX() { return this.aspect >= 1 ? LONG_TAN : LONG_TAN * this.aspect; },
  tanY() { return this.tanX() / this.aspect; },

  // Download the tracker early, so entering the lab is quick. Safe to call repeatedly.
  // Preferred: a background worker. Fallback: the main thread (slower, but works almost everywhere).
  preload() {
    return this._loading ??= this._startWorker()
      .catch(e => { console.warn('Background hand tracking failed:', e); return this._startMain(); })
      .catch(e => { this._loading = null; this.error = String(e.message || e); throw e; });
  },

  _startWorker() {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./handworker.js', import.meta.url));
      const timer = setTimeout(() => fail('timed out'), 45000);
      const fail = why => { clearTimeout(timer); worker.terminate(); reject(new Error(why)); };
      worker.onerror = e => fail(e.message || 'worker error');
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') { clearTimeout(timer); this._worker = worker; this.engine = 'background'; resolve(); }
        else if (data.type === 'failed') fail(data.message);
        else if (data.type === 'result') { this._errors = 0; this._busy = false; this._result(data.landmarks); }
        else if (data.type === 'error') { this._busy = false; this._trouble(data.message); }
      };
      worker.postMessage({ type: 'init', cdn: CDN, model: MODEL });
    });
  },

  async _startMain() {
    const { FilesetResolver, HandLandmarker } = await import(`${CDN}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    const make = delegate => HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 1 });
    this._model = await make('GPU').catch(() => make('CPU'));
    this.engine = 'basic';
  },

  /** Repeated failures while running: leave the worker and carry on in the main thread. */
  _trouble(why) {
    if (++this._errors < 3 || !this._worker) return;
    console.warn('Switching hand tracking to the main thread:', why);
    this._worker.terminate(); this._worker = null; this._busy = false; this._errors = 0;
    this.status = 'loading';
    this._loading = this._startMain();
    this._loading.then(() => { if (this.status === 'loading') this.status = 'on'; })
      .catch(e => { this._loading = null; this.error = String(e); this.status = 'unavailable'; });
  },

  _result(hand) {
    if (this.status !== 'on') return;
    if (hand && this.mirror) hand = hand.map(p => ({ x: 1 - p.x, y: p.y, z: p.z }));
    this.consume(hand, this.aspect, performance.now());
  },

  async startCamera() {
    if (this.video) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
      const v = document.createElement('video');
      v.playsInline = true; v.muted = true; v.srcObject = stream;
      await v.play();
      this._stream = stream; this.video = v;
      this.aspect = v.videoWidth / v.videoHeight || 4 / 3;
      // Laptop webcams face the user: mirror them so moving right moves right.
      const facing = stream.getVideoTracks()[0].getSettings?.().facingMode;
      this.mirror = facing === 'user' || (!facing && !matchMedia('(pointer: coarse)').matches);
      return true;
    } catch (e) { console.warn('Camera unavailable:', e); return false; }
  },

  async start() {
    if (this.status === 'on' || this.status === 'loading') return;
    this.status = 'loading';
    try {
      if (!await this.startCamera()) throw new Error('no camera');
      await this.preload();
      if (this.status === 'loading') this.status = 'on';
    } catch (e) {
      console.warn('Hand tracking unavailable:', e); this.status = 'unavailable';
    }
  },
  stop() {
    this._stream?.getTracks().forEach(t => t.stop()); this._stream = this.video = null;
    this.status = 'off'; this.present = this.pinch = false; this.points = null; this._flip = 0; this._busy = false; this._errors = 0;
  },

  // Called every frame.
  update(now) {
    const v = this.video;
    if (!v) return;
    if (v.videoWidth) this.aspect = v.videoWidth / v.videoHeight;   // changes when the phone rotates
    if (this.status !== 'on' || v.readyState < 2) return;
    if (!this._worker) {                       // main-thread fallback, run less often
      if (now - this._last < 90) return;
      this._last = now;
      try { this._result(this._model.detectForVideo(v, now).landmarks?.[0] || null); }
      catch (e) { console.warn('hand frame failed', e); }
      return;
    }
    if (now - this._last < 45) return;
    if (this._busy) { if (now - this._last > 4000) { this._errors = 2; this._trouble('worker stopped answering'); } return; }
    this._busy = true; this._last = now;
    const w = 480, h = Math.round(w / this.aspect);
    createImageBitmap(v, { resizeWidth: w, resizeHeight: h })
      .then(bitmap => this._worker?.postMessage({ type: 'frame', bitmap, t: now }, [bitmap]))
      .catch(e => { this._busy = false; this._trouble(e); });
  },

  consume(lm, aspect, now) {
    if (!lm) {                       // ride over short dropouts so a held beaker is not lost
      if (now - this._seen > 700) { this.present = this.pinch = false; this.points = null; this._flip = 0; }
      return;
    }
    const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
    const ratio = d(4, 8) / (d(0, 9) || 1);                      // thumb-index gap / palm length
    const want = this.pinch ? ratio < 0.55 : ratio < 0.38;       // hysteresis between grab and let go
    if (want === this.pinch) this._flip = 0;
    else if (++this._flip >= 2) { this.pinch = want; this._flip = 0; }  // two frames in a row

    // Adaptive smoothing (one-euro style): heavy when the hand is still, light when it moves fast.
    const x = (lm[4].x + lm[8].x) / 2, y = (lm[4].y + lm[8].y) / 2;
    const dt = Math.min(0.2, Math.max(0.016, (now - this._seen) / 1000));
    let k = 1;
    if (this.present) {
      const speed = Math.hypot(x - this.x, y - this.y) / dt;
      const cutoff = 1.2 + 6 * speed;
      k = 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    }
    this.x += (x - this.x) * k; this.y += (y - this.y) * k;
    this.points = this.present && this.points
      ? lm.map((p, i) => ({ x: this.points[i].x + (p.x - this.points[i].x) * k, y: this.points[i].y + (p.y - this.points[i].y) * k }))
      : lm;
    this.aspect = aspect; this.present = true; this._seen = now;
  }
};
