import * as THREE from 'three';
import { GLTFLoader } from './vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from './vendor/three/examples/jsm/environments/RoomEnvironment.js';
import { advance, heading, orbitPose, showBearing } from './circle.js?v=4';

const $ = id => document.getElementById(id);
const canvas = $('feed');
const start = $('start');
const motion = new URLSearchParams(location.search).get('motion');
if (['idle','walk','canter','run','jump'].includes(motion)) {
  $('return').href = $('exit').href = './?motion=' + motion;
}

let engine, camera, mixer, angle;
let running = false, paused = false, stableSince = null, lastFrame = 0, timeout, scanHint;
const horse = new THREE.Group();
horse.name = 'Circling horse';
horse.visible = false;

async function loadTracking() {
  window.THREE = THREE;
  const script = document.createElement('script');
  script.src = './vendor/xr/xr.js';
  await new Promise((resolve,reject) => {
    window.addEventListener('xrloaded', resolve, {once:true});
    script.onerror = reject;
    document.head.append(script);
  });
  await window.XR8.loadChunk('slam');
  return window.XR8;
}

function stop() {
  clearTimeout(timeout);
  clearTimeout(scanHint);
  if (!running) return;
  running = false;
  window.removeEventListener('resize',resize);
  engine.stop();
}

function fail(message) {
  stop();
  $('tracking').hidden = canvas.hidden = true;
  $('intro').hidden = false;
  $('message').textContent = message;
  start.disabled = false;
  start.textContent = 'Try again';
  start.onclick = () => location.reload();
}

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * ratio);
  canvas.height = Math.round(window.innerHeight * ratio);
}

function createShadow() {
  const texture = document.createElement('canvas');
  texture.width = texture.height = 128;
  const ctx = texture.getContext('2d');
  const fade = ctx.createRadialGradient(64,64,0,64,64,64);
  fade.addColorStop(0,'rgba(22,16,10,.42)');
  fade.addColorStop(1,'rgba(22,16,10,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0,0,128,128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.7,3.8),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(texture),transparent:true,depthWrite:false}));
  shadow.rotation.x = -Math.PI / 2;
  return shadow;
}

function onStart() {
  if (!running) return;
  const xr = engine.Threejs.xrScene();
  camera = xr.camera;
  camera.position.set(0,1.5,0);
  engine.XrController.updateCameraProjectionMatrix({origin:camera.position,facing:camera.quaternion});
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(xr.renderer);
  xr.scene.environment = pmrem.fromScene(room).texture;
  // The tracking engine shares this GL context. Unbind the environment shader
  // before disposing it so the camera pass never restores a deleted program.
  xr.renderer.resetState();
  room.dispose();
  pmrem.dispose();
  const sun = new THREE.DirectionalLight(0xfff5e3,1.4);
  sun.position.set(3,6,2);
  xr.scene.add(horse,sun,new THREE.HemisphereLight(0xffffff,0xdfd7ca,1.35));
  $('intro').hidden = true;
  canvas.hidden = $('tracking').hidden = false;
  scanHint = setTimeout(() => {
    $('scan').textContent = 'Aim at a textured floor. Move the phone slowly side to side until tracking starts.';
  }, 9000);
}

function onUpdate({processCpuResult}) {
  if (!running || !camera) return;
  clearTimeout(timeout);
  const now = performance.now();
  const dt = Math.min(.1,(now - lastFrame) / 1000);
  lastFrame = now;
  const tracking = processCpuResult?.reality?.trackingStatus === 'NORMAL';
  if (!tracking) {
    stableSince = null;
    horse.visible = false;
    $('playback').hidden = $('direction').hidden = true;
    $('scan').hidden = false;
    return;
  }
  stableSince ??= now;
  if (now - stableSince < 350) return;
  clearTimeout(scanHint);
  camera.updateMatrixWorld(true);
  const pose = camera.matrixWorld.elements;
  if (angle == null) angle = heading(pose);
  $('scan').hidden = true;
  $('playback').hidden = false;
  horse.visible = true;
  if (!paused) {
    angle = advance(angle,dt);
    mixer.update(dt);
  }
  const {x,z,yaw} = orbitPose(pose,angle);
  // XR8 absolute scale uses metres and estimates the horizontal floor at Y=0.
  horse.position.set(x,0,z);
  horse.rotation.y = yaw;
  showBearing(angle,camera,$('ahead'),$('direction'));
}

function cameraError() {
  fail('Could not start tracking. Open in Safari, allow camera and motion access, then try again.');
}

async function openCamera() {
  start.disabled = true;
  start.textContent = 'Starting camera…';
  try {
    // Safari requires motion permission from a direct tap.
    if (window.DeviceMotionEvent?.requestPermission) {
      const permission = await window.DeviceMotionEvent.requestPermission();
      if (permission !== 'granted') return fail('Allow Motion & Orientation Access in Safari to follow the horse.');
    }
    resize();
    window.addEventListener('resize',resize);
    running = true;
    timeout = setTimeout(cameraError,45000);
    await engine.run({canvas,webgl2:true,cameraConfig:{direction:engine.XrConfig.camera().BACK}});
  } catch (error) {
    console.error(error);
    cameraError();
  }
}

$('pause').onclick = () => {
  paused = !paused;
  $('pause').textContent = paused ? 'Resume' : 'Pause';
};
$('ahead').onclick = () => { angle = null; };
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',event => { if (event.persisted) location.reload(); });

async function prepare() {
  const [xr, gltf] = await Promise.all([
    loadTracking(), new GLTFLoader().loadAsync('./models/arabian.glb')
  ]);
  engine = xr;
  mixer = new THREE.AnimationMixer(gltf.scene);
  mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations,'run')).play();
  gltf.scene.rotation.z = .13;
  horse.add(gltf.scene,createShadow());
  engine.XrController.configure({scale:'absolute',disableWorldTracking:false});
  engine.addCameraPipelineModules([
    engine.GlTextureRenderer.pipelineModule(),
    engine.Threejs.pipelineModule(),
    engine.XrController.pipelineModule(),
    {
      name:'equus-circle', onStart, onUpdate,
      onCameraStatusChange:({status}) => { if (status === 'failed') cameraError(); },
      onException:cameraError
    }
  ]);
  start.onclick = openCamera;
  start.textContent = 'Start camera';
  start.disabled = false;
}

prepare().catch(error => {
  console.error(error);
  fail('The horse or camera tracker could not load. Check your connection and try again in Safari.');
});
