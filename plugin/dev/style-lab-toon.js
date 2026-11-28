/**
 * Style lab: materials for the cel-shaded world (B) and the soft anime-background world (C).
 *
 *   worldToon     the maid's recipe (src/scene/characters/materials.js toonMaterial) on a
 *                 MeshLambertMaterial, so the world also receives cast shadows: a fixed light
 *                 direction in view space (the maid's uLightDir), lit / soft band / shadow multiplied
 *                 by the raw shadow colour, then × uLight (day/night). steps = 3 adds a mid tone with
 *                 softer edges (C), rim > 0 adds a gentle fresnel rim (C).
 *   worldOutline  inverted hull: back faces pushed out along smoothed normals by a width that is
 *                 `px` screen pixels at that depth, clamped to [minW, maxW] planet units; per-vertex
 *                 colour (the ink) and per-vertex width multiplier aW.
 *   toonOcean     opaque sphere; colour bands from a signed-distance texture of the coastline
 *                 (island-local x/z), white foam at the shore, a second broken foam line, highlights.
 */
import {
  BackSide, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, MeshBasicMaterial, MeshLambertMaterial,
  RedFormat, ShaderMaterial, Vector2,
} from "three";
import { rawColor } from "../src/scene/characters/materials.js";

// the maid's ramp (shadow → soft over 0.40..0.50, soft → lit over 0.50..0.53), with the lower band
// narrowed to 0.45..0.49: on big gently curving terrain the maid's wide band reads as a smudge
const RAMP2 = `
	vec3 toonSoft = mix( uShadow, vec3( 1.0 ), 0.45 );
	vec3 toonR = th < 0.5 ? mix( uShadow, toonSoft, smoothstep( 0.45, 0.49, th ) ) : mix( toonSoft, vec3( 1.0 ), smoothstep( 0.50, 0.53, th ) );
	toonR = min( toonR, mix( uShadow, vec3( 1.0 ), smoothstep( 0.45, 0.55, tsh ) ) );`;

const RAMP3 = `
	vec3 toonMid = mix( uShadow, vec3( 1.0 ), 0.58 );
	vec3 toonR = mix( mix( uShadow, toonMid, smoothstep( 0.34, 0.46, th ) ), vec3( 1.0 ), smoothstep( 0.58, 0.72, th ) );
	toonR = min( toonR, mix( mix( uShadow, toonMid, 0.3 ), vec3( 1.0 ), smoothstep( 0.3, 0.75, tsh ) ) );`;

const RIM = `
	{
		vec3 tv = normalize( vViewPosition );
		float rimF = pow( 1.0 - clamp( dot( tn, tv ), 0.0, 1.0 ), 2.6 );
		outgoingLight += uRimColor * rimF * uRim * uLight * mix( 0.55, 1.0, smoothstep( 0.4, 0.6, th ) );
	}`;

