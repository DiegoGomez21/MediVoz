// Estudio 3D de la landing: celular y pastillas modelados con la captura real en la pantalla.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const INK = "#13204A", YELLOW = "#FFD04F", SKY = "#9AD7F7", BRAND = "#1D4FD7", ORANGE = "#F48B52", WHITE = "#FFFFFF";
const PHONE = { w: 7.1, h: 14.9, r: 1.12 }, SCREEN = { w: 6.68, h: 14.48, r: 0.92 };

function rounded(w, h, r) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0).lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI).lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

const glossy = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, ...extra });

function mesh(geometry, material, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.z = z;
  m.castShadow = m.receiveShadow = true;
  return m;
}

async function phone(screen, { frame = "#22306a", glare = true } = {}) {
  const g = new THREE.Group();
  const body = new THREE.ExtrudeGeometry(rounded(PHONE.w - 0.24, PHONE.h - 0.24, PHONE.r - 0.12), { depth: 0.56, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 8, curveSegments: 40 });
  body.translate(0, 0, -0.68);
  g.add(mesh(body, new THREE.MeshStandardMaterial({ color: frame, metalness: 0.75, roughness: 0.28 })));
  g.add(mesh(new THREE.ShapeGeometry(rounded(PHONE.w - 0.2, PHONE.h - 0.2, PHONE.r - 0.1), 40), new THREE.MeshBasicMaterial({ color: "#070b1c" }), 0.004));
  const texture = await new THREE.TextureLoader().loadAsync(`/src/assets/capturas/${screen}.png`);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  const face = new THREE.ShapeGeometry(rounded(SCREEN.w, SCREEN.h, SCREEN.r), 40);
  const p = face.attributes.position, uv = face.attributes.uv;
  for (let i = 0; i < p.count; i += 1) uv.setXY(i, p.getX(i) / SCREEN.w + 0.5, p.getY(i) / SCREEN.h + 0.5);
  const lit = mesh(face, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }), 0.012);
  // La sombra de las pastillas también cae sobre la pantalla.
  const shade = mesh(face, new THREE.ShadowMaterial({ color: INK, opacity: 0.3 }), 0.018);
  const glass = mesh(face, new THREE.MeshPhysicalMaterial({ color: "#000", roughness: 0.08, transparent: true, blending: THREE.AdditiveBlending, specularIntensity: 0.25, envMapIntensity: 0.5 }), 0.024);
  lit.castShadow = shade.castShadow = glass.castShadow = glass.receiveShadow = false;
  g.add(lit, shade);
  if (glare) g.add(glass);
  g.add(mesh(new THREE.CircleGeometry(0.17, 40), new THREE.MeshBasicMaterial({ color: "#05070f" }), 0.03).translateY(SCREEN.h / 2 - 0.4));
  for (const [y, h] of [[3.1, 1.7], [1.2, 0.95]]) {
    const b = mesh(new THREE.CapsuleGeometry(0.09, h, 8, 20), new THREE.MeshStandardMaterial({ color: frame, metalness: 0.8, roughness: 0.25 }));
    b.position.set(PHONE.w / 2 + 0.02, y, -0.4);
    g.add(b);
  }
  return g;
}

function capsule(top, bottom, size = 1) {
  const g = new THREE.Group(), r = 0.62, l = 0.95;
  for (const [color, sign, radius] of [[top, 1, r + 0.03], [bottom, -1, r]]) {
    const points = [];
    for (let i = 0; i <= 28; i += 1) points.push(new THREE.Vector2(Math.cos((i / 28) * Math.PI / 2) * radius, l + Math.sin((i / 28) * Math.PI / 2) * radius));
    points.unshift(new THREE.Vector2(radius, 0.035), new THREE.Vector2(radius - 0.04, 0));
    const half = mesh(new THREE.LatheGeometry(points, 72), glossy(color, { side: THREE.DoubleSide }));
    if (sign < 0) half.rotation.x = Math.PI;
    g.add(half);
  }
  g.scale.setScalar(size);
  return g;
}

