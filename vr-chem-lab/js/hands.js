// js/hands.js — Fixed Handedness, Strict Pinch/Fist Thresholds & Smooth Low-Lag Tracking
const VER = "0.10.14";
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const LONG_TAN = Math.tan((42 * Math.PI) / 180);

class OneEuroFilter1D {
  constructor(minCutoff = 1.15, beta = 0.045, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
  _alpha(dt, cutoff) {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(dt, 1e-4));
  }
  filter(tMs, x) {
    if (this.tPrev === null) {
      this.tPrev = tMs;
      this.xPrev = x;
      this.dxPrev = 0;
      return x;
    }
    const dt = Math.max((tMs - this.tPrev) / 1000, 1e-4);
    this.tPrev = tMs;

    const dx = (x - this.xPrev) / dt;
    const aD = this._alpha(dt, this.dCutoff);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    this.dxPrev = dxHat;

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = this._alpha(dt, cutoff);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    return xHat;
  }
}

function makeHandSlot(side) {
  return {
    side,
    present: false,
    pinch: false,
    fistPalmUp: false,
    x: side === "Left" ? 0.35 : 0.65,
    y: 0.55,
    depth: 0.5,
    points: null,
    _seen: 0,
    _fx: new OneEuroFilter1D(1.1, 0.045),
    _fy: new OneEuroFilter1D(1.1, 0.045),
    _fd: new OneEuroFilter1D(0.95, 0.035),
    _fPts: Array.from({ length: 21 }, () => ({
      x: new OneEuroFilter1D(1.3, 0.05),
      y: new OneEuroFilter1D(1.3, 0.05),
      z: new OneEuroFilter1D(1.0, 0.04),
    })),
  };
}