/** Cel material for world geometry (vertex colours). */
export function worldToonMaterial({ U, steps = 2, shadow = "#9496CC", rim = 0, rimColor = 0xdcecff, side }) {
  const m = new MeshLambertMaterial({ vertexColors: true });
  if (side != null) m.side = side;
  const uni = { uShadow: { value: rawColor(shadow) }, uRim: { value: rim }, uRimColor: { value: new Color(rimColor) } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLight = U.uLight;
    sh.uniforms.uLightDir = U.uLightDir;
    Object.assign(sh.uniforms, uni);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLight;\nuniform vec3 uLightDir;\nuniform vec3 uShadow;\nuniform float uRim;\nuniform vec3 uRimColor;")
      .replace("#include <opaque_fragment>", `
	{
		vec3 tn = normalize( normal );
		float th = dot( tn, uLightDir ) * 0.5 + 0.5;
		float tsh = 1.0;
		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
			if ( receiveShadow ) tsh = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
		#endif
		${steps === 3 ? RAMP3 : RAMP2}
		outgoingLight = diffuseColor.rgb * toonR * uLight;
		${rim > 0 ? RIM : ""}
	}
	#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `lab-toon-${steps}-${rim > 0 ? 1 : 0}`;
  m.userData.uni = uni;
  return m;
}

/** Inverted-hull outline with a screen-pixel width (clamped in planet units). */
export function worldOutlineMaterial({ U, px = 1, minW = 0.0001, maxW = 0.0009, resY = 800 }) {
  const m = new MeshBasicMaterial({ vertexColors: true, side: BackSide });
  const uni = { uPx: { value: px }, uMinW: { value: minW }, uMaxW: { value: maxW }, uResY: { value: resY } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.uniforms.uLight = U.uLight;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aW;\nuniform float uPx;\nuniform float uMinW;\nuniform float uMaxW;\nuniform float uResY;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
	{
		vec4 olMv = modelViewMatrix * vec4( transformed, 1.0 );
		float olPx = 2.0 * max( - olMv.z, 1e-4 ) / ( projectionMatrix[ 1 ][ 1 ] * uResY );
		transformed += normalize( normal ) * clamp( uPx * olPx, uMinW, uMaxW ) * aW;
	}`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLight;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb *= uLight;");
  };
  m.customProgramCacheKey = () => "lab-outline";
  m.userData.uni = uni;
  return m;
}

/**
 * Signed distance (planet units, + in the sea) to the waterline polygon, in island-local x/z over
 * [-half, half]², as a half-float texture (linear filtering is fine for a distance field).
 */
export function coastSdfTexture(waterR, { half = 0.42, n = 320, segs = 360 } = {}) {
  const px = new Float64Array(segs + 1), pz = new Float64Array(segs + 1);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const rho = waterR(a);
    px[i] = Math.cos(a) * rho; pz[i] = Math.sin(a) * rho;
  }
  const data = new Uint16Array(n * n);
  for (let iz = 0; iz < n; iz++) {
    const z = ((iz + 0.5) / n * 2 - 1) * half;
    for (let ix = 0; ix < n; ix++) {
      const x = ((ix + 0.5) / n * 2 - 1) * half;
      let best = Infinity;
      for (let i = 0; i < segs; i++) {
        const ax = px[i], az = pz[i], bx = px[i + 1] - ax, bz = pz[i + 1] - az;
        let t = ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = x - ax - bx * t, dz = z - az - bz * t;
        const d2 = dx * dx + dz * dz;
        if (d2 < best) best = d2;
      }
      const inside = Math.hypot(x, z) < waterR(Math.atan2(z, x));
      data[iz * n + ix] = DataUtils.toHalfFloat(inside ? -Math.sqrt(best) : Math.sqrt(best));
    }
  }
  const tex = new DataTexture(data, n, n, RedFormat, HalfFloatType);
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return { tex, half };
}

const OCEAN_VS = `
uniform mat4 uIslandInv;
varying vec3 vLocal;
varying vec3 vN;
varying vec3 vV;
void main() {
	vec4 wp = modelMatrix * vec4( position, 1.0 );
	vLocal = ( uIslandInv * wp ).xyz;
	vec4 mv = viewMatrix * wp;
	vN = normalize( normalMatrix * normal );
	vV = normalize( - mv.xyz );
	gl_Position = projectionMatrix * mv;
}`;

