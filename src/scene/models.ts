// Modèles faits dans Blender (tools/blender/kit.py → public/models/kit.glb) : pièces de personnages
// et objets de la boutique. Chargés une fois au démarrage ; si le fichier manque, le jeu garde ses
// formes simples (chaque appel renvoie null).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CONFIG, asset } from '../config';

let kit: THREE.Object3D | null = null;

/** Charge le kit (au plus `timeoutMs`, sinon on continue sans). */
export async function loadKit(timeoutMs = 8000) {
  if (!CONFIG.models) return;
  try {
    const loader = new GLTFLoader();
    const files = await Promise.race([
      Promise.all(['kit', 'furniture'].map((f) => loader.loadAsync(asset(`models/${f}.glb`)))),
      new Promise<never>((_, ko) => setTimeout(() => ko(new Error('délai')), timeoutMs)),
    ]);
    kit = new THREE.Group();
    for (const f of files) kit.add(...f.scene.children);
    // Couleurs du fichier en sRGB, lumière du jeu : un peu de brillance en moins
    kit.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && 'roughness' in m) m.envMapIntensity = 0.6;
    });
  } catch (e) {
    console.warn('Modèles 3D non chargés, formes simples à la place', e);
    kit = null;
  }
}

/** Copie d'une pièce du kit (géométries partagées), ou null. */
export function kitPart(name: string): THREE.Object3D | null {
  const o = kit?.getObjectByName(name);
  if (!o) return null;
  const c = o.clone(true);
  c.position.set(0, 0, 0);
  c.rotation.set(0, 0, 0);
  c.scale.set(1, 1, 1);
  return c;
}

/** La géométrie d'une pièce simple du kit, ou null. */
export function kitGeo(name: string): THREE.BufferGeometry | null {
  const o = kit?.getObjectByName(name) as THREE.Mesh | undefined;
  return o?.isMesh ? o.geometry : null;
}

/** Repeint une pièce du kit : chaque maillage prend la matière que `pick` renvoie (null = garder la sienne). */
export function paint(o: THREE.Object3D, pick: (mesh: THREE.Mesh) => THREE.Material | null) {
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = pick(mesh);
    if (mat) mesh.material = mat;
  });
  return o;
}
