/* ===================================================================
   HandsOff — content.js
   Runs on every web page. Its three jobs:
     1. Notice when a real video starts playing on the page.
     2. Inject the floating camera widget (an iframe -> camera.html).
     3. Receive gesture messages from the widget and apply them to
        the video that is currently on screen.
   =================================================================== */

(() => {
  'use strict';

  const WIDGET_ID = 'handsoff-widget-root';

  let widget    = null;   // the floating wrapper <div>
  let iframe    = null;   // the camera.html iframe inside it
  let injected  = false;  // is the widget on the page right now?
  let dismissed = false;  // did the user close it on purpose?
  let enabled   = true;   // master on/off (controlled from the popup)
  let watching  = false;  // have we already wired up the detectors?

  /* ---- video helpers ------------------------------------------------ */

  function allVideos() {
    return Array.from(document.querySelectorAll('video'));
  }

  // Picks the video the user is most likely watching:
  // a playing video wins over a paused one; among those, the biggest.
  function activeVideo() {
    const vids = allVideos().filter(v => v.readyState >= 1);
    if (!vids.length) return null;
    vids.sort((a, b) => {
      const ap = (!a.paused && !a.ended) ? 1 : 0;
      const bp = (!b.paused && !b.ended) ? 1 : 0;
      if (ap !== bp) return bp - ap;
      return (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight);
    });
    return vids[0];
  }

  function aVideoIsPlaying() {
    return allVideos().some(
      v => !v.paused && !v.ended && v.readyState > 2 && v.duration > 1
    );
  }

  /* ---- turn a gesture into a real effect on the video --------------- */

  function applyAction(action) {
    const v = activeVideo();
    if (!v) return;
    switch (action) {
      case 'TOGGLE':
        if (v.paused) v.play().catch(() => {});
        else v.pause();
        break;
      case 'SPEED_2X':  v.playbackRate = 2; break;
      case 'SPEED_1X':  v.playbackRate = 1; break;
      case 'SEEK_FWD':
        v.currentTime = Math.min(v.duration || 1e9, v.currentTime + 10);
        break;
      case 'SEEK_BACK':
        v.currentTime = Math.max(0, v.currentTime - 10);
        break;
    }
  }

  /* ---- the floating widget ----------------------------------------- */

  function buildWidget() {
    if (document.getElementById(WIDGET_ID)) return;

    // wrapper -------------------------------------------------------
    widget = document.createElement('div');
    widget.id = WIDGET_ID;
    Object.assign(widget.style, {
      position: 'fixed', right: '20px', bottom: '20px',
      width: '240px', zIndex: '2147483647',
      borderRadius: '10px', overflow: 'hidden',
      boxShadow: '0 8px 30px rgba(0,0,0,0.45)',
      background: '#0d0d0d', userSelect: 'none',
      fontFamily: 'Helvetica, Arial, sans-serif'
    });

    // header (also the drag handle) --------------------------------
    const header = document.createElement('div');
    Object.assign(header.style, {
      display: 'flex', alignItems: 'center',
      justifyContent: 'space-between',
      padding: '7px 10px', cursor: 'move',
      background: '#0d0d0d', borderBottom: '1px solid #222'
    });

    const title = document.createElement('span');
    title.textContent = 'HANDSOFF';
    Object.assign(title.style, {
      fontSize: '10px', letterSpacing: '1.6px',
      fontWeight: '700', color: '#7DF9AA'
    });

    const close = document.createElement('span');
    close.textContent = '\u2715'; // ✕
    close.title = 'Close HandsOff';
    Object.assign(close.style, {
      fontSize: '12px', color: '#888',
      cursor: 'pointer', padding: '0 2px'
    });
    close.addEventListener('click', () => removeWidget(true));

    header.appendChild(title);
    header.appendChild(close);

    // camera iframe -------------------------------------------------
    iframe = document.createElement('iframe');
    iframe.src = chrome.runtime.getURL('camera.html');
    iframe.allow = 'camera';            // lets the extension page use the camera
    Object.assign(iframe.style, {
      width: '240px', height: '212px',
      border: '0', display: 'block', background: '#0d0d0d'
    });

    widget.appendChild(header);
    widget.appendChild(iframe);
    document.documentElement.appendChild(widget);

    makeDraggable(widget, header);
    injected = true;
  }

  // removeWidget(true)  -> user closed it, don't pop back up this page load
  // removeWidget(false) -> just taken down (e.g. extension disabled)
  function removeWidget(userClosed) {
    if (iframe && iframe.contentWindow) {
      iframe.contentWindow.postMessage({ __handsoff: true, type: 'STOP' }, '*');
    }
    if (widget && widget.parentNode) widget.parentNode.removeChild(widget);
    widget = null;
    iframe = null;
    injected = false;
    if (userClosed) dismissed = true;
  }

  function makeDraggable(box, handle) {
    let startX = 0, startY = 0, originX = 0, originY = 0, dragging = false;

    handle.addEventListener('mousedown', (e) => {
      dragging = true;
      const r = box.getBoundingClientRect();
      originX = r.left; originY = r.top;
      startX = e.clientX; startY = e.clientY;
      // switch from right/bottom anchoring to left/top so we can move it
      box.style.left = originX + 'px';
      box.style.top  = originY + 'px';
      box.style.right = 'auto';
      box.style.bottom = 'auto';
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      box.style.left = (originX + e.clientX - startX) + 'px';
      box.style.top  = (originY + e.clientY - startY) + 'px';
    });
    document.addEventListener('mouseup', () => { dragging = false; });
  }

  /* ---- messages coming back from the camera widget ------------------ */

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.__handsoff !== true) return;
    if (iframe && e.source !== iframe.contentWindow) return;
    if (d.type === 'GESTURE_ACTION') applyAction(d.action);
  });

  /* ---- detection: show the widget when a video plays ---------------- */

  function maybeInject() {
    if (!enabled || injected || dismissed) return;
    if (aVideoIsPlaying()) buildWidget();
  }

  function startWatching() {
    if (watching) return;
    watching = true;
    // 'play' bubbles in the capture phase from any <video> on the page
    document.addEventListener('play', maybeInject, true);
    // a slow poll catches single-page apps that swap videos in later
    setInterval(maybeInject, 1500);
    maybeInject();
  }

  /* ---- master on/off (driven by the toolbar popup) ------------------ */

  chrome.storage.local.get({ enabled: true }, (res) => {
    enabled = res.enabled;
    if (enabled) startWatching();
  });

  chrome.storage.onChanged.addListener((changes) => {
    if (!changes.enabled) return;
    enabled = changes.enabled.newValue;
    if (!enabled) {
      removeWidget(false);
    } else {
      dismissed = false;
      startWatching();
      maybeInject();
    }
  });
})();
