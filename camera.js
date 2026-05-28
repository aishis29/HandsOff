/* ===================================================================
   HandsOff — camera.js
   Runs inside camera.html (an extension page) embedded as an iframe.
   It loads MediaPipe Hands, classifies the user's hand gesture, and
   posts an action message up to the page's content script.

   The gesture classification + state machine below is ported almost
   verbatim from the original handsoff-test.html.
   =================================================================== */

(() => {
  'use strict';

  /* ---- display constants -------------------------------------------- */
  const W = 240, H = 180;            // canvas drawing size (px)

  /* ---- elements ----------------------------------------------------- */
  const promptScreen = document.getElementById('prompt');
  const stage        = document.getElementById('stage');
  const startBtn     = document.getElementById('startBtn');
  const promptVideo  = document.getElementById('promptVideo');
  const video        = document.getElementById('video');
  const canvas       = document.getElementById('canvas');
  const ctx          = canvas.getContext('2d');
  const loadingEl    = document.getElementById('loading');
  const stateEl      = document.getElementById('state');
  const actionEl     = document.getElementById('action');

  /* ---- runtime state ------------------------------------------------ */
  let hands    = null;
  let stream   = null;
  let running  = false;
  let rafId    = null;
  let lastSend = 0;

  // gesture state machine
  let state        = 'idle';   // idle -> listening -> (action) -> idle
  let fistFrames   = 0;
  let palmOverride = null;
  const FIST_FRAMES_NEEDED = 4; // hold a fist this many frames before firing

  /* ---- messaging ---------------------------------------------------- */

  // tell the page's content script what the video should do
  function sendAction(action) {
    parent.postMessage(
      { __handsoff: true, type: 'GESTURE_ACTION', action }, '*'
    );
  }

  // the content script tells us to shut down (widget closed)
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (d && d.__handsoff === true && d.type === 'STOP') stopCamera();
  });

  /* ---- small UI helpers --------------------------------------------- */

  function setState(s) {
    state = s;
    stateEl.textContent = s;
    stateEl.classList.toggle('active', s !== 'idle');
  }

  let actionTimer = null;
  function flashAction(label) {
    actionEl.textContent = label;
    actionEl.classList.add('active');
    clearTimeout(actionTimer);
    actionTimer = setTimeout(() => actionEl.classList.remove('active'), 1000);
  }

  // trigger() = the single spot where a gesture becomes a real effect:
  // it messages the video AND updates the widget UI.
  function trigger(action, label) {
    sendAction(action);
    flashAction(label);
    palmOverride = { text: label, until: Date.now() + 1100 };
  }

  /* ===================================================================
     Gesture classification  (unchanged logic from the original file)
     =================================================================== */
  const TIPS = [4, 8, 12, 16, 20];
  const PIPS = [3, 7, 11, 15, 19];

  function isExtended(lm, finger) {
    if (finger === 0) return Math.abs(lm[4].x - lm[9].x) > 0.08;
    return lm[TIPS[finger]].y < lm[PIPS[finger]].y - 0.02;
  }

  function handIsClean(lm, score) {
    if (score < 0.85) return false;
    const xs = lm.map(p => p.x);
    const ys = lm.map(p => p.y);
    if (Math.max(...xs) - Math.min(...xs) < 0.12) return false;
    if (Math.max(...ys) - Math.min(...ys) < 0.12) return false;
    if (Math.abs(lm[9].y - lm[0].y) < 0.06) return false;
    return true;
  }

  function classify(lm) {
    const e = [0, 1, 2, 3, 4].map(f => isExtended(lm, f));

    // open hand: all four fingers extended
    if (e[1] && e[2] && e[3] && e[4]) return 'open';

    // peace: index + middle only
    if (e[1] && e[2] && !e[3] && !e[4]) return 'peace';

    // all four fingers curled -> fist vs thumbs up/down
    if (!e[1] && !e[2] && !e[3] && !e[4]) {
      const thumbTipY = lm[4].y;
      const other = lm.filter((_, i) => i !== 4);
      const minY = Math.min(...other.map(p => p.y)); // top of the fist
      const maxY = Math.max(...other.map(p => p.y)); // bottom of the fist
      if (thumbTipY > maxY + 0.02) return 'thumb_down';
      if (thumbTipY < minY - 0.02) return 'thumb_up';
      return 'fist';
    }

    return 'unknown';
  }

  /* ===================================================================
     Per-frame results + state machine  (ported from the original file)
     =================================================================== */
  function onResults(results) {
    // Clear with a very subtle dark tint so the skeleton stays readable over the live feed
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.fillRect(0, 0, W, H);

    const hasHand =
      results.multiHandLandmarks && results.multiHandLandmarks.length > 0;

    if (!hasHand) {
      // hand left the frame while holding peace -> drop back to 1x
      if (state === 'peace_hold') trigger('SPEED_1X', '1x SPEED');
      setState('idle');
      return;
    }

    const lm    = results.multiHandLandmarks[0];
    const score = results.multiHandedness?.[0]?.score ?? 1;

    drawHand(lm);

    // floating label on the palm
    if (palmOverride && Date.now() < palmOverride.until) {
      drawPalmLabel(lm, palmOverride.text, '#7DF9AA');
    } else {
      palmOverride = null;
      if (state === 'listening')       drawPalmLabel(lm, 'LISTENING', '#7DF9AA');
      else if (state === 'peace_hold') drawPalmLabel(lm, '2x SPEED', '#ef4444');
    }

    if (!handIsClean(lm, score)) return;

    const gesture = classify(lm);

    // ---- state machine ----
    if (state === 'idle') {
      if (gesture === 'open') setState('listening');
      return;
    }

    if (state === 'listening') {
      if (gesture === 'open') { fistFrames = 0; return; }

      if (gesture === 'fist') {
        fistFrames++;
        if (fistFrames < FIST_FRAMES_NEEDED) return;  // wait for a stable fist
        fistFrames = 0;
        trigger('TOGGLE', 'PLAY / PAUSE');
        setState('idle');
        return;
      }
      fistFrames = 0;   // reset if it is not a fist

      if (gesture === 'peace') {
        trigger('SPEED_2X', '2x SPEED');
        setState('peace_hold');
        return;
      }
      if (gesture === 'thumb_up') {
        trigger('SEEK_FWD', '+10s');
        setState('idle');
        return;
      }
      if (gesture === 'thumb_down') {
        trigger('SEEK_BACK', '-10s');
        setState('idle');
        return;
      }
      return;  // unknown gesture -> stay listening
    }

    if (state === 'peace_hold') {
      if (gesture === 'peace') return;            // still holding -> stay 2x
      trigger('SPEED_1X', '1x SPEED');
      setState('idle');
      return;
    }
  }

  /* ---- drawing ------------------------------------------------------ */
  const CONNECTIONS = [
    [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],
    [0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],
    [0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17]
  ];

  function drawHand(lm) {
    ctx.strokeStyle = 'rgba(125,249,170,0.55)';
    ctx.lineWidth = 2;
    for (const [a, b] of CONNECTIONS) {
      ctx.beginPath();
      ctx.moveTo(lm[a].x * W, lm[a].y * H);
      ctx.lineTo(lm[b].x * W, lm[b].y * H);
      ctx.stroke();
    }
    for (const pt of lm) {
      ctx.beginPath();
      ctx.arc(pt.x * W, pt.y * H, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
    }
    for (const tip of TIPS) {
      ctx.beginPath();
      ctx.arc(lm[tip].x * W, lm[tip].y * H, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#7DF9AA';
      ctx.fill();
    }
  }

  function drawPalmLabel(lm, text, color) {
    const cx = ((lm[0].x + lm[5].x + lm[17].x) / 3) * W;
    const cy = ((lm[0].y + lm[5].y + lm[17].y) / 3) * H;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(-1, 1);                 // un-mirror the text
    ctx.font = '700 11px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  /* ===================================================================
     Startup / shutdown
     =================================================================== */

  // Start the camera preview immediately so the user sees themselves
  // on the prompt screen. We reuse this stream when START is clicked.
  async function startPreview() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: 'user' }
      });
      promptVideo.srcObject = stream;
      video.srcObject = stream;
    } catch (err) {
      // Camera denied — hide the preview video gracefully
      promptVideo.style.display = 'none';
      promptScreen.querySelector('.hint').textContent =
        'camera blocked — allow it, then reload';
    }
  }

  async function startCamera() {
    startBtn.disabled = true;
    startBtn.textContent = 'STARTING...';

    // 1. reuse the preview stream (already running), or request fresh
    if (!stream) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' }
        });
      } catch (err) {
        startBtn.disabled = false;
        startBtn.textContent = 'START';
        promptScreen.querySelector('.hint').textContent =
          'camera blocked - allow it, then try again';
        return;
      }
    }
    video.srcObject = stream;
    await video.play();

    // 2. swap to the live screen
    promptScreen.hidden = true;
    stage.hidden = false;
    loadingEl.style.display = 'flex';

    // 3. spin up MediaPipe Hands (files are bundled under vendor/hands/)
    hands = new Hands({ locateFile: (f) => 'vendor/hands/' + f });
    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 0,           // 0 = lite model: lighter on the CPU
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.6
    });
    hands.onResults((r) => {
      if (loadingEl.style.display !== 'none') loadingEl.style.display = 'none';
      onResults(r);
    });

    // 4. start the frame loop
    running = true;
    loop();
  }

  async function loop() {
    if (!running) return;
    const now = performance.now();
    // throttle to ~14 fps - plenty for gestures, easy on the battery
    if (now - lastSend > 70 && video.readyState >= 2) {
      lastSend = now;
      try { await hands.send({ image: video }); }
      catch (e) { /* ignore transient frame errors */ }
    }
    rafId = requestAnimationFrame(loop);
  }

  function stopCamera() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
  }

  startBtn.addEventListener('click', startCamera);

  // Show the live camera feed immediately on the prompt screen
  startPreview();
})();