export const hands = {
  status: "off",
  left: makeHandSlot("Left"),
  right: makeHandSlot("Right"),
  get present() { return this.right.present || this.left.present; },
  get pinch() { return this.right.present ? this.right.pinch : this.left.pinch; },
  get x() { return this.right.present ? this.right.x : this.left.x; },
  get y() { return this.right.present ? this.right.y : this.left.y; },
  get points() { return this.right.present ? this.right.points : this.left.points; },

  aspect: 16 / 9,
  video: null,
  mirror: true,
  useRearCamera: false,
  inferenceMs: 0,
  _stream: null,
  _model: null,
  _loading: null,
  _last: 0,
  _lastVideoTime: -1,
  error: "",

  tanX() { return this.aspect >= 1 ? LONG_TAN : LONG_TAN * this.aspect; },
  tanY() { return this.tanX() / this.aspect; },

  preload() {
    if (this._model) return Promise.resolve(this._model);
    if (this._loading) return this._loading;

    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Timed out downloading MediaPipe WASM/model")), 12000)
    );

    const loadTask = (async () => {
      const { FilesetResolver, HandLandmarker } = await import(`${CDN}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
      const make = (delegate) =>
        HandLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL, delegate },
          runningMode: "VIDEO",
          numHands: 2,
          minHandDetectionConfidence: 0.34,
          minHandPresenceConfidence: 0.32,
          minTrackingConfidence: 0.32,
        });
      try {
        this._model = await make("GPU");
      } catch {
        this._model = await make("CPU");
      }
      return this._model;
    })();

    this._loading = Promise.race([loadTask, timeout]).catch((e) => {
      this._loading = null;
      this.error = String(e?.message || e);
      throw e;
    });

    return this._loading;
  },

  async startCamera() {
    if (this.video && this.video.srcObject && this.video.readyState >= 2) return true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera API unavailable (requires HTTPS or localhost).");
      }
      this._stream?.getTracks().forEach((t) => t.stop());

      // Uncropped 640x480 ideal avoids aggressive zoom/cropping on laptop webcams and phones
      const constraints = this.useRearCamera
        ? {
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
          }
        : {
            audio: false,
            video: {
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
          };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings?.() || {};

      const v = document.createElement("video");
      v.setAttribute("playsinline", "");
      v.setAttribute("muted", "");
      v.setAttribute("autoplay", "");
      v.playsInline = true;
      v.muted = true;
      v.srcObject = stream;

      await new Promise((resolve, reject) => {
        v.onloadedmetadata = () => resolve();
        v.onerror = (err) => reject(err);
        setTimeout(() => resolve(), 1500);
      });
      await v.play();

      this._stream = stream;
      this.video = v;
      this.aspect = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
      this.mirror = settings.facingMode ? settings.facingMode !== "environment" : !this.useRearCamera;

      const pip = document.getElementById("camPip");
      if (pip) {
        pip.srcObject = stream;
        pip.style.transform = this.mirror ? "scaleX(-1)" : "none";
        pip.style.display = "block";
        pip.style.width = "210px";
        pip.style.height = "118px";
        pip.style.border = "2px solid rgba(56, 189, 248, 0.7)";
        pip.play().catch(() => {});
      }
      return true;
    } catch (e) {
      this.error = String(e?.message || e);
      return false;
    }
  },

  async start(useRear = false) {
    if (this.status === "on" || this.status === "loading") return;
    this.useRearCamera = useRear;
    this.status = "loading";

    try {
      const camOk = await this.startCamera();
      if (!camOk) {
        this.status = "unavailable";
        return;
      }
      await this.preload();
      this.status = "on";
    } catch (e) {
      this.error = String(e?.message || e);
      this.status = "unavailable";
    }
  },

  stop() {
    this._stream?.getTracks().forEach((t) => t.stop());
    this._stream = null;
    this.video = null;
    this._lastVideoTime = -1;
    this.status = "off";
    this.left = makeHandSlot("Left");
    this.right = makeHandSlot("Right");
    const pip = document.getElementById("camPip");
    if (pip) {
      pip.srcObject = null;
      pip.style.display = "none";
    }
  },

  update(now) {
    const v = this.video;
    if (!v || this.status !== "on" || !this._model || v.readyState < 2) return;
    if (v.videoWidth && v.videoHeight) this.aspect = v.videoWidth / v.videoHeight;
    if (v.currentTime === this._lastVideoTime || now - this._last < 22) return;
    this._lastVideoTime = v.currentTime;
    this._last = now;

    try {
      const t0 = performance.now();
      const res = this._model.detectForVideo(v, now);
      this.inferenceMs = performance.now() - t0;
      this._result(
        res.landmarks || [],
        (res.handednesses || []).map((h) => h?.[0]?.categoryName || "Right"),
        now
      );
    } catch {}
  },

  _result(landmarksList, handednessList, now) {
    let leftLm = null;
    let rightLm = null;

    landmarksList.forEach((rawLm, idx) => {
      if (!rawLm || rawLm.length < 21) return;
      const lm = this.mirror ? rawLm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })) : rawLm;
      const rawSide = handednessList[idx] || (lm[0].x < 0.5 ? "Left" : "Right");
      // Keep anatomical Left/Right consistent without double-inverting
      const side = rawSide === "Left" ? "Left" : "Right";

      if (side === "Left" && !leftLm) leftLm = lm;
      else if (side === "Right" && !rightLm) rightLm = lm;
      else if (!leftLm) leftLm = lm;
      else if (!rightLm) rightLm = lm;
    });

    this._consumeSlot(this.left, leftLm, this.aspect, now);
    this._consumeSlot(this.right, rightLm, this.aspect, now);
  },

  _consumeSlot(slot, lm, aspect, now) {
    if (!lm) {
      if (now - slot._seen > 450) {
        slot.present = false;
        slot.pinch = false;
        slot.fistPalmUp = false;
        slot.points = null;
        slot._fx.reset();
        slot._fy.reset();
        slot._fd.reset();
        slot._fPts.forEach((fp) => { fp.x.reset(); fp.y.reset(); fp.z.reset(); });
      }
      return;
    }

    const dist = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
    const palmSize = Math.max(dist(0, 9), 0.06);

    // Strict pinch: thumb tip (4) and index tip (8) must truly meet
    const pinchRatio = dist(4, 8) / palmSize;
    slot.pinch = slot.pinch ? pinchRatio < 0.32 : pinchRatio < 0.24;

    // Strict fist: all 4 fingertips curled toward palm AND NOT pinching
    const tips = [8, 12, 16, 20];
    const mcps = [5, 9, 13, 17];
    let curled = 0;
    for (let i = 0; i < 4; i++) {
      if (dist(tips[i], 0) < dist(mcps[i], 0) * 0.86) curled++;
    }
    const isPalmUp =
      lm[0].y > lm[9].y + 0.01 &&
      Math.abs(lm[5].x - lm[17].x) * aspect > palmSize * 0.5;
    slot.fistPalmUp = !slot.pinch && pinchRatio > 0.34 && curled === 4 && isPalmUp;

    const rawX = (lm[4].x + lm[8].x) * 0.5;
    const rawY = (lm[4].y + lm[8].y) * 0.5;
    const rawDepth = Math.min(1, Math.max(0, (palmSize - 0.065) / 0.145));

    slot.x = slot._fx.filter(now, rawX);
    slot.y = slot._fy.filter(now, rawY);
    slot.depth = slot._fd.filter(now, rawDepth);

    slot.points = lm.map((p, i) => ({
      x: slot._fPts[i].x.filter(now, p.x),
      y: slot._fPts[i].y.filter(now, p.y),
      z: slot._fPts[i].z.filter(now, p.z || 0),
    }));

    slot.present = true;
    slot._seen = now;
  },
};