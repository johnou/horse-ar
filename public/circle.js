// Metres in the XR reference space, independent of the model's pinch scale.
export const radius = 4;
const tau = Math.PI * 2;
const radiansPerSecond = tau / 5.6; // Ten strides of the 0.56 s run clip.

// Camera forward is -Z. Measure clockwise from world -Z on the floor plane.
export function heading(matrix) {
  if (Math.hypot(matrix[8], matrix[10]) < .01) {
    // At a steep tilt use the camera's right axis to recover horizontal yaw.
    return Math.atan2(matrix[2], matrix[0]);
  }
  return Math.atan2(-matrix[8], matrix[10]);
}

export function advance(angle, seconds) {
  // Don't skip across the room after suspended frames or tracking loss.
  return (angle + radiansPerSecond * Math.min(.1, Math.max(0, seconds))) % tau;
}

export function orbitPose(camera, angle) {
  return {
    x: camera[12] + radius * Math.sin(angle),
    z: camera[14] - radius * Math.cos(angle),
    // The horse faces local +Z, tangent to the circle.
    yaw: Math.PI / 2 - angle
  };
}

export function showBearing(angle, camera, button, guide) {
  const bearing = angle - heading(camera.matrixWorld.elements);
  button.style.setProperty('--bearing', bearing + 'rad');
  const relative = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  const halfView = Math.atan(1 / camera.projectionMatrix.elements[0]);
  guide.hidden = Math.abs(relative) <= halfView;
  const label = relative > 0 ? 'Turn right →' : '← Turn left';
  if (guide.textContent !== label) guide.textContent = label;
}

// model-viewer passes the Three.js scene to this synchronous registration hook.
// Release it immediately so the viewer retains its normal render pipeline.
export function getXRScene(viewer) {
  let scene;
  viewer.registerEffectComposer({
    setRenderer() {},
    setMainCamera() {},
    setMainScene(value) { scene = value; }
  });
  viewer.unregisterEffectComposer();
  return scene?.xrCamera && scene.scenePivot && scene.target ? scene : null;
}

export function startCircle(viewer, scene, button, guide) {
  const {scenePivot: anchor, target, model} = scene;
  // Keep the original floor anchor untouched. Move the horse and its contact
  // shadow together, with the path in world metres outside the scaled model.
  const orbit = anchor.clone(false);
  orbit.name = 'Circle Me';
  scene.add(orbit);
  orbit.add(target);
  const initialRoll = model.rotation.z;
  const overlay = button.assignedSlot.closest('.default');
  const blockDrag = event => event.preventDefault();
  overlay.addEventListener('beforexrselect', blockDrag);

  let angle = heading(scene.xrCamera.matrixWorld.elements);
  let last = performance.now();
  function update() {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    if (!scene.xrCamera || viewer.getAttribute('ar-tracking') === 'not-tracking') return;
    const camera = scene.xrCamera.matrixWorld.elements;
    if (!viewer.paused) angle = advance(angle, dt);
    const {x, z, yaw} = orbitPose(camera, angle);
    orbit.scale.copy(anchor.scale);
    orbit.rotation.set(0, yaw, 0);
    // Cancel any horizontal preview offset (the jump view uses a shifted target).
    orbit.position.set(-target.position.x, 0, -target.position.z)
      .multiply(orbit.scale).applyQuaternion(orbit.quaternion);
    orbit.position.x += x;
    orbit.position.y = anchor.position.y;
    orbit.position.z += z;
    model.rotation.z = initialRoll + .13;

    // Only the indicator depends on where the phone is pointing after launch.
    showBearing(angle, scene.xrCamera, button, guide);
  }
  update();
  // Fired for each tracked XR frame after pose and placement, before rendering.
  viewer.addEventListener('camera-change', update);
  return () => {
    viewer.removeEventListener('camera-change', update);
    overlay.removeEventListener('beforexrselect', blockDrag);
    anchor.add(target);
    scene.remove(orbit);
    model.rotation.z = initialRoll;
    button.style.removeProperty('--bearing');
    guide.hidden = true;
  };
}
