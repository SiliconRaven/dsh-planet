/**
 * Materials for character packs (docs/M2-character-packs.md §2, look.shading):
 *
 *   toon      two-step cel ramp, as the Blender toon renders (toonify.py; dev/pack-viewer.js): lit, or
 *             the base colour multiplied by the shadow colour, with a short soft band between, from a
 *             fixed light direction in view space (upper left, towards the viewer: the side the
 *             scene's sun comes from, which follows the camera). The shadow colour is a raw linear
 *             multiplier ("#9496CC" = 0.58, 0.59, 0.80), not an sRGB colour. Built on
 *             MeshBasicMaterial, so instancing, instance colour, vertex colour and a map all work.
 *   outline   inverted hull: the same instances drawn again with back faces only, every vertex pushed
 *             out along its (smoothed) normal by look.outline.width character units.
 *   unlit     KHR_materials_unlit parts (eyes) and, in toon, the textured face: no shading at all.
 *   standard  M1's look for pack parts: MeshStandardMaterial, lit by the scene.
 *
 * Toon, outline and unlit colours are multiplied by one shared colour (uLight) that the engine sets
 * from the day/night lights, so a toon character darkens at night like everything else.
 *
 * "Sided" geometry (hand, leg of a parts pack) holds the left part and its mirror image for the right
 * side (vertex attribute aPart 0 / 1); each instance says which side it is (instanced attribute aSide)
 * and the other copy collapses to a point, so mirrored instances keep the right winding for back-face
 * culling and outlines.
 */
import {
  BackSide, ClampToEdgeWrapping, Color, DataTexture, DoubleSide, FrontSide,
  LinearFilter, MeshBasicMaterial, MeshDepthMaterial, MeshMatcapMaterial,
  MeshStandardMaterial, RGBAFormat, RGBADepthPacking, SRGBColorSpace, Vector3,
} from "three";

/** Uniform values shared by every pack material (the objects are shared, so one write updates all). */
export function createLookUniforms() {
  return {
    uLight: { value: new Color(1, 1, 1) },
    uLightDir: { value: new Vector3(-0.42, 0.66, 0.62).normalize() },
  };
}

const SIDED_PARS = "\nattribute float aPart;\nattribute float aSide;";
const SIDED_COLLAPSE = "\nif ( abs( aPart - aSide ) > 0.5 ) transformed = vec3( 0.0 );";

/** "#RRGGBB" as raw 0..1 multipliers (no sRGB decoding): toon ramp factors are not colour-managed. */
export function rawColor(hex, out = new Color()) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  return out.setRGB(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** glTF alpha mode and sidedness onto a material. */
function surface(m, { alphaTest = 0, transparent = false, doubleSided = false } = {}) {
  if (alphaTest > 0) m.alphaTest = alphaTest;
  if (transparent) { m.transparent = true; m.depthWrite = false; }
  m.side = doubleSided ? DoubleSide : FrontSide;
  return m;
}

function patchSided(sh, sided) {
  if (!sided) return;
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", `#include <common>${SIDED_PARS}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>${SIDED_COLLAPSE}`);
}

const TOON_NORMAL = `
	vec3 toonN = normal;
	#ifdef USE_INSTANCING
		mat3 toonIm = mat3( instanceMatrix );
		toonN /= vec3( dot( toonIm[ 0 ], toonIm[ 0 ] ), dot( toonIm[ 1 ], toonIm[ 1 ] ), dot( toonIm[ 2 ], toonIm[ 2 ] ) );
		toonN = toonIm * toonN;
	#endif
	vToonN = normalMatrix * toonN;`;

/** Two-step cel material. `shadow`: what the shadow side is multiplied by ("#RRGGBB", raw). */
export function toonMaterial({ map = null, shadow = "#9496CC", sided = false, U, ...alpha }) {
  const m = surface(new MeshBasicMaterial({ vertexColors: true, map }), alpha);
  const uShadow = { value: rawColor(shadow) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLight = U.uLight;
    sh.uniforms.uLightDir = U.uLightDir;
    sh.uniforms.uShadow = uShadow;
    patchSided(sh, sided);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vToonN;")
      .replace("#include <project_vertex>", `#include <project_vertex>${TOON_NORMAL}`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vToonN;\nuniform vec3 uLight;\nuniform vec3 uLightDir;\nuniform vec3 uShadow;")
      .replace("#include <color_fragment>", `#include <color_fragment>
	{
		float toonH = dot( normalize( vToonN ) * ( gl_FrontFacing ? 1.0 : - 1.0 ), uLightDir ) * 0.5 + 0.5;
		vec3 toonSoft = mix( uShadow, vec3( 1.0 ), 0.45 );
		vec3 toonR = toonH < 0.5 ? mix( uShadow, toonSoft, smoothstep( 0.40, 0.50, toonH ) ) : mix( toonSoft, vec3( 1.0 ), smoothstep( 0.50, 0.53, toonH ) );
		diffuseColor.rgb *= toonR * uLight;
	}`);
  };
  m.customProgramCacheKey = () => `dshp-toon${sided ? "-sided" : ""}`;
  m.userData.uShadow = uShadow;
  return m;
}

/** No shading; only the day/night colour. */
export function unlitMaterial({ map = null, sided = false, U, ...alpha }) {
  const m = surface(new MeshBasicMaterial({ vertexColors: true, map }), alpha);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLight = U.uLight;
    patchSided(sh, sided);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLight;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb *= uLight;");
  };
  m.customProgramCacheKey = () => `dshp-unlit${sided ? "-sided" : ""}`;
  return m;
}

/** M1-style lit material for pack parts (smooth shading; colour from vertex colours and the map). */
export function standardMaterial({ map = null, sided = false, ...alpha }) {
  const m = surface(new MeshStandardMaterial({ vertexColors: true, map, roughness: 0.78, metalness: 0 }), alpha);
  if (sided) {
    m.onBeforeCompile = (sh) => patchSided(sh, true);
    m.customProgramCacheKey = () => "dshp-std-sided";
  }
  return m;
}

/** Inverted hull. The outline geometry's normals are smoothed, so hard edges do not split the hull. */
export function outlineMaterial({ color = "#15132A", width = 0.45, sided = false }) {
  const m = new MeshBasicMaterial({ color: new Color(color), side: BackSide });
  const uWidth = { value: width };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOutlineWidth = uWidth;
    patchSided(sh, sided);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uOutlineWidth;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\ttransformed += normalize( normal ) * uOutlineWidth;");
  };
  m.customProgramCacheKey = () => `dshp-outline${sided ? "-sided" : ""}`;
  return m;
}

