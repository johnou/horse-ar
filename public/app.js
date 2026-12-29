import { getXRScene, startCircle } from './circle.js?v=4';

const $ = selector => document.querySelector(selector);
const horse = $('#horse');
const bar = $('.transport');
const place = $('#place');
const circleEntry = $('#circle-entry');
const circle = $('#circle');
const direction = $('#direction');
const dialog = $('dialog');
const status = $('#status');
const buttons = [...document.querySelectorAll('[data-motion]')];
const site = new URL('./', location.href);
const initial = new URLSearchParams(location.search).get('motion');
let motion = buttons.some(b => b.dataset.motion === initial) ? initial : 'idle';
let inAR = false;
let webXRFailed = false;
let xrScene = null;
let endCircle = null;
let previousMotion;
const onAndroid = /Android/i.test(navigator.userAgent);
const onApple = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const quickLook = onApple && document.createElement('a').relList.supports('ar');
let preferWebXR = false;

$('main').append(bar);
updateARHints();
circleEntry.onclick = () => {
  location.assign('./circle.html?motion=' + motion);
};
// Some browsers offer both. Prefer a tracked session when hit testing works.
if (quickLook && window.XRSession?.prototype.requestHitTestSource && navigator.xr) {
  navigator.xr.isSessionSupported('immersive-ar').then(supported => {
    preferWebXR = supported;
    if (horse.loaded) updateARHints();
  }).catch(() => { /* Keep the native Quick Look link. */ });
}
// Wait for WebXR detection before offering the single-motion Android fallback.
place.disabled = onAndroid && !!navigator.xr;

function setIcon(button, icon, label) {
  button.querySelector('use').setAttribute('href', '#' + icon);
  button.title = label;
  button.setAttribute('aria-label', label);
}

function showDialog(title, about = false) {
  $('#modal-heading').textContent = title;
  $('#instructions').hidden = about;
  $('#credits').hidden = !about;
  if (!dialog.open) dialog.showModal();
}

function motionLink() {
  return site.href + '?motion=' + motion;
}

function guide(isPhone = false) {
  const qr = $('#qr');
  const tunnel = location.hostname.endsWith('.trycloudflare.com');
  qr.hidden = isPhone || (!tunnel && location.protocol !== 'https:');
  if (!qr.hidden) qr.src = tunnel
    ? './qr.svg?host=' + location.hostname + '&clip=' + motion
    : './qr/' + motion + '.svg';
  $('#copy').textContent = 'Copy link';
  $('#guidance').textContent = isPhone
    ? 'Open this link in Safari on iPhone or Chrome on an AR-compatible Android phone. Allow camera access when prompted.'
    : (qr.hidden ? 'Open the HTTPS link' : 'Scan this code') + ' on your phone, then tap “View in your space”.';
  showDialog(isPhone ? 'AR needs a compatible browser' : 'View on your phone');
}

$('#about').onclick = () => showDialog('Arabian Horse', true);
$('#dismiss').onclick = () => dialog.close();
dialog.onclick = e => {
  const box = dialog.getBoundingClientRect();
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close();
};
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(motionLink());
    $('#copy').textContent = 'Link copied';
  } catch {
    $('#guidance').textContent = motionLink();
  }
};

function selectMotion(name) {
  stopCircle();
  motion = name;
  for (const b of buttons) b.setAttribute('aria-pressed', b.dataset.motion === name);
  horse.setAttribute('animation-name', name);
  if (horse.loaded) horse.play();
  setIcon($('#toggle'), 'pause', 'Pause animation');
  if (!inAR) updatePreview();
}

function stopCircle() {
  if (!endCircle) return;
  endCircle();
  endCircle = null;
  circle.setAttribute('aria-pressed', 'false');
  $('#circle-label').textContent = 'Circle Me';
}

circle.onclick = () => {
  if (endCircle) {
    selectMotion(previousMotion);
  } else if (xrScene && horse.getAttribute('ar-tracking') !== 'not-tracking') {
    previousMotion = motion;
    selectMotion('run');
    endCircle = startCircle(horse, xrScene, circle, direction);
    circle.setAttribute('aria-pressed', 'true');
    $('#circle-label').textContent = 'Stop circle';
  }
};

function updatePreview() {
  horse.setAttribute('ios-src', './models/' + motion + '.usdz?v=2');
  frameHorse();
}
for (const b of buttons) b.onclick = () => selectMotion(b.dataset.motion);
$('#toggle').onclick = () => {
  if (!horse.loaded) return;
  if (horse.paused) {
    horse.play();
    setIcon($('#toggle'), 'pause', 'Pause animation');
  } else {
    horse.pause();
    setIcon($('#toggle'), 'play', 'Play animation');
  }
};

