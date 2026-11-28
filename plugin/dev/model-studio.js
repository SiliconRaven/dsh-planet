/** Orthographic contact sheets, using the same millimetre helpers and world materials as the island. */
import {
  Box3, Color, DirectionalLight, Group, HemisphereLight, Matrix4, Mesh, OrthographicCamera, PlaneGeometry, Scene,
  ShadowMaterial, Vector3, WebGLRenderer, PCFSoftShadowMap,
} from "three";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { mergeParts } from "../src/scene/geo.js";
import { makeKit } from "../src/scene/kit.js";
import { workHelpers } from "../src/scene/stations.js";
import { glassMaterial, toonMaterial, worldUniforms } from "../src/scene/toon.js";

export function createModelStudio({ width = 520, height = 360, night = false, keyLight, fillLight = 0 } = {}) {
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  scene.background = new Color(night ? 0x30384c : 0xeae6dc);
  const uniforms = worldUniforms(createLookUniforms());
  uniforms.uHazeK.value = 0;
  uniforms.uNightK.value = night ? 1 : 0;
  if (night) uniforms.uLight.value.setRGB(.31, .36, .53);
  const toon = toonMaterial(uniforms), glass = glassMaterial(uniforms);
  glass.uniforms.uNight.value = uniforms.uNightK.value;
  const camera = new OrthographicCamera(), sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(...(keyLight ?? [-.23, .41, .29]));
  if (keyLight) {
    uniforms.uLightDir.value.copy(sun.position).normalize();
    sun.shadow.normalBias = .00015;
  }
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -.18, right: .18, top: .21, bottom: -.18, near: .03, far: 1.5 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -.00018;
  const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: .17 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.00025;
  ground.receiveShadow = true;
  scene.add(sun, sun.target, ground);
  if (fillLight) scene.add(new HemisphereLight(0xfff4e4, 0xd1d9e2, fillLight));
  function renderLayout(placements, view = [.63, .52, 1], setup) {
    const out = { toon: [], glass: [] }, kit = makeKit(out);
    const P = workHelpers(
      (g, color, mat, uv, opt) => kit.part(g.scale(.001, .001, .001), color, mat, uv, opt),
      (g, color, lit) => kit.glassGeo(g.scale(.001, .001, .001), {}, color, lit),
      () => { }, 1,
    );
    for (const { build, ctx, x = 0, y = 0, z = 0, yaw = 0 } of placements) {
      build(P, ctx);
      kit.flush(x * .001, y * .001, z * .001, yaw);
    }
    const group = new Group();
    for (const [geometries, material] of [[out.toon, toon], [out.glass, glass]]) {
      const geo = mergeParts(geometries);
      if (!geo) continue;
      if (material === toon) geo.setAttribute("aLocal", geo.attributes.position);
      const mesh = new Mesh(geo, material);
      mesh.castShadow = mesh.receiveShadow = material === toon;
      group.add(mesh);
    }
    const modelMeshes = [...group.children];
    const clean = setup?.(group, { toon, glass });
    scene.add(group);
    try {
      const center = new Box3().setFromObject(group).getCenter(new Vector3());
      camera.position.copy(center).add(new Vector3(...view).normalize().multiplyScalar(.65));
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const extents = new Box3(), v = new Vector3(), toCamera = new Matrix4(), instance = new Matrix4();
      group.traverse((mesh) => {
        if (!mesh.isMesh || !mesh.visible) return;
        const geo = mesh.geometry;
        toCamera.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
        if (mesh.isInstancedMesh) {
          if (!geo.boundingBox) geo.computeBoundingBox();
          const { min, max } = geo.boundingBox;
          for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, instance);
            for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
              extents.expandByPoint(v.set(x, y, z).applyMatrix4(instance).applyMatrix4(toCamera));
            }
          }
          return;
        }
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) extents.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(toCamera));
      });
      const size = extents.getSize(new Vector3()), middle = extents.getCenter(new Vector3());
      const halfH = Math.max(size.y, size.x * height / width, .001) * .595, halfW = halfH * width / height;
      Object.assign(camera, { left: middle.x - halfW, right: middle.x + halfW, top: middle.y + halfH, bottom: middle.y - halfH, near: .005, far: 2 });
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL("image/png");
    } finally {
      clean?.();
      scene.remove(group);
      for (const mesh of modelMeshes) mesh.geometry.dispose();
    }
  }
  function dispose() {
    ground.geometry.dispose();
    ground.material.dispose();
    toon.dispose();
    glass.dispose();
    sun.shadow.dispose();
    uniforms.uGround.value.dispose();
    renderer.dispose();
  }
  return { render: (build, ctx, view) => renderLayout([{ build, ctx }], view), renderLayout, dispose };
}