/**
 * Procedural mirror-polished 304 stainless-steel (chrome) matcap texture (pure DataTexture, works
 * identically in WebGL and headless Node tests). Computes view-space reflection vectors across the
 * sphere to produce high-contrast alternating bright specular bands, sharp dark reflection troughs,
 * azimuthal studio light/dark panels and crisp grazing Fresnel glints.
 */
export function createChromeMatcapTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const band = (x, a, b, soft) => smoothstep(a - soft, a + soft, x) * (1 - smoothstep(b - soft, b + soft, x));

  for (let iy = 0; iy < size; iy++) {
    const ny0 = ((iy + 0.5) / size) * 2 - 1;
    for (let ix = 0; ix < size; ix++) {
      const nx0 = ((ix + 0.5) / size) * 2 - 1;
      const r2 = nx0 * nx0 + ny0 * ny0;
      let nx = nx0, ny = ny0, nz = 0;
      if (r2 >= 1) {
        const inv = 1 / Math.sqrt(r2);
        nx *= inv; ny *= inv; nz = 0;
      } else {
        nz = Math.sqrt(1 - r2);
      }

      // View-space reflection vector R = 2(N·V)N - V with V = (0, 0, 1)
      const rx = 2 * nz * nx;
      const ry = 2 * nz * ny;
      const rz = 2 * nz * nz - 1;

      // Base alternating horizontal chrome bands (sky / studio softboxes / sharp dark reflection
      // troughs / ground bounce) tuned so an upright ~35° angled basin wall and rolled rim catch
      // multiple crisp bright-white and near-black mirror reflection bands.
      let v = 0.07; // deep charcoal-black reflection base
      // Lower hemisphere (underside of rolled rim & inner basin wall)
      v = mix(v, 0.13, smoothstep(-0.74, -0.58, ry));
      v = mix(v, 0.72, band(ry, -0.54, -0.36, 0.032));
      v = mix(v, 0.09, smoothstep(-0.34, -0.24, ry));
      // Razor-sharp near-black horizon trough
      v = mix(v, 0.045, band(ry, -0.18, 0.05, 0.02));
      // Blazing bright white horizon band
      v = mix(v, 0.99, band(ry, 0.07, 0.25, 0.02));
      // Deep glossy dark steel band (hits lower angled wall & tilted rim)
      v = mix(v, 0.09, band(ry, 0.275, 0.415, 0.022));
      // Bright studio light band (hits mid wall)
      v = mix(v, 0.98, band(ry, 0.44, 0.61, 0.022));
      // Crisp upper-mid dark reflection band (hits upright 35° wall right in hero view!)
      v = mix(v, 0.13, band(ry, 0.635, 0.755, 0.022));
      // Bright overhead sky/softbox band
      v = mix(v, 0.99, band(ry, 0.78, 0.91, 0.022));
      // Subtle medium-dark zenith core so the flat inverted bottom stays metallic, not flat white
      v = mix(v, 0.36, smoothstep(0.915, 0.975, ry));

      // Smooth hemisphere azimuth (nz >= 0 everywhere → zero seam across nx = 0!)
      // Creates classic vertical studio light/dark panels on conical & cylindrical stainless steel.
      const az = Math.atan2(nx, Math.max(0.0001, nz)); // [-pi/2, +pi/2], 0 dead center
      const wallMask = smoothstep(-0.30, 0.05, ny) * (1 - smoothstep(0.84, 0.97, ny));
      // Upper-left bright studio softbox streak (matches uLightDir)
      const keyStrip = band(az, -0.82, -0.22, 0.09) * wallMask;
      v = Math.max(v, mix(v, 1.0, keyStrip * 0.94));
      // Crisp dark vertical reflection pillar slightly right of center (signature chrome contrast)
      const darkPillar = band(az, 0.10, 0.50, 0.085) * wallMask;
      v = mix(v, 0.075, darkPillar * 0.88);
      // Secondary dark flank on far left
      const leftDark = band(az, -1.28, -0.92, 0.085) * wallMask;
      v = mix(v, 0.10, leftDark * 0.80);
      // Secondary bright studio reflection strip on the right flank
      const rimStrip = band(az, 0.66, 1.08, 0.09) * wallMask;
      v = Math.max(v, mix(v, 0.96, rimStrip * 0.88));

      // Tight upper-left specular hotspot for crisp glint on curved rim & strengthening rib
      const hx = nx + 0.38, hy = ny - 0.44;
      const hotspot = Math.exp(-(hx * hx + hy * hy) * 16.0);
      v = Math.min(1, v + hotspot * 0.62);

      // Grazing Fresnel silver-white rim sheen
      const fresnel = Math.pow(clamp(1 - nz, 0, 1), 3.0);
      v = mix(v, 0.94, fresnel * 0.44);
      v = clamp(v, 0, 1);

      // Cool 304 stainless-steel tint: crisp neutral-white in bright highlights, cool blue-slate in darks
      const cool = (1 - smoothstep(0.45, 0.95, v));
      const rLin = clamp(v * (1 - 0.10 * cool), 0, 1);
      const gLin = clamp(v * (1 - 0.04 * cool), 0, 1);
      const bLin = clamp(v * (1 + 0.08 * cool), 0, 1);

      // Encode linear → sRGB byte for SRGBColorSpace DataTexture
      const toSrgb = (c) => Math.round(clamp(c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055, 0, 1) * 255);
      const o = (iy * size + ix) * 4;
      data[o] = toSrgb(rLin);
      data[o + 1] = toSrgb(gLin);
      data[o + 2] = toSrgb(bLin);
      data[o + 3] = 255;
    }
  }

  const tex = new DataTexture(data, size, size, RGBAFormat);
  tex.colorSpace = SRGBColorSpace;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Mirror-polished stainless-steel material driven by a procedural chrome matcap, modulated by the
 * scene's day/night colour (U.uLight): darkens naturally with night tint while keeping bright
 * specular reflection bands glinting.
 */