function tablet(color = WHITE, size = 1, mark = "#c3cde4") {
  const g = new THREE.Group(), points = [new THREE.Vector2(0, 0.36), new THREE.Vector2(0.9, 0.33)];
  for (let i = 0; i <= 16; i += 1) points.push(new THREE.Vector2(1.05 + Math.sin((i / 16) * Math.PI) * 0.17, Math.cos((i / 16) * Math.PI) * 0.3));
  points.push(new THREE.Vector2(0.9, -0.33), new THREE.Vector2(0, -0.36));
  g.add(mesh(new THREE.LatheGeometry(points.reverse(), 80), glossy(color, { roughness: 0.5, clearcoat: 0.5 })));
  const line = mesh(new THREE.CapsuleGeometry(0.055, 1.9, 6, 16), new THREE.MeshStandardMaterial({ color: mark, roughness: 0.8 }));
  line.rotation.z = Math.PI / 2;
  line.position.y = 0.335;
  line.scale.z = 0.5;
  line.castShadow = false;
  g.add(line);
  g.scale.setScalar(size);
  return g;
}

// Diez espacios, como en la app: los llenos son las pastillas que quedan.
function blister(full = 4) {
  const g = new THREE.Group();
  const card = new THREE.ExtrudeGeometry(rounded(5.6, 11.2, 0.6), { depth: 0.05, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, curveSegments: 24 });
  g.add(mesh(card, new THREE.MeshStandardMaterial({ color: "#dfe7f6", metalness: 0.55, roughness: 0.34 })));
  for (let i = 0; i < 10; i += 1) {
    const x = i % 2 ? 1.3 : -1.3, y = 4.2 - Math.floor(i / 2) * 2.1, isFull = i >= 10 - full;
    if (isFull) {
      const pill = tablet(WHITE, 0.62);
      pill.rotation.x = Math.PI / 2;
      pill.position.set(x, y, 0.32);
      g.add(pill);
    } else {
      const hole = mesh(new THREE.CircleGeometry(0.8, 48), new THREE.MeshStandardMaterial({ color: "#8d9cc0", roughness: 0.7 }), 0.085);
      hole.position.set(x, y, 0.085);
      hole.castShadow = false;
      g.add(hole);
    }
    const dome = mesh(new THREE.SphereGeometry(0.98, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: "#ffffff", transparent: true, opacity: 0.16, roughness: 0.06, clearcoat: 1, depthWrite: false }));
    dome.rotation.x = Math.PI / 2;
    dome.scale.y = isFull ? 0.62 : 0.22;
    dome.position.set(x, y, 0.08);
    dome.castShadow = false;
    g.add(dome);
  }
  return g;
}

const put = (object, [x, y, z], [rx, ry, rz] = [0, 0, 0]) => {
  object.position.set(x, y, z);
  object.rotation.set(rx, ry, rz);
  return object;
};

