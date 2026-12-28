import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import "./style.css";

const canvas = document.querySelector("#scene-canvas");
const viewport = document.querySelector("#viewport");
const fileInput = document.querySelector("#file-input");
const folderInput = document.querySelector("#folder-input");
const emptyState = document.querySelector("#empty-state");
const loadingState = document.querySelector("#loading-state");
const errorBanner = document.querySelector("#error-banner");
const dragOverlay = document.querySelector("#drag-overlay");
const fileChip = document.querySelector("#file-chip");
const fileName = document.querySelector("#file-name");
const modelTitle = document.querySelector("#model-title");
const modelDescription = document.querySelector("#model-description");
const formatPill = document.querySelector("#format-pill");
const statSize = document.querySelector("#stat-size");
const statFaces = document.querySelector("#stat-faces");
const aboutDialog = document.querySelector("#about-dialog");
const supportedExtensions = new Set(["glb", "gltf", "obj", "stl", "ply", "fbx"]);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#1b2026");
const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 10000);
camera.position.set(4, 3, 5);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

scene.add(new THREE.HemisphereLight(0xdce8df, 0x363a3d, 2.2));
const keyLight = new THREE.DirectionalLight(0xfff4e7, 3.2);
keyLight.position.set(4, 7, 5);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x9fbcd0, 1.2);
fillLight.position.set(-5, 2, -4);
scene.add(fillLight);

const grid = new THREE.GridHelper(20, 40, 0x526a5c, 0x39463e);
grid.position.y = -0.002;
grid.material.transparent = true;
grid.material.opacity = 0.38;
scene.add(grid);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.02;
controls.maxDistance = 100000;
controls.autoRotateSpeed = 0.7;

let activeModel = null;
let activeObjectUrls = [];
let dragDepth = 0;

function resizeRenderer() {
  const { width, height } = viewport.getBoundingClientRect();
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function render() {
  controls.update();
  renderer.render(scene, camera);
}

function animate() {
  requestAnimationFrame(animate);
  render();
}

function fitCamera(object) {
  const bounds = new THREE.Box3().setFromObject(object);
  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) {
    throw new Error("模型没有可显示的几何体。");
  }
  controls.target.copy(sphere.center);
  const distance = sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.15;
  camera.position.copy(sphere.center).add(new THREE.Vector3(1.2, 0.9, 1.4).normalize().multiplyScalar(distance));
  camera.near = Math.max(distance / 1000, 0.001);
  camera.far = Math.max(distance * 100, 1000);
  camera.updateProjectionMatrix();
  controls.update();
}

function disposeObject(object) {
  object.traverse((child) => {
    if (!child.isMesh) return;
    child.geometry?.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) {
        if (value?.isTexture) value.dispose();
      }
      material.dispose();
    }
  });
}

function clearModel() {
  if (activeModel) {
    scene.remove(activeModel);
    disposeObject(activeModel);
    activeModel = null;
  }
  for (const url of activeObjectUrls) URL.revokeObjectURL(url);
  activeObjectUrls = [];
}

function normalizePath(path) {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // Keep literal percent signs in local filenames.
  }
  return decoded.replaceAll("\\", "/").replace(/^\/+/, "").replace(/^\.\//, "").toLowerCase();
}

function makeResourceResolver(files) {
  const byPath = new Map();
  const byName = new Map();
  for (const file of files) {
    const relativePath = file.webkitRelativePath || file.name;
    const key = normalizePath(relativePath);
    byPath.set(key, file);
    const nameKey = normalizePath(file.name);
    const matches = byName.get(nameKey) || [];
    matches.push(file);
    byName.set(nameKey, matches);
  }

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (/^(data:|blob:)/i.test(url)) return url;
    let pathname = url;
    try {
      pathname = new URL(url, window.location.href).pathname;
    } catch {
      // Keep non-URL resource names as-is.
    }
    const pathKey = normalizePath(pathname);
    const file = byPath.get(pathKey) || byName.get(pathKey.split("/").at(-1))?.[0];
    if (!file) return url;
    const objectUrl = URL.createObjectURL(file);
    activeObjectUrls.push(objectUrl);
    return objectUrl;
  });
  return manager;
}

function getExtension(file) {
  return file.name.split(".").at(-1).toLowerCase();
}