export function steelMatcapMaterial({ U }) {
  const matcap = createChromeMatcapTexture(256);
  const m = new MeshMatcapMaterial({ matcap, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLight = U.uLight;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLight;")
      .replace("#include <opaque_fragment>", `{
	float steelLum = dot( outgoingLight, vec3( 0.299, 0.587, 0.114 ) );
	float steelSpec = smoothstep( 0.52, 0.90, steelLum );
	vec3 specTint = max( uLight, mix( uLight, vec3( 0.94, 0.97, 1.0 ), 0.68 ) );
	outgoingLight *= mix( uLight, specTint, steelSpec );
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "dshp-steel-matcap";
  m.userData.ownedMatcap = matcap;
  return m;
}

/**
 * Shadow-map material for one pack mesh. Every pack mesh gets its own: the renderer's shared depth
 * material keeps the last texture in its uniforms (a map coming and going does not change its
 * program), which would re-upload a pack's texture after the pack is gone. Sided parts: the hidden
 * mirror copy must not cast a shadow either.
 */
export function depthMaterial({ sided = false, map = null, alphaTest = 0 } = {}) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: alphaTest > 0 ? map : null });
  if (alphaTest > 0) m.alphaTest = alphaTest;
  if (sided) {
    m.onBeforeCompile = (sh) => patchSided(sh, true);
    m.customProgramCacheKey = () => "dshp-depth-sided";
  }
  return m;
}