// Cada escena devuelve sus objetos, la cámara y la "pared" que recibe la sombra.
const SCENES = {
  // La portada va en dos capas del mismo encuadre para que se muevan a distinta velocidad.
  hero: async () => ({
    size: [1900, 2000], camera: [0, 0, 44], fov: 23.5, wall: -3.4,
    objects: [put(await phone("alarma-escucha"), [0.2, 0, 0], [0.1, -0.5, 0.17])]
  }),
  "hero-pastillas": async () => ({
    size: [1900, 2000], camera: [0, 0, 44], fov: 23.5, wall: -3.4,
    objects: [
      put(capsule(WHITE, ORANGE, 1.5), [-4.9, 6, 1.4], [0.4, 0.5, -0.75]),
      put(capsule(BRAND, WHITE, 1.15), [5.9, 5.3, 0.4], [0.5, 0.2, 0.6]),
      put(tablet(WHITE, 1.45), [5.3, -4.5, 3.4], [1.1, 0.25, -0.35]),
      put(capsule(SKY, WHITE, 0.95), [-5.2, -5.1, 1.6], [0.2, 0.4, 0.95]),
      put(tablet(SKY, 0.8, "#6db4da"), [-5.4, -0.9, -1], [1.2, -0.5, 0.4])
    ]
  }),
  cuidador: async () => ({
    size: [2000, 1700], camera: [0, 0, 46], fov: 24, wall: -4.4,
    objects: [
      put(await phone("hoy-tomada"), [-4.3, 0.9, -2.2], [0.06, 0.52, 0.09]),
      put(await phone("cuidador"), [3.5, -0.5, 1.4], [0.06, -0.36, -0.07]),
      put(capsule(WHITE, ORANGE, 1.25), [-7.9, -5.3, 1.8], [0.3, 0.4, -1])
    ]
  }),
  inventario: async () => ({
    size: [2000, 1700], camera: [0, -19, 40], fov: 25, wall: -1.05,
    objects: [
      put(await phone("detalle", { glare: false }), [-3.3, 0.2, 0], [0, 0, 0.24]),
      put(blister(4), [4.6, 0.2, -0.6], [0, 0, -0.2]),
      put(tablet(WHITE, 0.98), [0.9, -7.6, -0.6], [Math.PI / 2, 0.5, 0]),
      put(capsule(WHITE, ORANGE, 0.85), [8.4, -5.6, -0.45], [0, 0, 1])
    ]
  }),
  // Una pastilla para cada compartimento de los pasos.
  "paso-1": async () => ({ size: [560, 560], camera: [0, 0, 20], fov: 14.5, wall: -1.6, objects: [put(capsule(WHITE, ORANGE, 0.95), [-0.1, 0.2, 0], [0.4, 0.5, -0.75])] }),
  "paso-2": async () => ({ size: [560, 560], camera: [0, 0, 20], fov: 14.5, wall: -1.6, objects: [put(tablet(WHITE, 1.1), [-0.1, 0.2, 0], [1.1, 0.25, -0.35])] }),
  "paso-3": async () => ({ size: [560, 560], camera: [0, 0, 20], fov: 14.5, wall: -1.6, objects: [put(capsule(YELLOW, WHITE, 0.95), [-0.1, 0.2, 0], [0.4, -0.4, 0.7])] }),
  noche: async () => ({
    size: [1800, 1900], camera: [0, 0, 44], fov: 25, wall: -3.4,
    objects: [
      put(await phone("alarma-noche", { frame: "#6b7dc4" }), [-0.6, 0, 0], [0.12, 0.48, -0.14]),
      put(tablet(YELLOW, 2.1, "#e2ab22"), [6.4, 5.6, -2], [1.35, 0.1, -0.5]),
      put(capsule(WHITE, ORANGE, 1.35), [-6, -4.5, 2.4], [0.4, 0.3, 0.8])
    ]
  })
};

window.renderScene = async (name, samples = 64) => {
  const { size: [w, h], camera: at, fov, wall, objects } = await SCENES[name]();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h);
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.75;
  scene.add(...objects);
  const back = mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ color: INK, opacity: ["noche", "paso-3"].includes(name) ? 0.5 : 0.34 }), wall);
  back.castShadow = false;
  scene.add(back);
  const light = new THREE.DirectionalLight("#fff", 2.1);
  light.castShadow = true;
  light.shadow.mapSize.set(4096, 4096);
  Object.assign(light.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 90 });
  light.shadow.bias = -0.0006;
  light.shadow.normalBias = 0.03;
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(fov, w / h, 1, 200);

  // Promedia muchas tomas moviendo un poco la luz y el encuadre: sombras suaves y bordes limpios.
  const total = new Float32Array(w * h * 4), pixels = new Uint8Array(w * h * 4), gl = renderer.getContext();
  for (let i = 0; i < samples; i += 1) {
    const angle = i * 2.39996, radius = Math.sqrt((i + 0.5) / samples) * 7.5;
    light.position.set(-11 + Math.cos(angle) * radius, 17 + Math.sin(angle) * radius, 27);
    camera.position.set(...at);
    camera.lookAt(0, 0, 0);
    camera.setViewOffset(w, h, ((i * 0.7549) % 1) - 0.5, ((i * 0.5698) % 1) - 0.5, w, h);
    renderer.render(scene, camera);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (let k = 0; k < total.length; k += 1) total[k] += pixels[k];
  }
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), context = canvas.getContext("2d"), image = context.createImageData(w, h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const from = ((h - 1 - y) * w + x) * 4, to = (y * w + x) * 4, alpha = total[from + 3] / samples;
    // Las sombras se desvanecen antes del borde de la imagen.
    const edge = Math.min(1, Math.min(x, y, w - 1 - x, h - 1 - y) / (w * 0.07)), fade = alpha > 250 ? 1 : edge * edge * (3 - 2 * edge);
    for (let c = 0; c < 3; c += 1) image.data[to + c] = alpha ? (total[from + c] / samples / alpha) * 255 : 0;
    image.data[to + 3] = alpha * fade;
  }
  context.putImageData(image, 0, 0);
  renderer.dispose();
  return canvas.toDataURL("image/png");
};
window.ready = true;
