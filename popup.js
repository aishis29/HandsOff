/* HandsOff — popup.js
   The toggle just flips one value in chrome.storage; the content
   script on each page watches that value and shows/hides itself. */

const toggle    = document.getElementById('toggle');
const stateText = document.getElementById('stateText');

function render(enabled) {
  toggle.checked = enabled;
  stateText.textContent = enabled
    ? 'Active \u2014 show an open palm at a playing video.'
    : 'Paused \u2014 HandsOff is turned off.';
}

// load the saved state (default: on)
chrome.storage.local.get({ enabled: true }, (res) => render(res.enabled));

// save + reflect whenever the user flips the switch
toggle.addEventListener('change', () => {
  chrome.storage.local.set({ enabled: toggle.checked });
  render(toggle.checked);
});