// Keep the whole leap in frame and leave the orbit angle under user control.
const home = '63deg 82deg 5.2m';
function frameHorse() {
  const jump = motion === 'jump';
  const narrow = horse.clientWidth < 1.15 * horse.clientHeight;
  const fov = {idle: 30, walk: 31, canter: 32, run: 36, jump: 39};
  const angle = narrow ? fov[motion] + 2 : jump ? 37 : 30;
  horse.setAttribute('field-of-view', angle + 'deg');
  horse.setAttribute('camera-target', jump ? '0m 1.29m 0.1m' : '0m 1.04m 0m');
}
new ResizeObserver(() => { if (!inAR) frameHorse(); }).observe(horse);
$('#zoom-in').onclick = () => horse.zoom?.(2);
$('#zoom-out').onclick = () => horse.zoom?.(-2);
$('#reset-view').onclick = () => {
  if (!horse.loaded) return;
  horse.cameraOrbit = home;
  frameHorse();
  for (const prop of ['cameraOrbit', 'fieldOfView', 'cameraTarget']) horse.requestUpdate(prop);
  horse.jumpCameraToGoal();
};
$('#fullscreen').hidden = !document.fullscreenEnabled;
$('#fullscreen').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) setIcon($('#fullscreen'), 'shrink', 'Exit full screen');
  else setIcon($('#fullscreen'), 'expand', 'Full screen');
});

function sceneViewer() {
  const file = encodeURIComponent(site.href + 'android/' + motion + '.glb');
  const fallback = encodeURIComponent(motionLink() + '#ar-help');
  location.href = 'intent://arvr.google.com/scene-viewer/1.2?mode=ar_only&file=' + file
    + '#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;S.browser_fallback_url=' + fallback + ';end;';
}
function checkFallback() {
  if (location.hash === '#ar-help') {
    history.replaceState(null, '', location.pathname + location.search);
    guide(true);
  }
}
window.addEventListener('hashchange', checkFallback);
checkFallback();

place.onclick = async () => {
  if (quickLook && !(preferWebXR && horse.canActivateAR && !webXRFailed)) {
    // Stay inside the tap even while the WebGL preview is loading.
    const link = document.createElement('a');
    link.rel = 'ar';
    link.href = horse.getAttribute('ios-src');
    link.append(new Image());
    document.body.append(link);
    link.click();
    link.remove();
  } else if (horse.canActivateAR && !webXRFailed) {
    try { await horse.activateAR(); } catch { guide(true); }
  } else if (onAndroid) {
    sceneViewer();
  } else {
    guide(onApple || navigator.userAgentData?.mobile);
  }
};
horse.addEventListener('ar-status', ({ detail }) => {
  const active = detail.status === 'session-started' || detail.status === 'object-placed';
  if (!active && endCircle) selectMotion(previousMotion);
  xrScene = detail.status === 'object-placed' ? getXRScene(horse) : null;
  circle.hidden = !xrScene;
  if (active !== inAR) {
    inAR = active;
    // Only the viewer's default slot is part of the WebXR DOM overlay.
    (inAR ? horse : $('main')).append(bar);
    if (!inAR) updatePreview();
  }
  if (detail.status === 'failed') {
    webXRFailed = true;
    updateARHints();
    if (onAndroid) sceneViewer();
    else guide(true);
  }
});
horse.addEventListener('progress', e => {
  const p = $('progress');
  if (p) p.value = e.detail.totalProgress;
});
function updateARHints() {
  const useXR = (!quickLook || preferWebXR) && horse.canActivateAR && !webXRFailed && !!navigator.xr;
  $('#quicklook-hint').hidden = !quickLook || useXR;
  $('#place-label').hidden = !$('#quicklook-hint').hidden;
  $('#place-title').textContent = onApple && !quickLook && !useXR ? 'AR options' : 'View in your space';
  circleEntry.hidden = !onApple || useXR;
  $('#xr-hint').hidden = !useXR;
}
horse.addEventListener('load', () => {
  status.hidden = true;
  updateARHints();
  place.disabled = false;
});
function loadError() {
  place.disabled = false;
  status.hidden = false;
  status.innerHTML = '<span>3D preview unavailable</span><button>Retry</button>';
  status.querySelector('button').onclick = () => location.reload();
}
horse.addEventListener('error', loadError);
selectMotion(motion);
import('./model-viewer.min.js').catch(loadError);