async function parseModel(file, manager) {
  const extension = getExtension(file);
  const buffer = await file.arrayBuffer();

  if (extension === "gltf" || extension === "glb") {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const loader = new GLTFLoader(manager);
    const gltf = await loader.parseAsync(buffer, "file:///");
    return gltf.scene;
  }
  if (extension === "obj") {
    const { OBJLoader } = await import("three/addons/loaders/OBJLoader.js");
    return new OBJLoader(manager).parse(new TextDecoder().decode(buffer));
  }
  if (extension === "stl") {
    const { STLLoader } = await import("three/addons/loaders/STLLoader.js");
    const geometry = new STLLoader(manager).parse(buffer);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x91b6a2, metalness: 0.12, roughness: 0.62 }));
  }
  if (extension === "ply") {
    const { PLYLoader } = await import("three/addons/loaders/PLYLoader.js");
    const geometry = new PLYLoader(manager).parse(buffer);
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xa9bcae, metalness: 0.05, roughness: 0.7 }));
  }
  if (extension === "fbx") {
    const { FBXLoader } = await import("three/addons/loaders/FBXLoader.js");
    return new FBXLoader(manager).parse(buffer, "file:///");
  }
  throw new Error(`不支持 .${extension} 格式。`);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function countFaces(object) {
  let faces = 0;
  object.traverse((child) => {
    if (!child.isMesh) return;
    const geometry = child.geometry;
    faces += geometry.index ? geometry.index.count / 3 : (geometry.attributes.position?.count || 0) / 3;
  });
  return Math.round(faces).toLocaleString();
}

function showError(error) {
  const message = error instanceof Error ? error.message : String(error);
  errorBanner.textContent = `模型载入失败：${message}`;
  errorBanner.classList.remove("hidden");
}

async function openFiles(fileList) {
  const files = [...fileList].filter((file) => file.name && !file.name.startsWith("."));
  if (!files.length) return;
  const modelFiles = files.filter((file) => supportedExtensions.has(getExtension(file)));
  if (!modelFiles.length) {
    showError(new Error("未找到支持的模型文件（GLB、GLTF、OBJ、STL、PLY、FBX）。"));
    return;
  }
  const modelFile = modelFiles[0];
  clearModel();
  errorBanner.classList.add("hidden");
  emptyState.classList.add("hidden");
  loadingState.classList.remove("hidden");

  try {
    const model = await parseModel(modelFile, makeResourceResolver(files));
    activeModel = model;
    scene.add(model);
    fitCamera(model);
    const extension = getExtension(modelFile);
    const parentPath = modelFile.webkitRelativePath?.split("/").slice(0, -1).join("/");
    const modelName = modelFile.name;
    const sidecarCount = Math.max(0, files.length - 1);
    modelTitle.textContent = modelName;
    modelDescription.textContent = parentPath || `${extension.toUpperCase()} 模型`;
    fileName.textContent = modelName;
    fileChip.classList.remove("hidden");
    formatPill.textContent = extension.toUpperCase();
    formatPill.classList.remove("hidden");
    statSize.textContent = formatBytes(files.reduce((total, file) => total + file.size, 0));
    statFaces.textContent = countFaces(model);
    if (sidecarCount) modelDescription.textContent = `${parentPath || "已载入模型"} · ${sidecarCount} 个关联文件`;
  } catch (error) {
    clearModel();
    emptyState.classList.remove("hidden");
    showError(error);
  } finally {
    loadingState.classList.add("hidden");
  }
}

document.querySelector("#open-file").addEventListener("click", () => fileInput.click());
document.querySelector("#open-folder").addEventListener("click", () => folderInput.click());
document.querySelector("#reset-view").addEventListener("click", () => {
  if (activeModel) fitCamera(activeModel);
});
document.querySelector("#toggle-grid").addEventListener("click", (event) => {
  grid.visible = !grid.visible;
  event.currentTarget.classList.toggle("active", grid.visible);
  document.querySelector("#grid-switch").classList.toggle("checked", grid.visible);
});
document.querySelector("#sidebar-grid").addEventListener("click", () => document.querySelector("#toggle-grid").click());
document.querySelector("#sidebar-rotate").addEventListener("click", () => {
  controls.autoRotate = !controls.autoRotate;
  document.querySelector("#rotate-switch").classList.toggle("checked", controls.autoRotate);
});
document.querySelector("#about-button").addEventListener("click", () => aboutDialog.showModal());
document.querySelector("#close-about").addEventListener("click", () => aboutDialog.close());
aboutDialog.addEventListener("click", (event) => {
  if (event.target === aboutDialog) aboutDialog.close();
});
fileInput.addEventListener("change", (event) => {
  void openFiles(event.target.files);
  event.target.value = "";
});
folderInput.addEventListener("change", (event) => {
  void openFiles(event.target.files);
  event.target.value = "";
});

viewport.addEventListener("dragenter", (event) => {
  event.preventDefault();
  dragDepth += 1;
  dragOverlay.classList.remove("hidden");
});
viewport.addEventListener("dragover", (event) => event.preventDefault());
viewport.addEventListener("dragleave", (event) => {
  event.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) dragOverlay.classList.add("hidden");
});
viewport.addEventListener("drop", (event) => {
  event.preventDefault();
  dragDepth = 0;
  dragOverlay.classList.add("hidden");
  void openFiles(event.dataTransfer.files);
});
window.addEventListener("resize", resizeRenderer);
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && aboutDialog.open) aboutDialog.close();
});
window.addEventListener("beforeunload", clearModel);

resizeRenderer();
animate();
