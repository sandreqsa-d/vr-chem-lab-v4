// Hand tracking runs here, off the main thread, so it never stalls rendering.
// Classic (not module) worker: MediaPipe loads its WebAssembly with importScripts.
// If anything here fails, hands.js falls back to tracking on the main thread.
let model = null;

onmessage = async ({ data }) => {
  if (data.type === 'init') {
    try {
      const { FilesetResolver, HandLandmarker } = await import(data.cdn + '/vision_bundle.mjs');
      const files = await FilesetResolver.forVisionTasks(data.cdn + '/wasm');
      // Some phones create a GPU tracker that then fails on the first frame, so try one frame now.
      const make = async delegate => {
        const m = await HandLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: data.model, delegate }, runningMode: 'VIDEO', numHands: 1 });
        const blank = await createImageBitmap(new ImageData(64, 64));
        m.detectForVideo(blank, 1); blank.close();
        return m;
      };
      model = await make('GPU').catch(() => make('CPU'));
      postMessage({ type: 'ready' });
    } catch (e) { postMessage({ type: 'failed', message: String(e) }); }
    return;
  }
  try {
    postMessage({ type: 'result', landmarks: model.detectForVideo(data.bitmap, data.t).landmarks?.[0] || null });
  } catch (e) { postMessage({ type: 'error', message: String(e) }); }
  data.bitmap.close();
};
