# HandsOff — Gesture Video Control

Control any video in your browser with hand gestures. No keyboard, no mouse —
just wave at your webcam.

When a video starts playing, a small camera widget appears in the corner of the
page and asks if you want to start. Click **START**, allow the camera, and your
hand controls the video.

---

## Install (one-time, ~1 minute)

This is an "unpacked" extension — it runs straight from this folder.

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode** (toggle, top-right)
3. Click **Load unpacked**
4. Select this `handsoff` folder
5. Done — you'll see the HandsOff icon in your toolbar

If you ever move or rename the folder, just click **Load unpacked** again.

---

## How to use it

1. Open any page with a video (YouTube is the easiest test) and press play
2. The HandsOff widget pops up in the bottom-right corner
3. Click **START** in the widget — the first time, Chrome asks for camera
   access. Click **Allow**. (It only asks once.)
4. Hold your hand up to the camera and use the gestures below

### Gestures

| Gesture            | What it does        |
|--------------------|---------------------|
| Open palm          | Wake up / listen    |
| Fist               | Play / pause        |
| Peace sign (hold)  | 2x speed while held |
| Thumbs up          | Skip forward +10s   |
| Thumbs down        | Skip back -10s      |

**How it works:** show an **open palm** first to wake it up (the widget says
`LISTENING`). Then make one gesture to act. For 2x speed, hold the peace sign —
it drops back to normal speed when you lower your hand.

You can **drag** the widget by its top bar, and **close** it with the X.

Turn the whole extension on/off from the toolbar icon popup.

---

## Good to know

- **Your camera feed never leaves your computer.** All hand detection runs
  locally in your browser. Nothing is uploaded anywhere.
- **Works great on:** YouTube, Vimeo, and most normal video sites.
- **Can be flaky on:** Netflix, Disney+ and similar — they use locked-down
  custom players, so speed/seek may not always take.
- Keeping the camera on does use some CPU/battery, so close the widget when
  you're done.

---

## Troubleshooting

**The widget never appears**
Make sure the video is actually *playing* (not just loaded). Also check the
toolbar popup — the toggle should be ON.

**"loading model..." never goes away**
Reload the page and click START again. The model files are ~18 MB and load
from inside the extension, so the very first start can take a few seconds.

**Camera says "blocked"**
Click the camera icon in Chrome's address bar and allow camera access, then
reload the page.

**Gestures feel jumpy**
Good lighting helps a lot. Keep your whole hand in the camera frame, palm
facing the camera, against a fairly plain background.

---

## What's inside

```
handsoff/
├── manifest.json      extension config
├── content.js         detects videos, shows the widget, controls the video
├── camera.html/css/js the corner camera widget + gesture detection
├── popup.html/css/js  the toolbar on/off popup + cheat sheet
├── icons/             toolbar icons
└── vendor/hands/      MediaPipe Hands (the hand-tracking model, bundled)
```

The hand-tracking is powered by Google's MediaPipe Hands, bundled locally so
the extension works without loading anything from the internet.