const OCEAN_FS = `
uniform sampler2D uSdf;
uniform float uHalf;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uHi;
uniform vec3 uSky;
uniform vec3 uLight;
uniform float uTime;
uniform float uSoft;
uniform vec2 uStreak;
varying vec3 vLocal;
varying vec3 vN;
varying vec3 vV;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float sdf( vec2 p ) {
	vec2 uv = p / ( 2.0 * uHalf ) + 0.5;
	if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) return 0.5;
	return texture2D( uSdf, uv ).r;
}
// short highlight dashes on open water, lined up with the screen's horizontal
float streaks( vec2 p, float cell, float seed ) {
	vec2 q = p / cell;
	vec2 c = floor( q );
	vec2 f = fract( q ) - 0.5;
	float h = hash( c + seed );
	if ( h < 0.62 ) return 0.0;
	vec2 o = vec2( hash( c + 1.7 + seed ), hash( c + 3.1 + seed ) ) - 0.5;
	vec2 e = f - o * 0.5;
	e = vec2( dot( e, uStreak ), dot( e, vec2( - uStreak.y, uStreak.x ) ) ) * vec2( 1.0, 5.5 );
	float on = smoothstep( 0.2, 0.5, sin( uTime * 0.9 + h * 40.0 ) );
	return ( 1.0 - smoothstep( 0.1, 0.13, length( e ) ) ) * on;
}
void main() {
	float d = vLocal.y > - 0.5 ? sdf( vLocal.xz ) : 0.5;
	float ang = atan( vLocal.z, vLocal.x );
	float aa = max( fwidth( d ), 1e-5 );
	vec3 col;
	if ( uSoft < 0.5 ) {
		// B: flat bands with crisp edges
		float wob = 0.0011 * sin( ang * 17.0 + uTime * 1.7 ) + 0.0007 * sin( ang * 37.0 - uTime * 2.3 );
		col = uDeep;
		col = mix( col, uMid, 1.0 - smoothstep( - aa, aa, d - 0.058 + wob * 2.0 ) );
		col = mix( col, uShallow, 1.0 - smoothstep( - aa, aa, d - 0.024 + wob ) );
		float r2 = 0.0125 + 0.0022 * sin( uTime * 1.1 );
		float dash = step( 0.38, fract( ang * 4.5 + 0.12 * sin( ang * 7.0 + uTime * 0.5 ) ) );
		float line2 = 1.0 - smoothstep( 0.0008 - aa, 0.0008 + aa, abs( d - r2 + wob ) );
		col = mix( col, uFoam, line2 * dash );
		col = mix( col, uFoam, 1.0 - smoothstep( - aa, aa, d - 0.0042 + wob ) );
		col = mix( col, uHi, streaks( vLocal.xz, 0.036, 0.0 ) * step( 0.07, d ) );
	} else {
		// C: soft depth gradient, soft foam, a faint second ring, sky sheen toward the horizon
		float wob = 0.0009 * sin( ang * 13.0 + uTime * 1.3 ) + 0.0006 * sin( ang * 29.0 - uTime * 1.9 );
		col = mix( uShallow, uMid, smoothstep( 0.0, 0.04, d ) );
		col = mix( col, uDeep, smoothstep( 0.035, 0.16, d ) );
		float r2 = 0.014 + 0.0025 * sin( uTime * 0.9 );
		float dash = smoothstep( 0.2, 0.5, fract( ang * 4.0 + 0.1 * sin( ang * 6.0 ) ) );
		float ring = ( 1.0 - smoothstep( 0.0, 0.0024, abs( d - r2 + wob ) ) ) * dash * 0.55;
		float foam = 1.0 - smoothstep( 0.0022, 0.0075, d + wob );
		col = mix( col, uFoam, max( foam, ring ) );
		col = mix( col, uHi, streaks( vLocal.xz, 0.04, 5.0 ) * 0.7 * smoothstep( 0.05, 0.09, d ) );
		float fres = pow( 1.0 - clamp( dot( vN, vV ), 0.0, 1.0 ), 3.0 );
		col = mix( col, uSky, fres * 0.45 );
	}
	gl_FragColor = vec4( col * uLight, 1.0 );
	#include <colorspace_fragment>
}`;

/** Toon ocean (B: soft = false, C: soft = true). */
export function toonOceanMaterial({ U, sdf, colors, soft, time }) {
  const C = (h) => new Color(h);
  return new ShaderMaterial({
    uniforms: {
      uSdf: { value: sdf.tex }, uHalf: { value: sdf.half }, uIslandInv: { value: null },
      uDeep: { value: C(colors.deep) }, uMid: { value: C(colors.mid) }, uShallow: { value: C(colors.shallow) },
      uFoam: { value: C(colors.foam) }, uHi: { value: C(colors.hi) }, uSky: { value: C(colors.sky ?? colors.hi) },
      uLight: U.uLight, uTime: time, uSoft: { value: soft ? 1 : 0 }, uStreak: { value: new Vector2(1, 0) },
    },
    vertexShader: OCEAN_VS,
    fragmentShader: OCEAN_FS,
  });
}
