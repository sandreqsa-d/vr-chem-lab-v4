// Fast, low-latency dual-hand webcam tracker (MediaPipe HandLandmarker).
const VER = "0.10.14";
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const LONG_TAN = Math.tan((33 * Math.PI) / 180);

function makeHandSlot(side) {
  return {
    side,
    present: false,
    pinch: false,
    x: side === "Left" ? 0.35 : 0.65,
    y: 0.55,
    depth: 0.5,
    points: null,
    _seen: 0,
  };
}

export const hands = {
  status: "off",
  left: makeHandSlot("Left"),
  right: makeHandSlot("Right"),
  get present() {
    return this.right.present || this.left.present;
  },
  get pinch() {
    return this.right.present ? this.right.pinch : this.left.pinch;
  },
  get x() {
    return this.right.present ? this.right.x : this.left.x;
  },
  get y() {
    return this.right.present ? this.right.y : this.left.y;
  },
  get points() {
    return this.right.present ? this.right.points : this.left.points;
  },

  aspect: 4 / 3,
  video: null,
  mirror: true,
  _stream: null,
  _worker: null,
  _model: null,
  _errors: 0,
  engine: "",
  error: "",
  _loading: null,
  _busy: false,
  _last: 0,

  tanX() {
    return this.aspect >= 1 ? LONG_TAN : LONG_TAN * this.aspect;
  },
  tanY() {
    return this.tanX() / this.aspect;
  },

  preload() {
    return (this._loading ??= this._startWorker()
      .catch((e) => {
        console.warn("Worker fallback:", e);
        return this._startMain();
      })
      .catch((e) => {
        this._loading = null;
        this.error = String(e.message || e);
        throw e;
      }));
  },

  _startWorker() {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL("./handworker.js", import.meta.url));
      const timer = setTimeout(() => fail("timed out"), 45000);
      const fail = (why) => {
        clearTimeout(timer);
        worker.terminate();
        reject(new Error(why));
      };
      worker.onerror = (e) => fail(e.message || "worker error");
      worker.onmessage = ({ data }) => {
        if (data.type === "ready") {
          clearTimeout(timer);
          this._worker = worker;
          this.engine = "fast-worker";
          resolve();
        } else if (data.type === "failed") fail(data.message);
        else if (data.type === "result") {
          this._errors = 0;
          this._busy = false;
          this._result(data.landmarks, data.handedness);
        } else if (data.type === "error") {
          this._busy = false;
          this._trouble(data.message);
        }
      };
      worker.postMessage({ type: "init", cdn: CDN, model: MODEL });
    });
  },

  async _startMain() {
    const { FilesetResolver, HandLandmarker } = await import(
      `${CDN}/vision_bundle.mjs`
    );
    const files = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    const make = (delegate) =>
      HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.35,
        minHandPresenceConfidence: 0.35,
        minTrackingConfidence: 0.35,
      });
    this._model = await make("GPU").catch(() => make("CPU"));
    this.engine = "fast-main";
  },

  _trouble(why) {
    if (++this._errors < 3 || !this._worker) return;
    this._worker.terminate();
    this._worker = null;
    this._busy = false;
    this._errors = 0;
    this.status = "loading";
    this._loading = this._startMain();
    this._loading
      .then(() => {
        if (this.status === "loading") this.status = "on";
      })
      .catch((e) => {
        this._loading = null;
        this.error = String(e);
        this.status = "unavailable";
      });
  },

  _result(landmarksList = [], handednessList = []) {
    if (this.status !== "on") return;
    const now = performance.now();
    let leftLm = null;
    let rightLm = null;

    landmarksList.forEach((rawLm, idx) => {
      if (!rawLm) return;
      const lm = this.mirror
        ? rawLm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }))
        : rawLm;
      const rawSide = handednessList[idx] || (lm[0].x < 0.5 ? "Left" : "Right");
      const side = this.mirror
        ? rawSide === "Left"
          ? "Right"
          : "Left"
        : rawSide;
      if (side === "Left" && !leftLm) leftLm = lm;
      else if (side === "Right" && !rightLm) rightLm = lm;
      else if (!leftLm) leftLm = lm;
      else if (!rightLm) rightLm = lm;
    });

    this._consumeSlot(this.left, leftLm, this.aspect, now);
    this._consumeSlot(this.right, rightLm, this.aspect, now);
  },

  async startCamera() {
    if (this.video) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "user" },
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 60 },
        },
      });
      const v = document.createElement("video");
      v.playsInline = true;
      v.muted = true;
      v.srcObject = stream;
      await v.play();
      this._stream = stream;
      this.video = v;
      this.aspect = v.videoWidth / v.videoHeight || 4 / 3;
      const facing = stream.getVideoTracks()[0].getSettings?.().facingMode;
      this.mirror = facing !== "environment";
      return true;
    } catch (e) {
      console.warn("Camera unavailable:", e);
      return false;
    }
  },

  async start() {
    if (this.status === "on" || this.status === "loading") return;
    this.status = "loading";
    try {
      if (!(await this.startCamera())) throw new Error("no camera");
      await this.preload();
      if (this.status === "loading") this.status = "on";
    } catch (e) {
      this.status = "unavailable";
    }
  },

  stop() {
    this._stream?.getTracks().forEach((t) => t.stop());
    this._stream = this.video = null;
    this.status = "off";
    this.left = makeHandSlot("Left");
    this.right = makeHandSlot("Right");
    this._busy = false;
    this._errors = 0;
  },

  update(now) {
    const v = this.video;
    if (!v || this.status !== "on" || v.readyState < 2) return;
    if (v.videoWidth) this.aspect = v.videoWidth / v.videoHeight;

    if (!this._worker) {
      if (now - this._last < 28) return;
      this._last = now;
      try {
        const res = this._model.detectForVideo(v, now);
        this._result(
          res.landmarks || [],
          (res.handednesses || []).map((h) => h?.[0]?.categoryName || "Right"),
        );
      } catch {}
      return;
    }

    if (now - this._last < 16) return;
    if (this._busy) {
      if (now - this._last > 2500) {
        this._errors = 2;
        this._trouble("worker stalled");
      }
      return;
    }
    this._busy = true;
    this._last = now;
    const w = 256,
      h = Math.round(w / this.aspect);
    createImageBitmap(v, { resizeWidth: w, resizeHeight: h })
      .then((bitmap) =>
        this._worker?.postMessage({ type: "frame", bitmap, t: now }, [bitmap]),
      )
      .catch((e) => {
        this._busy = false;
        this._trouble(e);
      });
  },

  _consumeSlot(slot, lm, aspect, now) {
    if (!lm) {
      if (now - slot._seen > 350) {
        slot.present = false;
        slot.pinch = false;
        slot.points = null;
      }
      return;
    }
    const dist = (a, b) =>
      Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
    const palmSize = dist(0, 9) || 0.1;
    const ratio = dist(4, 8) / palmSize;
    slot.pinch = slot.pinch ? ratio < 0.58 : ratio < 0.42;

    const x = (lm[4].x + lm[8].x) / 2;
    const y = (lm[4].y + lm[8].y) / 2;
    const rawDepth = Math.min(1, Math.max(0, (palmSize - 0.1) / 0.22));

    const k = slot.present ? 0.55 : 1;
    slot.x += (x - slot.x) * k;
    slot.y += (y - slot.y) * k;
    slot.depth += (rawDepth - slot.depth) * k;
    slot.points =
      slot.present && slot.points
        ? lm.map((p, i) => ({
            x: slot.points[i].x + (p.x - slot.points[i].x) * k,
            y: slot.points[i].y + (p.y - slot.points[i].y) * k,
            z:
              (slot.points[i].z || 0) +
              ((p.z || 0) - (slot.points[i].z || 0)) * k,
          }))
        : lm;
    slot.present = true;
    slot._seen = now;
  },

  consume(lm, aspect, now) {
    this._consumeSlot(this.right, lm, aspect, now);
  },
};
