// Tap a seal picture -> big 3D view of the hands: drag to rotate, pinch / scroll to zoom.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
const box = document.getElementById("v3d"), wrap = document.getElementById("v3d-canvas");
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
wrap.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xefe6d8);
const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 10); cam.position.set(0, 0.05, 0.75);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 1.6));
const key = new THREE.DirectionalLight(0xfff4e8, 2.2); key.position.set(-0.5, 0.8, 1); scene.add(key);
const fill = new THREE.DirectionalLight(0xdde6ff, 0.9); fill.position.set(0.8, 0.2, 0.6); scene.add(fill);
const ctl = new OrbitControls(cam, renderer.domElement); ctl.enableDamping = true; ctl.enablePan = false;
ctl.minDistance = 0.25; ctl.maxDistance = 1.6; ctl.autoRotate = true; ctl.autoRotateSpeed = 1.5;
renderer.domElement.addEventListener("pointerdown", () => ctl.autoRotate = false);
const loader = new GLTFLoader(), cache = {}; let current = null, running = false;
const skin = new THREE.MeshStandardMaterial({ color: 0xd6a078, roughness: 0.65, side: THREE.DoubleSide });
function size() { const w = wrap.clientWidth, h = wrap.clientHeight; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
function loop() { if (!running) return; ctl.update(); renderer.render(scene, cam); requestAnimationFrame(loop); }
window.open3D = async (seal, name) => {
  document.getElementById("v3d-name").textContent = name || seal;
  box.classList.add("on"); size(); running = true; loop(); if (window.overlayOpened) window.overlayOpened();
  if (current) { scene.remove(current); current = null; }
  cam.position.set(0, 0.05, 0.75); ctl.target.set(0, 0, 0); ctl.autoRotate = true;
  try {
    if (!cache[seal]) cache[seal] = (await loader.loadAsync(`3d/${seal}.glb?v=23`)).scene;
    current = cache[seal]; current.traverse(o => { if (o.isMesh) o.material = skin; }); scene.add(current);
    const d = new THREE.Box3().setFromObject(current).getSize(new THREE.Vector3()), big = Math.max(d.y, Math.hypot(d.x, d.z) / Math.min(1, cam.aspect));   // small one-hand signs: come closer
    cam.position.set(0, 0.05, Math.min(0.75, Math.max(0.4, big * 2.6 + 0.05)));
  } catch (e) { document.getElementById("v3d-name").textContent = "Couldn't load the 3D hands"; }
};
window.stop3D = () => { running = false; };
document.getElementById("v3d-close").onclick = () => { if (window.overlayClose) window.overlayClose(); else { box.classList.remove("on"); running = false; } };
addEventListener("resize", () => running && size());
