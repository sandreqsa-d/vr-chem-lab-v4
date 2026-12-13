// js/hands.js — Wide-Angle 16:9 Webcam Capture & Anti-Flicker Dual-Hand Tracker
const VER = "0.10.14";
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const LONG_TAN = Math.tan((36 * Math.PI) / 180);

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
  get present() { return this.right.present || this.left.present; },
  get pinch() { return this.right.present ? this.right.pinch : this.left.pinch; },
  get x() { return this.right.present ? this.right.x : this.left.x; },
  get y() { return this.right.present ? this.right.y : this.left.y; },
  get points() { return this.right.present ? this.right.points : this.left.points; },

  aspect: 16 / 9,
  video: null,
  mirror: true,
  useRearCamera: false,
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
          minHandDetectionConfidence: 0.30,
          minHandPresenceConfidence: 0.28,
          minTrackingConfidence: 0.28,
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

      // Request wide 16:9 sensor view so laptop webcams don't crop off the left/right edges!
      const constraints = this.useRearCamera
        ? {
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 720 },
              aspectRatio: { ideal: 16 / 9 },
            },
          }
        : {
            audio: false,
            video: {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              aspectRatio: { ideal: 16 / 9 },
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

      // Enlarge the webcam preview box slightly on PC so you always see where your hands are in frame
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
    if (v.currentTime === this._lastVideoTime || now - this._last < 26) return;
    this._lastVideoTime = v.currentTime;
    this._last = now;

    try {
      const res = this._model.detectForVideo(v, now);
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
      const side = this.mirror ? (rawSide === "Left" ? "Right" : "Left") : rawSide;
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
      if (now - slot._seen > 750) {
        slot.present = false;
        slot.pinch = false;
        slot.points = null;
      }
      return;
    }
    const dist = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
    const palmSize = dist(0, 9) || 0.1;
    const ratio = dist(4, 8) / palmSize;
    slot.pinch = slot.pinch ? ratio < 0.65 : ratio < 0.45;

    const x = (lm[4].x + lm[8].x) * 0.5;
    const y = (lm[4].y + lm[8].y) * 0.5;
    const rawDepth = Math.min(1, Math.max(0, (palmSize - 0.06) / 0.18));

    const delta = Math.hypot(x - slot.x, y - slot.y);
    const k = !slot.present ? 1 : delta < 0.004 ? 0.16 : delta < 0.025 ? 0.36 : 0.65;

    slot.x += (x - slot.x) * k;
    slot.y += (y - slot.y) * k;
    slot.depth += (rawDepth - slot.depth) * (k * 0.75);
    slot.points =
      slot.present && slot.points
        ? lm.map((p, i) => ({
            x: slot.points[i].x + (p.x - slot.points[i].x) * k,
            y: slot.points[i].y + (p.y - slot.points[i].y) * k,
            z: (slot.points[i].z || 0) + ((p.z || 0) - (slot.points[i].z || 0)) * k,
          }))
        : lm;
    slot.present = true;
    slot._seen = now;
  },
};