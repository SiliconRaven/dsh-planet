/**
 * Style D materials (docs/M3b-world.md §1; ported from dev/style-lab-anime-fx.js), for a planet whose
 * islands are merged into one mesh per material:
 *
 *   toon     MeshLambertMaterial (so it takes the sun's shadow map) whose output is replaced: a
 *            procedural paint per aMat (grass + the ground mask's paths / paving / soil, lip strokes, rock
 *            strata and cracks, wet/dry sand, leaf dapple, roof tiles, wood, bark, plaster, stones, pond
 *            water, garden soil) in each island's biome colours, then a crisp cel ramp from the
 *            characters' view-space light: blue-violet shadow, a saturated band at the terminator, a
 *            rim on the far side, × uLight (day/night), a blue night that keeps its colours, warm
 *            pools under lamps and windows at night, aerial haze toward the horizon.
 *   cards    the same, with an alpha-tested leaf texture, double-sided.
 *   outline  inverted hulls: `px` screen pixels × (ref / depth) (thinner far away), clamped.
 *   lines    crease lines, pulled toward the camera, fading out with distance.
 *   glass    windows and lamps: day glass with glints; warm at night (above 1, so it blooms).
 *   ocean    the sphere (deep water, strokes, sparkles, sky sheen, haze) and the shore rings
 *            (shallow → mid by distance from the waterline, foam line, foam sliding along the shore,
 *            wave lines rolling in), the rings blended over the sphere.
 *   sky      a dome round the camera: sky gradient from the visible horizon, sun glow, a moon that
 *            stays put in the island's sky, stars, cel cumulus — fading into space (a dark gradient
 *            round the planet, stars) as the camera rises to the overview.
 */
import {
  BackSide, CanvasTexture, Color, DataTexture, DoubleSide, LineBasicMaterial, MeshBasicMaterial, MeshDepthMaterial,
  MeshLambertMaterial, RGBADepthPacking, ShaderMaterial, Vector2, Vector3, Vector4,
} from "three";
import { rawColor } from "./characters/materials.js";
import { BIOME_IDS, PAVE_IDS, PAVINGS } from "./geo.js";
import { mulberry32 } from "./util.js";

const TAU = Math.PI * 2;
const C = (hex) => new Color(hex);

export const LOOK = {
  soft: 0.004, band: 0.75, bandW: 0.05, term: 0.5, rimW: 0.62, rim: 0.55,
  outline: { px: 1.4, ref: 0.55, minW: 0.00005, maxW: 0.00042 },
  bloom: { day: [0.5, 0.42, 1.04], night: [0.85, 0.5, 0.62] }, hazeK: 0.85, shadow: "#8C8ED8",
};

/** Ground colours by biome (index = BIOME_IDS): grass three tones, lip, rock strata, sand dry / wet. */
const BIOME_PAL = {
  meadow: { grass: [0x6bb05b, 0x8fcb62, 0xbadf74], lip: 0x4b9a55, rock: [0xf0dfc6, 0xdcc4a8, 0xc7aa8f], sand: [0xf8e5bc, 0xd8b88b] },
  forest: { grass: [0x4f9a52, 0x6db45a, 0x93c867], lip: 0x3f8a4c, rock: [0xe6d6c0, 0xd2bba2, 0xbaa08a], sand: [0xf0dcb4, 0xcfae84] },
  sakura: { grass: [0x74b35e, 0x98cc6c, 0xc6e08a], lip: 0x5a9e56, rock: [0xf2e0d0, 0xdfc6b6, 0xcaa99a], sand: [0xfae8c8, 0xdcbc94] },
  autumn: { grass: [0x96a24e, 0xb7b45a, 0xd9c46c], lip: 0x7f8f44, rock: [0xeedcc2, 0xd9bfa1, 0xc4a283], sand: [0xf6e0b4, 0xd4b284] },
  tropical: { grass: [0x4cab58, 0x6fca5e, 0xa1e070], lip: 0x3e9a50, rock: [0xf4e4c8, 0xe2c9a6, 0xcfae8a], sand: [0xfff0cc, 0xe6c896] },
  snow: { grass: [0xcfdcea, 0xe6eef7, 0xfbfdff], lip: 0xb9cbe0, rock: [0xd6dde8, 0xc0cad8, 0xa9b5c6], sand: [0xe8eef4, 0xc4cfdb] },
  oasis: { grass: [0xcdb47e, 0xdcc48e, 0xa8c46a], lip: 0xb89a62, rock: [0xf2d6a8, 0xe2bd88, 0xcfa070], sand: [0xfbe8bc, 0xddbe88] },
  // 江南: lush blue-green grass, pale grey 太湖 stone; 高原: a cooler, drier green, dark grey-blue rock
  jiangnan: { grass: [0x5aa46a, 0x7cc07a, 0xa6d78e], lip: 0x4a9462, rock: [0xe6e5e0, 0xd2cfc8, 0xbab6ae], sand: [0xeee8d8, 0xcbc2ac] },
  highland: { grass: [0x6c8f62, 0x8aa96e, 0xafc08c], lip: 0x5a7a54, rock: [0xb4b7be, 0x9da1aa, 0x838894], sand: [0xdcd6c6, 0xb6ad98] },
  // 都市: paved — cool grey concrete tiles, a dark kerb, steel-grey rock, pale grey sand
  city: { grass: [0x8b909c, 0x9ea3ae, 0xb7bcc6], lip: 0x5e6472, rock: [0xa3a8b3, 0x8c919c, 0x747a86], sand: [0xd2d0cb, 0xaeaba5] },
};

const PAL = {
  day: {
    seam: 0x9c8072, crack: 0x6c5464, path: 0xebd09d, pathEdge: 0xc9a173, plaza: [0xf4ede2, 0xe1d4c2], grout: 0xb3a28f, soil: 0x9b6f4a,
    rim: [1.0, 0.96, 0.9], haze: 0xcde8ff,
    sky: { zen: 0x2a63d6, mid: 0x55a2ee, hor: 0xc6e9ff, glow: 0xeff9ff, sun: [1.0, 0.93, 0.8] },
    cloud: { lit: [1.03, 1.03, 1.06], shadow: 0xa9aee6, band: 0xfff0ea, rim: [1.12, 1.1, 1.05] },
    ocean: { deep: 0x1c56c4, mid: 0x2b9be2, shallow: 0x67e4dc, foam: [1.06, 1.06, 1.06], spark: [1.9, 1.9, 1.8], refl: 0xd2ecff },
    space: { inner: 0x1a2560, outer: 0x05081a, glow: 0x3d6fd8 },
  },
  night: {
    rim: [0.42, 0.58, 1.0], haze: 0x27336e,
    sky: { zen: 0x060b26, mid: 0x111c52, hor: 0x2a3678, glow: 0x463f8c, sun: [0.0, 0.0, 0.0] },
    cloud: { lit: [0.13, 0.16, 0.32], shadow: 0x161d48, band: 0x222c62, rim: [0.3, 0.4, 0.75] },
    ocean: { deep: 0x0a1c4a, mid: 0x103270, shallow: 0x1b5786, foam: [0.34, 0.44, 0.7], spark: [0.85, 0.95, 1.45], refl: 0x26336e },
    space: { inner: 0x10153a, outer: 0x03050e, glow: 0x2a3f9a },
  },
};

// ---------------------------------------------------------------- GLSL

export const NOISE = /* glsl */`
float aHash12( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float aHash13( vec3 p3 ) { p3 = fract( p3 * 0.1031 ); p3 += dot( p3, p3.zyx + 31.32 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float aNoise( vec2 p ) {
	vec2 i = floor( p ), f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( aHash12( i ), aHash12( i + vec2( 1.0, 0.0 ) ), u.x ), mix( aHash12( i + vec2( 0.0, 1.0 ) ), aHash12( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float aNoise3( vec3 p ) {
	vec3 i = floor( p ), f = fract( p ); vec3 u = f * f * ( 3.0 - 2.0 * f );
	float a = aHash13( i ), b = aHash13( i + vec3( 1.0, 0.0, 0.0 ) ), c = aHash13( i + vec3( 0.0, 1.0, 0.0 ) ), d = aHash13( i + vec3( 1.0, 1.0, 0.0 ) );
	float e = aHash13( i + vec3( 0.0, 0.0, 1.0 ) ), f1 = aHash13( i + vec3( 1.0, 0.0, 1.0 ) ), g = aHash13( i + vec3( 0.0, 1.0, 1.0 ) ), h = aHash13( i + vec3( 1.0, 1.0, 1.0 ) );
	return mix( mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ), mix( mix( e, f1, u.x ), mix( g, h, u.x ), u.y ), u.z );
}
float aFbm( vec2 p ) {
	float s = 0.0, a = 0.5;
	// (DSHP_LITE: the quality levels for weak GPUs paint the ground with less detail: two octaves here)
	#ifdef DSHP_LITE
	for ( int i = 0; i < 2; i ++ ) { s += a * aNoise( p ); p = mat2( 1.6, 1.2, - 1.2, 1.6 ) * p + 3.1; a *= 0.5; }
	return s / 0.75;
	#else
	for ( int i = 0; i < 4; i ++ ) { s += a * aNoise( p ); p = mat2( 1.6, 1.2, - 1.2, 1.6 ) * p + 3.1; a *= 0.5; }
	return s / 0.9375;
	#endif
}
vec3 aSat( vec3 c, float k ) { float l = dot( c, vec3( 0.299, 0.587, 0.114 ) ); return max( vec3( 0.0 ), mix( vec3( l ), c, k ) ); }
float aFade( float perPx ) { return 1.0 - smoothstep( 0.18, 0.45, perPx ); }
`;

const NB = BIOME_IDS.length;
const NP = PAVE_IDS.length;
const TOON_PARS = /* glsl */`
uniform vec3 uLight;
uniform vec3 uLightDir;
uniform vec3 uShadow;
uniform float uSoft, uBand, uBandW, uTerm, uRimW, uRim, uHazeK, uHorizonD, uNightK, uGlowR, uInkOn, uSpace, uPlanetR;
uniform vec3 uRimCol, uHaze, uWarm, uInk;
uniform vec2 uRimDir;
uniform vec3 uGrassA[ ${NB} ], uGrassB[ ${NB} ], uGrassC[ ${NB} ], uLipC[ ${NB} ], uRockA[ ${NB} ], uRockB[ ${NB} ], uRockC[ ${NB} ], uSandC[ ${NB} ], uSandWet[ ${NB} ];
uniform vec3 uSeam, uCrack, uPath, uPathEdge, uPlaza0, uPlaza1, uGrout, uSoil, uWaterS, uWaterM;
uniform vec3 uPaveA[ ${NP} ], uPaveB[ ${NP} ], uPaveG[ ${NP} ], uPaveE[ ${NP} ];
uniform float uPaveT[ ${NP} ], uPaveS[ ${NP} ], uPaveEK[ ${NP} ];
uniform sampler2D uGround;
uniform vec3 uGlow[ 16 ];
uniform int uGlowN;
uniform float uTime;
varying float vMat;
varying vec2 vUv2;
varying vec3 vLocal;
varying vec3 vWPos;
varying vec3 vNV;
${NOISE}
vec3 aVoronoi( vec2 x ) {
	vec2 n = floor( x ), f = fract( x );
	float m1 = 8.0, m2 = 8.0, id = 0.0;
	for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) {
		vec2 g = vec2( float( i ), float( j ) );
		vec2 o = vec2( aHash12( n + g ), aHash12( n + g + 17.3 ) ) * 0.7 + 0.15;
		vec2 r = g + o - f; float d = dot( r, r );
		if ( d < m1 ) { m2 = m1; m1 = d; id = aHash12( n + g + 5.1 ); } else if ( d < m2 ) { m2 = d; }
	}
	return vec3( sqrt( m1 ), sqrt( m2 ) - sqrt( m1 ), id );
}
/**
 * The paving of style v at p (island-local x / z): its pattern (geo.js PAVINGS), and a line along the
 * path's edges where the style has one. pe: the paving mask's signed distance (< 0 inside).
 */
vec3 aPave( vec2 p, int v, float pe ) {
	int t = int( uPaveT[ v ] + 0.5 );
	float sc = uPaveS[ v ];
	vec3 A = uPaveA[ v ], B = uPaveB[ v ], G = uPaveG[ v ];
	vec3 st;
	// (Voronoi cells and fbm patches: one call site each, whichever style asks; see aGrassPaint)
	vec3 vo = vec3( 0.0 );
	if ( t == 0 || t == 3 || t == 5 || t == 10 ) vo = aVoronoi( p * sc * ( t == 3 ? 0.35 : t == 10 ? 0.42 : 1.0 ) );
	float fA = 0.0, fB = 0.0;
	if ( t >= 7 && t <= 10 ) fA = aFbm( t == 7 ? p * sc * 0.42 : t == 8 ? p * sc * 0.55 + vec2( 2.1, 5.7 ) : t == 9 ? p * 22.0 + vec2( 3.7, 9.2 ) : p * 34.0 + vec2( 11.4, - 6.2 ) );
	if ( t == 7 ) fB = aFbm( p * sc * 1.15 + vec2( 7.3, - 4.1 ) );
	if ( t == 0 || t == 5 ) {
		// cobbles; stepping stones in moss (wider joints, the moss shows)
		st = mix( A, B, vo.z );
		float gw = ( t == 5 ? 0.24 : 0.05 ) + 0.25 * clamp( fwidth( p.x ) * sc, 0.0, 1.0 );
		st = mix( G, st, smoothstep( gw * 0.6, gw, vo.y ) );
	} else if ( t == 3 ) {
		// gravel: fine grains, a few darker pebbles
		float n = aNoise( p * sc ) * 0.6 + aNoise( p * sc * 2.7 ) * 0.4;
		st = mix( A, B, smoothstep( 0.3, 0.7, n ) );
		st = mix( st, G, ( 1.0 - smoothstep( 0.0, 0.22, vo.x ) ) * step( 0.78, vo.z ) * 0.7 * aFade( fwidth( p.x ) * sc * 0.35 ) );
	} else if ( t == 4 ) {
		// Rain collects in shallow patches. Broken reflections pick up the sky at grazing angles.
		float grain = aNoise( p * sc );
		float water = smoothstep( 0.50, 0.64, aNoise( p * vec2( 28.0, 49.0 ) ) + ( grain - 0.5 ) * 0.13 );
		st = mix( mix( A, B, grain ), G, water * 0.72 );
		vec3 eye = normalize( ( viewMatrix * vec4( cameraPosition - vWPos, 0.0 ) ).xyz );
		float grazing = 1.0 - clamp( abs( dot( normalize( vNV ), eye ) ), 0.0, 1.0 );
		float streak = aNoise( p * vec2( 72.0, 310.0 ) );
		vec3 sky = mix( vec3( 0.12, 0.23, 0.33 ), vec3( 0.04, 0.35, 0.53 ), uNightK );
		vec3 neon = mix( sky, vec3( 0.46, 0.07, 0.30 ), smoothstep( 0.55, 0.8, aNoise( p * 26.0 ) ) );
		st += neon * water * ( 0.08 + 0.82 * grazing * grazing ) * ( 0.45 + 0.55 * streak );
	} else if ( t == 7 ) {
		// compacted dirt: warm ochre/tan multi-frequency FBM patches + earthy grit (never green)
		float patch1 = fA;
		float patch2 = fB;
		float grit = aNoise( p * sc * 4.8 ) * aFade( fwidth( p.x ) * sc * 4.8 );
		st = mix( B, A, smoothstep( 0.28, 0.72, patch1 * 0.65 + patch2 * 0.35 ) );
		st = mix( st, G, smoothstep( 0.62, 0.86, patch2 ) * 0.36 );
		st *= 0.92 + 0.15 * grit;
	} else if ( t == 8 ) {
		// poured concrete slabs: crisp expansion-joint grid, per-panel lightness shift, subtle weathering
		vec2 q = p * sc;
		vec2 cell = floor( q );
		vec2 f = fract( q );
		float h = aHash12( cell );
		st = mix( A, B, h );
		float stain = fA;
		st *= 0.93 + 0.11 * stain;
		st *= 0.97 + 0.06 * aNoise( p * sc * 6.0 ) * aFade( fwidth( q.x ) * 6.0 );
		vec2 fw = fwidth( q ) + 1e-4;
		float jw = 0.03;
		float gx = smoothstep( 0.0, jw + fw.x * 1.2, min( f.x, 1.0 - f.x ) );
		float gy = smoothstep( 0.0, jw + fw.y * 1.2, min( f.y, 1.0 - f.y ) );
		st = mix( G, st, mix( 0.82, min( gx, gy ), aFade( max( fw.x, fw.y ) * 2.2 ) ) );
	} else if ( t == 9 ) {
		// dry industrial asphalt: deep charcoal aggregate grain + subtle tar wear (no neon puddles)
		float wear = fA;
		float grain = aNoise( p * sc ) * 0.65 + aNoise( p * sc * 2.4 ) * 0.35;
		st = mix( B, A, smoothstep( 0.25, 0.75, wear ) );
		st = mix( st, G, smoothstep( 0.62, 0.85, aNoise( p * 48.0 ) ) * 0.28 );
		st *= 0.90 + 0.20 * grain * aFade( fwidth( p.x ) * sc );
	} else if ( t == 10 ) {
		// industrial cinder earth: dark charcoal-brown clinker flecks + soot variation (steampunk)
		float soot = fA;
		float fineC = aNoise( p * sc ) * 0.55 + aNoise( p * sc * 2.6 ) * 0.45;
		st = mix( B, A, smoothstep( 0.3, 0.72, soot ) );
		float clinker = ( 1.0 - smoothstep( 0.0, 0.26, vo.x ) ) * step( 0.66, vo.z ) * aFade( fwidth( p.x ) * sc * 0.42 );
		st = mix( st, G, clinker * 0.68 );
		st *= 0.91 + 0.18 * fineC * aFade( fwidth( p.x ) * sc );
	} else {
		// slabs (1), bricks (2), square tiles (6): rows, every other one shifted half a stone
		vec2 q = p * sc;
		if ( t == 1 ) q.x *= 0.6;
		if ( t == 2 ) q.x *= 0.5;
		float row = floor( q.y );
		if ( t != 6 ) q.x += 0.5 * mod( row, 2.0 );
		vec2 f = fract( q );
		float h = aHash12( vec2( floor( q.x ), row ) );
		st = mix( A, B, h );
		vec2 fw = fwidth( q ) + 1e-4;
		float gx = smoothstep( 0.0, 0.05 + fw.x, min( f.x, 1.0 - f.x ) ), gy = smoothstep( 0.0, 0.07 + fw.y, min( f.y, 1.0 - f.y ) );
		st = mix( G, st, mix( 1.0, min( gx, gy ), aFade( max( fw.x, fw.y ) * 3.0 ) ) );
		st *= 0.97 + 0.06 * aNoise( p * sc * 3.0 ) * aFade( fw.x * 3.0 );
	}
	// a line along the edges (lane markings, guide lines)
	if ( uPaveEK[ v ] > 0.5 ) {
		float aa = fwidth( pe ) + 1e-4;
		float band = smoothstep( - 0.15 - aa, - 0.135, pe ) * ( 1.0 - smoothstep( - 0.095, - 0.08 + aa, pe ) );
		st = mix( st, uPaveE[ v ], band );
	}
	return st;
}
/** 0 near, 1 far: how much of the island one pixel covers (M3b §12: far away, paths and plazas calm down) */
float aFar( vec3 lp ) { return smoothstep( 0.0005, 0.0024, length( fwidth( lp.xz ) ) ); }
/**
 * Grass with the ground paint (garden soil, dirt paths). The paving on top is laid by aGrassPave once
 * aPave has drawn its pattern: D3D's shader compiler copies a function into every place it is called,
 * and with aPave inside this one (called from two places) plus its own call the world program took
 * ~8 s to compile per variant, the page frozen meanwhile. So aPave and this have one call site each.
 * pe: the paving mask's signed distance (< 0.25: paving here; 1.0: none); grassC, keep: for aGrassPave.
 */
vec3 aGrassPaint( vec3 lp, int b, int pv, out float pe, out vec3 grassC, out float keep ) {
	vec2 p = lp.xz;
	pe = 1.0;
	keep = 1.0;
	float far = aFar( lp );
	vec2 q = mat2( 0.8, - 0.6, 0.6, 0.8 ) * p * 30.0;
	q.y *= 2.3;
	float fine = aFade( fwidth( p.x ) * 520.0 );
	// (lite: no fine grain, no blades, no grit on the paths: they are below a pixel at that resolution)
	float n = aFbm( q );
	#ifndef DSHP_LITE
	n += 0.16 * ( aNoise( p * 520.0 ) - 0.5 ) * fine;
	#endif
	float sw = 0.025;
	vec3 c = mix( uGrassA[ b ], uGrassB[ b ], smoothstep( 0.37 - sw, 0.37 + sw, n ) );
	c = mix( c, uGrassC[ b ], smoothstep( 0.6 - sw, 0.6 + sw, n ) );
	#ifndef DSHP_LITE
	vec2 s = p * 900.0;
	vec2 sf = fract( s ) - 0.5;
	float h = aHash12( floor( s ) );
	float blade = step( 0.7, h ) * ( 1.0 - smoothstep( 0.05, 0.12, abs( sf.x + sf.y * ( h - 0.85 ) * 2.0 ) ) ) * step( abs( sf.y ), 0.4 );
	c *= 1.0 - 0.14 * blade * aFade( fwidth( s.x ) );
	#endif
	if ( pv == ${PAVE_IDS.indexOf("cyberpunk")} && b == ${BIOME_IDS.indexOf("city")} ) {
		// The unpainted lots of a neon city are service courts: broad concrete panels between roads.
		vec2 tile = p * 29.0;
		tile.x += 0.5 * mod( floor( tile.y ), 2.0 );
		vec2 edge = abs( fract( tile ) - 0.5 );
		float joint = smoothstep( 0.465, 0.495, max( edge.x, edge.y ) );
		c = mix( vec3( 0.128, 0.147, 0.183 ), vec3( 0.182, 0.199, 0.223 ), aHash12( floor( tile ) ) );
		c *= ( 0.96 + 0.07 * n ) * ( 1.0 - 0.38 * joint * ( 1.0 - far ) );
	}
	grassC = c;
	if ( vUv2.x < 0.0 ) return c;
	vec3 m = texture2D( uGround, vUv2 ).rgb;
	// far away the ground paint keeps only a hint of itself: green land with villages, not tan and white blotches
	keep = 1.0 - 0.72 * far;
	// garden soil: furrows
	float ps = 0.5 - m.b + 0.06 * ( aNoise( p * 300.0 ) - 0.5 );
	if ( ps < 0.2 ) {
		float aa = fwidth( ps ) + 1e-4;
		vec3 sc = uSoil * ( 0.86 + 0.2 * smoothstep( 0.3, 0.7, fract( ( p.x * 0.7 + p.y * 0.7 ) * 260.0 ) ) );
		c *= 1.0 - 0.2 * ( 1.0 - smoothstep( 0.0, 0.14, ps ) ) * step( 0.0, ps );
		c = mix( c, mix( grassC * 0.86, sc, keep ), 1.0 - smoothstep( - aa, aa, ps ) );
	}
	// dirt paths, the yard, clearings
	#ifdef DSHP_LITE
	float pd = 0.5 - m.r + 0.13 * ( aNoise( p * 240.0 ) - 0.5 );
	#else
	float pd = 0.5 - m.r + 0.13 * ( aNoise( p * 240.0 ) - 0.5 ) + 0.07 * ( aNoise( p * 800.0 ) - 0.5 ) * fine;
	#endif
	if ( pd < 0.25 ) {
		float aa = fwidth( pd ) + 1e-4;
		vec3 pc = mix( uPath, uPathEdge, smoothstep( - 0.22, 0.0, pd ) );
		#ifndef DSHP_LITE
		pc *= 0.95 + 0.1 * aNoise( p * 650.0 ) * fine;
		#endif
		c *= 1.0 - 0.18 * ( 1.0 - smoothstep( 0.0, 0.14, pd ) ) * step( 0.0, pd );
		c = mix( c, mix( grassC * vec3( 0.97, 0.93, 0.8 ), pc, keep ), 1.0 - smoothstep( - aa, aa, pd ) );
	}
	// paving: the plaza, stone paths
	// (asphalt keeps a straight kerb: a wobbly edge reads as a puddle, not a street)
	pe = 0.5 - m.g + ( uPaveT[ pv ] == 4.0 ? 0.012 : 0.08 ) * ( aNoise( p * 300.0 ) - 0.5 );
	return c;
}
/** The paving over grass c where pe < 0.25: st is its pattern (aPave; each style paves its own way, geo.js PAVINGS). */
vec3 aGrassPave( vec3 c, vec3 st, float pe, vec3 grassC, float keep ) {
	st *= 1.0 - 0.1 * smoothstep( - 0.3, - 0.12, pe );
	float aa2 = fwidth( pe ) + 1e-4;
	c *= 1.0 - 0.2 * ( 1.0 - smoothstep( 0.0, 0.14, pe ) ) * step( 0.0, pe );
	return mix( c, mix( grassC * vec3( 0.98, 0.95, 0.86 ), st, keep ), 1.0 - smoothstep( - aa2, aa2, pe ) );
}
vec3 aLipPaint( vec3 lp, int b ) {
	float ang = atan( lp.z, lp.x );
	float st = aNoise( vec2( ang * 520.0, lp.y * 160.0 ) );
	return uLipC[ b ] * ( 0.84 + 0.3 * st );
}
vec3 aRockPaint( vec3 lp, int b ) {
	float ang = atan( lp.z, lp.x );
	float yy = lp.y + 0.0024 * sin( ang * 7.0 + 1.3 ) + 0.0014 * sin( ang * 19.0 + 0.4 ) + 0.0014 * ( aNoise( vec2( ang * 30.0, lp.y * 200.0 ) ) - 0.5 );
	float bh = 0.0082;
	float band = floor( yy / bh );
	float fb = fract( yy / bh );
	float fw = fwidth( yy / bh );
	float h = aHash12( vec2( band, 3.7 ) );
	vec3 c = h < 0.45 ? uRockA[ b ] : ( h < 0.8 ? uRockB[ b ] : uRockC[ b ] );
	float u = ang / 6.2831853 * ( 150.0 + 60.0 * h ) + band * 0.37;
	float ui = floor( u ), uf = fract( u );
	float hb = aHash12( vec2( ui, band ) );
	c *= 0.93 + 0.12 * hb;
	float fu = fwidth( u );
	float joint = step( 0.72, hb ) * ( 1.0 - smoothstep( 0.0, 0.04 + fu, uf ) ) * smoothstep( 0.1, 0.25, fb ) * ( 1.0 - smoothstep( 0.6, 0.9, fb ) );
	float seam = 1.0 - smoothstep( 0.0, 0.07 + fw, fb );
	c = mix( c, uSeam, max( seam, joint * 0.8 ) * 0.85 );
	c *= 1.0 + 0.07 * smoothstep( 0.07, 0.16, fb ) * ( 1.0 - smoothstep( 0.16, 0.3, fb ) );
	c *= 0.95 + 0.08 * aNoise( vec2( ang * 300.0, lp.y * 1400.0 ) ) * aFade( fw * 4.0 );
	float cells = 84.0;
	float cu = ang / 6.2831853 * cells;
	float ci = floor( cu ), cf = fract( cu );
	float hc = aHash12( vec2( ci, 9.1 ) );
	if ( hc > 0.62 ) {
		float x0 = 0.25 + 0.5 * aHash12( vec2( ci, 2.3 ) );
		float jag = 0.14 * ( aNoise( vec2( ci * 7.0, lp.y * 600.0 ) ) - 0.5 );
		float y0 = mix( - 0.06, - 0.01, aHash12( vec2( ci, 4.4 ) ) );
		float y1 = y0 + 0.008 + 0.014 * aHash12( vec2( ci, 5.5 ) );
		float on = smoothstep( y0, y0 + 0.002, lp.y ) * ( 1.0 - smoothstep( y1 - 0.002, y1, lp.y ) );
		float cw = fwidth( cu ) * 0.8 + 0.02;
		c = mix( c, uCrack, on * ( 1.0 - smoothstep( cw * 0.5, cw, abs( cf - x0 - jag ) ) ) * 0.9 );
	}
	// in the shade of the grass lip; on a ramp the rock gives way to a sandy, grassy slope
	c *= 1.0 - 0.28 * smoothstep( - 0.013, - 0.0055, lp.y );
	vec3 ramp = mix( uSandC[ b ], uGrassA[ b ], smoothstep( - 0.02, - 0.004, lp.y ) ) * ( 0.94 + 0.08 * aNoise( lp.xz * 700.0 ) );
	c = mix( c, ramp, smoothstep( 0.35, 0.8, vUv2.x ) );
	// far away: one darker shore band, not light strata (a cake layer at the planet's limb)
	float far = aFar( lp );
	vec3 avg = ( uRockA[ b ] * 0.3 + uRockB[ b ] * 0.35 + uRockC[ b ] * 0.35 ) * vec3( 0.6, 0.6, 0.66 );
	return mix( c, mix( avg, ramp * 0.8, smoothstep( 0.35, 0.8, vUv2.x ) ), far * 0.9 );
}
vec3 aSandPaint( vec3 lp, int b ) {
	float above = vUv2.x;
	vec3 c = mix( uSandWet[ b ], uSandC[ b ], smoothstep( 0.0008, 0.0026, above ) );
	c *= 0.95 + 0.08 * aNoise( lp.xz * 900.0 ) * aFade( fwidth( lp.x ) * 900.0 );
	return c;
}
float aLeafPaint( vec3 lp ) {
	float n = aNoise3( lp * 1300.0 );
	return 0.9 + 0.2 * smoothstep( 0.45, 0.62, n ) * aFade( fwidth( lp.x ) * 1300.0 );
}
vec3 aRoofPaint( vec2 uv ) {
	float rows = uv.y / 0.0042;
	float ri = floor( rows ), rf = fract( rows );
	float u = uv.x / 0.0052 + 0.5 * mod( ri, 2.0 );
	float ui = floor( u ), uf = fract( u );
	float edgeV = 0.7 + 0.3 * ( 1.0 - pow( 2.0 * uf - 1.0, 2.0 ) );
	float fw = fwidth( rows );
	float fade = aFade( fw * 2.5 );
	float h = aHash12( vec2( ui, ri ) );
	float c = 0.94 + 0.1 * h * fade;
	c *= 1.0 + 0.08 * smoothstep( 0.2, 0.7, rf ) * fade;
	c *= 1.0 - 0.32 * smoothstep( edgeV - 0.02 - fw, edgeV, rf ) * fade;
	return vec3( c );
}
float aWoodPaint( vec2 uv ) {
	float g = aNoise( vec2( uv.x * 40.0, uv.y * 1500.0 ) );
	return 0.9 + 0.16 * smoothstep( 0.3, 0.75, g ) * aFade( fwidth( uv.y ) * 1500.0 );
}
float aBarkPaint( vec2 uv ) { return 0.84 + 0.22 * smoothstep( 0.35, 0.7, aNoise( vec2( uv.x * 9.0, uv.y * 260.0 ) ) ); }
float aWallPaint( vec2 uv, vec3 lp ) {
	float c = 0.97 + 0.05 * aNoise( uv * 700.0 ) * aFade( fwidth( uv.x ) * 700.0 );
	return c * ( 1.0 - 0.1 * ( 1.0 - smoothstep( 0.0032, 0.009, lp.y ) ) );
}
float aStonePaint( vec2 uv ) {
	float rows = uv.y / 0.0026;
	float ri = floor( rows ), rf = fract( rows );
	float u = uv.x / 0.0052 + 0.5 * mod( ri, 2.0 );
	float uf = fract( u );
	float fw = fwidth( rows ) + fwidth( u );
	float h = aHash12( vec2( floor( u ), ri ) );
	float m = smoothstep( 0.0, 0.1 + fw, rf ) * smoothstep( 0.0, 0.06 + fw, uf ) * smoothstep( 0.0, 0.06 + fw, 1.0 - uf );
	return ( 0.9 + 0.12 * h ) * mix( 0.72, 1.0, mix( 1.0, m, aFade( fw ) ) );
}
vec3 aPondPaint( vec3 lp ) {
	float d = vUv2.x;
	vec3 c = mix( uWaterS, uWaterM, smoothstep( 0.05, 0.6, d ) );
	float rip = aNoise( lp.xz * 300.0 + vec2( uTime * 0.3, - uTime * 0.2 ) );
	c = mix( c, vec3( 1.0 ), smoothstep( 0.72, 0.8, rip ) * 0.25 );
	c = mix( c, vec3( 1.0 ), ( 1.0 - smoothstep( 0.02, 0.06, d ) ) * 0.7 );
	return c;
}
`;

const TOON_FRAG = /* glsl */`
	{
		vec3 lp = vLocal;
		float mf = floor( vMat + 0.5 );
		int pm = int( mod( mf, 16.0 ) + 0.5 );
		int bi = int( mod( floor( mf / 16.0 ), 16.0 ) + 0.5 );
		int pv = int( floor( mf / 256.0 ) + 0.5 );
		vec3 base = diffuseColor.rgb;
		float inkK = 0.0;
		float rimMul = 1.0;
		// (grass and paving: one call site each, see aGrassPaint; a paved lot is pm 12, grass ones too)
		bool grassy = pm == 1 || ( pm == 12 && pv == ${PAVE_IDS.indexOf("grass")} );
		bool paved = pm == 12 && pv != ${PAVE_IDS.indexOf("grass")};
		float pe = 1.0, keep = 1.0;
		vec3 grassC = vec3( 1.0 ), grass = vec3( 1.0 );
		if ( grassy ) grass = aGrassPaint( lp, bi, pv, pe, grassC, keep );
		else if ( pm == 2 ) base *= aLipPaint( lp, bi );
		else if ( pm == 3 ) base *= aRockPaint( lp, bi );
		else if ( pm == 4 ) base *= aSandPaint( lp, bi );
		else if ( pm == 5 ) base *= aLeafPaint( lp );
		else if ( pm == 6 ) base *= aRoofPaint( vUv2 );
		else if ( pm == 7 ) base *= aWoodPaint( vUv2 );
		else if ( pm == 8 ) base *= aBarkPaint( vUv2 );
		else if ( pm == 9 ) base *= aWallPaint( vUv2, lp );
		else if ( pm == 10 ) base *= aStonePaint( vUv2 );
		else if ( pm == 13 ) base *= 0.92 + 0.12 * aNoise3( lp * 1500.0 );
		else if ( pm == 14 ) base *= aPondPaint( lp );
		if ( paved || pe < 0.25 ) {
			vec3 st = aPave( lp.xz, pv, paved ? - 1.0 : pe );
			// (a paved lot: keep procedural ground/road grain legible under night moonlight as well as day sun)
			if ( paved ) base *= mix( st, st * 1.18 + vec3( 0.025, 0.028, 0.036 ), uNightK * 0.45 );
			else grass = aGrassPave( grass, st, pe, grassC, keep );
		}
		if ( grassy ) base *= grass;
		#ifdef USE_MAP
			vec4 leafTx = texture2D( map, vMapUv );
			base = vColor.rgb * mix( 0.74, 1.04, leafTx.g );
			inkK = ( 1.0 - smoothstep( 0.2, 0.45, leafTx.r ) ) * uInkOn;
			rimMul = 0.35;
		#endif
		vec3 N = normalize( vNV );
		float th = dot( N, uLightDir ) * 0.5 + 0.5;
		float e = uSoft + fwidth( th ) * 0.75;
		float term = uTerm + ( pm == 3 ? 0.035 : 0.0 );
		float lit = smoothstep( term - e, term + e, th );
		float tsh = 1.0;
		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
			if ( receiveShadow ) tsh = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
		#endif
		tsh = smoothstep( 0.32 - uSoft * 2.0, 0.68 + uSoft * 2.0, tsh );
		float Lk = min( lit, tsh );
		vec3 shadowC = aSat( base * uShadow, 1.22 );
		vec3 col = mix( shadowC, base, Lk );
		float band = lit * ( 1.0 - smoothstep( term + e, term + e + min( uBandW, fwidth( th ) * 2.5 + 0.004 ), th ) ) * tsh;
		vec3 bandC = aSat( base, 1.75 ) * mix( uShadow, vec3( 1.0 ), 0.74 ) * vec3( 1.06, 0.96, 0.96 );
		col = mix( col, bandC, clamp( band, 0.0, 1.0 ) * uBand * ( pm == 3 ? 0.4 : 1.0 ) * ( 1.0 - uSpace ) );
		vec3 V = normalize( vViewPosition );
		float fres = 1.0 - clamp( abs( dot( N, V ) ), 0.0, 1.0 );
		float side = smoothstep( 0.35, 0.65, dot( N.xy, uRimDir ) );
		float rimK = smoothstep( uRimW, uRimW + 0.05 + fwidth( fres ), fres ) * side;
		col += uRimCol * rimK * uRim * rimMul * mix( 1.0, 0.5, Lk ) * mix( vec3( 1.0 ), base, 0.35 );
		col = min( col, vec3( 1.0 ) );
		col = mix( col, mix( uInk, base * 0.25, 0.35 ), inkK );
		col *= uLight;
		// night: blue, but the grass stays green and the roofs keep their colour
		col = mix( col, aSat( col, 1.3 ) * vec3( 0.86, 0.98, 1.2 ), uNightK * 0.6 );
		// warm light pools under lamps and lit windows (night only)
		float warmK = 0.0;
		for ( int i = 0; i < 16; i ++ ) {
			if ( i >= uGlowN ) break;
			float d = length( vWPos - uGlow[ i ] );
			float f = 1.0 - smoothstep( 0.0, uGlowR, d );
			warmK += f * f;
		}
		col = mix( col, base * uWarm, clamp( warmK, 0.0, 1.0 ) * uNightK * 0.7 );
		// aerial haze toward the horizon (less from high up)
		float dist = length( vWPos - cameraPosition );
		float hz = smoothstep( 0.5, 1.0, dist / uHorizonD );
		col = mix( col, uHaze, hz * hz * uHazeK * ( 1.0 - uSpace ) );
		outgoingLight = col;
	}
	#include <opaque_fragment>`;

/** Shared uniforms for every world material (U: the characters' light uniforms). */
export function worldUniforms(U) {
  const u = (v) => ({ value: v });
  const p = PAL.day;
  const arr = (fn) => u(BIOME_IDS.map((b) => C(fn(BIOME_PAL[b]))));
  return {
    uLight: U.uLight, uLightDir: U.uLightDir,
    uShadow: u(rawColor(LOOK.shadow)), uSoft: u(LOOK.soft), uBand: u(LOOK.band), uBandW: u(LOOK.bandW), uTerm: u(LOOK.term),
    uRimW: u(LOOK.rimW), uRim: u(LOOK.rim), uRimCol: u(new Color(...p.rim)), uRimDir: u(new Vector2(1, 0.25).normalize()),
    uHazeK: u(LOOK.hazeK), uHorizonD: u(1.3), uHaze: u(C(p.haze)), uSpace: u(0), uPlanetR: u(1),
    uNightK: u(0), uGlowR: u(0.055), uWarm: u(new Color(1.0, 0.56, 0.24)), uInk: u(C(0x15132a)), uInkOn: u(1),
    uGrassA: arr((b) => b.grass[0]), uGrassB: arr((b) => b.grass[1]), uGrassC: arr((b) => b.grass[2]), uLipC: arr((b) => b.lip),
    uPaveA: u(PAVE_IDS.map((k) => C(PAVINGS[k].a))), uPaveB: u(PAVE_IDS.map((k) => C(PAVINGS[k].b))), uPaveG: u(PAVE_IDS.map((k) => C(PAVINGS[k].g))),
    uPaveE: u(PAVE_IDS.map((k) => C(PAVINGS[k].e ?? 0))), uPaveT: u(PAVE_IDS.map((k) => PAVINGS[k].type)), uPaveS: u(PAVE_IDS.map((k) => PAVINGS[k].s)),
    uPaveEK: u(PAVE_IDS.map((k) => (PAVINGS[k].e == null ? 0 : 1))),
    uRockA: arr((b) => b.rock[0]), uRockB: arr((b) => b.rock[1]), uRockC: arr((b) => b.rock[2]), uSandC: arr((b) => b.sand[0]), uSandWet: arr((b) => b.sand[1]),
    uSeam: u(C(p.seam)), uCrack: u(C(p.crack)), uPath: u(C(p.path)), uPathEdge: u(C(p.pathEdge)),
    uPlaza0: u(C(p.plaza[0])), uPlaza1: u(C(p.plaza[1])), uGrout: u(C(p.grout)), uSoil: u(C(p.soil)),
    uWaterS: u(C(p.ocean.shallow)), uWaterM: u(C(p.ocean.mid)),
    uGround: u(blankTexture()), uGlow: u(Array.from({ length: 16 }, () => new Vector3())), uGlowN: u(0), uTime: u(0),
  };
}

function blankTexture() {
  const t = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** The world cel material (Lambert underneath, for the shadow map). */
export function toonMaterial(W, { side, map, key = "" } = {}) {
  const m = new MeshLambertMaterial({ vertexColors: true });
  if (side != null) m.side = side;
  if (map) { m.map = map; m.alphaTest = 0.5; m.alphaToCoverage = true; }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, W);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aMat;\nattribute vec2 aUv;\nattribute vec3 aLocal;\nvarying float vMat;\nvarying vec2 vUv2;\nvarying vec3 vLocal;\nvarying vec3 vWPos;\nvarying vec3 vNV;")
      .replace("#include <project_vertex>", `#include <project_vertex>
	vMat = aMat; vUv2 = aUv; vLocal = aLocal; vNV = transformedNormal;
	{
		vec4 wp = vec4( transformed, 1.0 );
		#ifdef USE_BATCHING
			wp = batchingMatrix * wp;
		#endif
		#ifdef USE_INSTANCING
			wp = instanceMatrix * wp;
		#endif
		vWPos = ( modelMatrix * wp ).xyz;
	}`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${TOON_PARS}`)
      .replace("#include <alphatest_fragment>", `#ifdef USE_MAP
	{
		vec3 cardN = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
		diffuseColor.a *= smoothstep( 0.12, 0.38, abs( dot( cardN, normalize( vViewPosition ) ) ) );
	}
	#endif
	#include <alphatest_fragment>`)
      .replace("#include <opaque_fragment>", TOON_FRAG);
  };
  m.customProgramCacheKey = () => `dshp-world-toon${map ? "-cards" : ""}${key}`;
  return m;
}

/** Inverted hull: px screen pixels × clamp(ref / depth), clamped to [minW, maxW] planet units. */
export function outlineMaterial(W, { px, ref, minW, maxW } = LOOK.outline) {
  const m = new MeshBasicMaterial({ vertexColors: true, side: BackSide });
  const uni = { uPx: { value: px }, uRef: { value: ref }, uMinW: { value: minW }, uMaxW: { value: maxW }, uResY: { value: 800 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni, { uLight: W.uLight, uHaze: W.uHaze, uHazeK: W.uHazeK, uHorizonD: W.uHorizonD, uNightK: W.uNightK });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aW;\nuniform float uPx, uRef, uMinW, uMaxW, uResY;\nvarying vec3 vOlW;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
	{
		vec4 olP = vec4( transformed, 1.0 );
		#ifdef USE_INSTANCING
			olP = instanceMatrix * olP;
		#endif
		vec4 olMv = modelViewMatrix * olP;
		float dz = max( - olMv.z, 1e-4 );
		float olPx = 2.0 * dz / ( projectionMatrix[ 1 ][ 1 ] * uResY );
		transformed += normalize( normal ) * clamp( uPx * clamp( uRef / dz, 0.5, 1.3 ) * olPx, uMinW, uMaxW ) * aW;
	}`)
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvOlW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLight;\nuniform vec3 uHaze;\nuniform float uHazeK, uHorizonD, uNightK;\nvarying vec3 vOlW;")
      .replace("#include <color_fragment>", `#include <color_fragment>
	diffuseColor.rgb *= uLight;
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.8, 0.9, 1.3 ), uNightK * 0.5 );
	{
		float hz = smoothstep( 0.45, 1.0, length( vOlW - cameraPosition ) / uHorizonD );
		diffuseColor.rgb = mix( diffuseColor.rgb, uHaze, hz * uHazeK );
	}`);
  };
  m.customProgramCacheKey = () => "dshp-world-outline";
  m.userData.uni = uni;
  return m;
}

/** Crease lines, pulled toward the camera, fading out with distance (gone by the overview). */
export function lineMaterial(W) {
  const m = new LineBasicMaterial({ color: new Color(0x15132a).lerp(new Color(0x4a4f8a), 0.25), transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLight = W.uLight;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vLineD;")
      .replace("#include <project_vertex>", `#include <project_vertex>
	vLineD = - mvPosition.z;
	mvPosition.xyz *= 0.9992;
	gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLight;\nvarying float vLineD;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb *= uLight;\n\tdiffuseColor.a *= 0.85 * ( 1.0 - smoothstep( 0.32, 0.75, vLineD ) );\n\tif ( diffuseColor.a < 0.01 ) discard;");
  };
  m.customProgramCacheKey = () => "dshp-world-lines";
  return m;
}

/** Windows and lamps. aLit 0: never lit, 1: lit at night (lively islands), 2: always warm (fires, lamps). */
export function glassMaterial(W) {
  const uni = { uLight: W.uLight, uNight: { value: 0 }, uWarm: { value: new Color(1.0, 0.62, 0.24) }, uGlowK: { value: 1.6 }, uTime: W.uTime, uResY: { value: 800 } };
  return new ShaderMaterial({
    vertexColors: true,
    uniforms: uni,
    vertexShader: /* glsl */`
attribute float aLit;
uniform float uTime;
varying vec2 vG; varying vec3 vC; varying float vLit; varying float vFl;
void main() {
	vG = uv; vC = color; vLit = aLit;
	vec4 p = vec4( position, 1.0 );
	#ifdef USE_INSTANCING
		p = instanceMatrix * p;
	#endif
	vec4 wp = modelMatrix * p;
	vFl = 0.0;
	if ( aLit > 4.5 ) {
		// a beacon (aLit 5): on, off, each its own phase
		float ph = dot( floor( wp.xyz * 300.0 ), vec3( 1.7, 3.1, 2.3 ) );
		vFl = step( 0.45, fract( uTime * 0.75 + ph * 0.137 ) );
	} else if ( aLit > 2.5 && aLit < 3.5 ) {
		// flames: they lick and flicker (each fire its own phase, from where it is)
		float ph = dot( floor( wp.xyz * 300.0 ), vec3( 1.7, 3.1, 2.3 ) );
		float f = 0.5 + 0.3 * sin( uTime * 11.0 + ph ) + 0.2 * sin( uTime * 23.0 + ph * 1.7 );
		wp.xyz += vec3( sin( uTime * 9.0 + ph + wp.y * 900.0 ), 0.0, cos( uTime * 8.0 + ph ) ) * 0.0007 * uv.y;
		vFl = f;
	}
	gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: /* glsl */`
uniform vec3 uLight; uniform float uNight; uniform vec3 uWarm; uniform float uGlowK; uniform float uResY;
varying vec2 vG; varying vec3 vC; varying float vLit; varying float vFl;
void main() {
	if ( vLit > 3.5 ) {
		// a light in its own colour (aLit 4: light strips, status lights; 5: a blinking beacon): soft by
		// day, glowing at night (M3b §12)
		float on = vLit > 4.5 ? mix( 0.18, 1.0, vFl ) : 1.0;
		vec3 lc = vC * mix( 0.82 * uLight, vec3( 1.75 ), uNight ) * on;
		gl_FragColor = vec4( lc, 1.0 );
		#include <colorspace_fragment>
		return;
	}
	if ( vLit > 2.5 ) {
		// a flame: hot core to orange tips, brighter at night (it blooms)
		vec3 fl = mix( vC, vec3( 1.0, 0.92, 0.6 ), ( 1.0 - vG.y ) * 0.6 ) * ( 0.85 + 0.5 * vFl ) * mix( 1.0, 1.7, uNight );
		gl_FragColor = vec4( fl, 1.0 );
		#include <colorspace_fragment>
		return;
	}
	vec3 day = vC * mix( 0.72, 1.12, vG.y );
	float s = vG.x * 0.8 + vG.y;
	float aa = fwidth( s ) + 1e-4;
	float g = max( 1.0 - smoothstep( 0.07 - aa, 0.07 + aa, abs( s - 0.92 ) ), 1.0 - smoothstep( 0.03 - aa, 0.03 + aa, abs( s - 1.16 ) ) );
	day = mix( day, vec3( 1.0 ), g * 0.85 * step( vLit, 1.5 ) ) * uLight;
	if ( vLit > 1.5 ) day = vC * mix( 0.9, 1.1, vG.y );
	vec3 warm = uWarm * uGlowK * mix( 0.85, 1.1, vG.y );
	// a pane that is big on screen reads as a lit room behind glass, not a lamp: dimmer (under the
	// bloom threshold), curtains at the sides, darker toward the top — tall glass no longer blows out
	vec2 fw = fwidth( vG );
	float fwm = sqrt( fw.x * fw.y );
	if ( vLit > 0.5 && vLit < 1.5 && fwm > 1e-5 ) {
		float span = 1.0 / ( fwm * uResY ); // the pane's size (√area on screen), as a share of the screen height
		float big = smoothstep( 0.02, 0.08, span );
		float cur = smoothstep( 0.0, 0.16, vG.x ) * smoothstep( 1.0, 0.84, vG.x );
		warm *= mix( 1.0, 0.55 * mix( 0.7, 1.0, cur ) * mix( 1.15, 0.8, vG.y ), big );
	}
	vec3 dark = vC * 0.3 * uLight;
	vec3 night = vLit > 0.5 ? warm : dark;
	gl_FragColor = vec4( mix( day, night, uNight ), 1.0 );
	#include <colorspace_fragment>
}`,
  });
}

/** The canvas-drawn leaf cluster (ink border in R = 0, shade in G) with an opaque corner for blades. */
export function leafTexture() {
  const N = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = N;
  const g = cv.getContext("2d");
  const rnd = mulberry32(1234);
  const leaves = [];
  for (let i = 0; i < 15; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * 0.2 * N;
    leaves.push([N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, a + (rnd() - 0.5) * 1.2, (0.22 + rnd() * 0.1) * N, (0.1 + rnd() * 0.035) * N, 0.5 + rnd() * 0.5]);
  }
  leaves.sort((p, q) => p[5] - q[5]);
  const path = ([x, y, a, l, w]) => {
    g.beginPath();
    const c = Math.cos(a), s = Math.sin(a);
    const P = (u, v) => [x + u * c - v * s, y + u * s + v * c];
    const [ax, ay] = P(-l / 2, 0), [bx, by] = P(l / 2, 0), [c1x, c1y] = P(-l * 0.05, -w), [c2x, c2y] = P(-l * 0.05, w);
    g.moveTo(ax, ay);
    g.quadraticCurveTo(c1x, c1y, bx, by);
    g.quadraticCurveTo(c2x, c2y, ax, ay);
    g.closePath();
  };
  g.fillStyle = "#000"; g.strokeStyle = "#000"; g.lineWidth = 11; g.lineJoin = "round";
  for (const L of leaves) { path(L); g.stroke(); g.fill(); }
  for (const L of leaves) {
    path(L);
    g.lineWidth = 3.5; g.strokeStyle = `rgb(255, ${Math.round(L[5] * 255 * 0.35)}, 255)`; g.stroke();
    g.fillStyle = `rgb(255, ${Math.round(L[5] * 255)}, 255)`; g.fill();
    const [x, y, a, l] = L;
    g.beginPath();
    g.moveTo(x - Math.cos(a) * l * 0.38, y - Math.sin(a) * l * 0.38);
    g.lineTo(x + Math.cos(a) * l * 0.3, y + Math.sin(a) * l * 0.3);
    g.lineWidth = 2; g.strokeStyle = `rgb(255, ${Math.round(L[5] * 255 * 0.7)}, 255)`; g.stroke();
  }
  g.fillStyle = "#fff";
  g.fillRect(N - 9, N - 9, 9, 9);
  const t = new CanvasTexture(cv);
  t.anisotropy = 4;
  return t;
}

/** Shadow-map material for the leaf cards (alpha-tested). */
export const cardsDepthMaterial = (map) => new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map, alphaTest: 0.5, side: DoubleSide });

// ---------------------------------------------------------------- ocean

const OCEAN_COMMON = /* glsl */`
uniform float uTime, uHorizonD, uHazeK, uSparkK, uSparkPx, uPlanetR, uSpace, uLiftK;
uniform vec3 uDeep, uMid, uShallow, uFoam, uSpark, uRefl, uHaze, uTurq, uTurqMid, uIce;
varying vec3 vN; varying vec3 vV; varying vec3 vWP;
${NOISE}
/** a flat-ish 2D chart of the planet's surface (planet units near a face's centre) */
vec2 oceanChart( vec3 wp ) {
	vec3 a = abs( wp );
	if ( a.x >= a.y && a.x >= a.z ) return wp.yz / a.x * uPlanetR;
	if ( a.y >= a.z ) return wp.xz / a.y * uPlanetR;
	return wp.xy / a.z * uPlanetR;
}
float sparkle( vec2 p, vec2 dx, vec2 dy, float cell, float seed, float dens ) {
	vec2 q = p / cell;
	vec2 c = floor( q );
	vec2 f = fract( q ) - 0.5;
	float h = aHash12( c + seed );
	if ( h > dens ) return 0.0;
	vec2 o = ( vec2( aHash12( c + seed + 1.7 ), aHash12( c + seed + 3.1 ) ) - 0.5 ) * 0.6;
	vec2 e = ( f - o ) * cell;
	float det = dx.x * dy.y - dy.x * dx.y;
	if ( abs( det ) < 1e-16 ) return 0.0;
	vec2 px = vec2( e.x * dy.y - dy.x * e.y, dx.x * e.y - e.x * dx.y ) / det;
	float tw = pow( max( 0.0, sin( uTime * 1.7 + h * 70.0 ) ), 3.0 );
	float L = uSparkPx * ( 0.55 + 0.7 * aHash12( c + seed + 9.0 ) ) * tw;
	float a1 = ( 1.0 - smoothstep( 0.0, L, abs( px.x ) ) ) * ( 1.0 - smoothstep( 0.35, 0.95, abs( px.y ) ) );
	float a2 = ( 1.0 - smoothstep( 0.0, L * 0.75, abs( px.y ) ) ) * ( 1.0 - smoothstep( 0.35, 0.95, abs( px.x ) ) );
	float core = ( 1.0 - smoothstep( 0.4, 1.5, length( px ) ) ) * step( 0.08, tw );
	return clamp( max( max( a1, a2 ), core ), 0.0, 1.0 );
}
/** strokes, sheen, sparkles and haze on top of the water colour; d: distance from the waterline */
vec3 oceanFinish( vec3 col, vec2 p, float d ) {
	vec2 pdx = dFdx( p ), pdy = dFdy( p );
	vec2 st = normalize( pdx + 1e-9 );
	{
		vec2 q = p * 90.0;
		vec2 sq = vec2( dot( q, st ), dot( q, vec2( - st.y, st.x ) ) * 3.0 );
		sq.x += uTime * 0.15;
		vec2 ci = floor( sq ); vec2 cf = fract( sq ) - 0.5;
		float h = aHash12( ci );
		float dash = step( 0.78, h ) * ( 1.0 - smoothstep( 0.18, 0.26, abs( cf.x ) ) ) * ( 1.0 - smoothstep( 0.04, 0.12, abs( cf.y ) ) );
		dash *= ( 0.5 + 0.5 * sin( uTime * 0.8 + h * 30.0 ) ) * aFade( length( pdx ) * 90.0 );
		col = mix( col, mix( col, uRefl, 0.6 ), dash * smoothstep( 0.03, 0.06, d ) * 0.6 );
	}
	float fres = pow( 1.0 - clamp( dot( vN, vV ), 0.0, 1.0 ), 3.0 );
	col = mix( col, uRefl, fres * 0.55 * ( 1.0 - 0.6 * uSpace ) );
	float near = 1.0 - smoothstep( 0.3, 0.85, length( vWP - cameraPosition ) / uHorizonD );
	float sp = sparkle( p, pdx, pdy, 0.026, 0.0, 0.06 * uSparkK ) + sparkle( p + 0.013, pdx, pdy, 0.041, 7.0, 0.08 * uSparkK );
	sp *= near;
	col = mix( col, uSpark, clamp( sp, 0.0, 1.0 ) * smoothstep( 0.012, 0.03, d ) * aFade( length( pdx ) * 30.0 ) * ( 1.0 - uSpace ) );
	float dist = length( vWP - cameraPosition );
	float hz = smoothstep( 0.42, 1.0, dist / uHorizonD );
	col = mix( col, uHaze, pow( hz, 1.6 ) * uHazeK * ( 1.0 - uSpace ) );
	// the night overview: the sea lifted toward a readable blue (the islands are lifted too)
	col = mix( col, col * 1.3 + vec3( 0.01, 0.036, 0.19 ), uLiftK );
	return col;
}
`;

const OCEAN_VS = /* glsl */`
varying vec3 vN; varying vec3 vV; varying vec3 vWP;
#ifdef SHORE
attribute float aD; attribute float aAng; attribute float aTint;
varying float vD; varying float vAng; varying float vTint;
#endif
void main() {
	vec4 wp = modelMatrix * vec4( position, 1.0 );
	vWP = wp.xyz;
	vec4 mv = viewMatrix * wp;
	vN = normalize( mat3( viewMatrix ) * normalize( wp.xyz ) );
	vV = normalize( - mv.xyz );
	#ifdef SHORE
	vD = aD; vAng = aAng; vTint = aTint;
	#endif
	gl_Position = projectionMatrix * mv;
}`;

const OCEAN_FS = /* glsl */`
${OCEAN_COMMON}
void main() {
	vec2 p = oceanChart( vWP );
	vec3 col = oceanFinish( uDeep, p, 1.0 );
	gl_FragColor = vec4( col, 1.0 );
	#include <colorspace_fragment>
}`;

const SHORE_FS = /* glsl */`
${OCEAN_COMMON}
varying float vD; varying float vAng; varying float vTint;
void main() {
	vec2 p = oceanChart( vWP );
	float d = vD;
	float ang = vAng;
	float aa = max( fwidth( d ), 1e-5 );
	float wob = 0.0008 * sin( ang * 23.0 + uTime * 1.6 ) + 0.0005 * sin( ang * 41.0 - uTime * 2.1 );
	float trop = step( 0.5, vTint ) * ( 1.0 - step( 1.5, vTint ) );
	float ice = step( 1.5, vTint );
	// tropical shallows: turquoise, and wider before the water turns deep
	vec3 col = mix( mix( uShallow, uTurq, trop ), mix( uMid, uTurqMid, trop ), smoothstep( 0.005 + trop * 0.004, 0.016 + trop * 0.03, d + wob ) );
	float rip = aNoise( p * 150.0 + vec2( uTime * 0.25, - uTime * 0.18 ) ) + aNoise( p * 260.0 - vec2( uTime * 0.2, uTime * 0.3 ) );
	col = mix( col, mix( uShallow, vec3( 1.0 ), 0.25 ), smoothstep( 1.25, 1.4, rip ) * ( 1.0 - smoothstep( 0.008, 0.02, d ) ) * 0.5 );
	float foam = 1.0 - smoothstep( - aa, aa, d - 0.0021 - wob );
	float n1 = aNoise( vec2( ang * 14.0, 2.0 ) );
	float slide = fract( ang / 6.2831853 * 70.0 - uTime * 0.12 + n1 * 0.8 );
	float streak = ( 1.0 - smoothstep( 0.0005, 0.0005 + aa, abs( d - 0.0052 - wob * 1.4 ) ) ) * smoothstep( 0.35, 0.42, slide ) * ( 1.0 - smoothstep( 0.82, 0.9, slide ) );
	foam = max( foam, streak );
	for ( int k = 0; k < 2; k ++ ) {
		float ph = fract( uTime * 0.09 + float( k ) * 0.5 );
		float rw = 0.0035 + 0.02 * ( 1.0 - ph );
		float lineK = 1.0 - smoothstep( 0.0004, 0.0004 + aa, abs( d - rw - wob * 2.0 ) );
		float slide2 = fract( ang / 6.2831853 * 46.0 + float( k ) * 0.37 + n1 );
		lineK *= smoothstep( 0.15, 0.25, slide2 ) * ( 1.0 - smoothstep( 0.7, 0.8, slide2 ) );
		foam = max( foam, lineK * smoothstep( 0.0, 0.25, ph ) * ( 1.0 - smoothstep( 0.75, 1.0, ph ) ) * 0.85 );
	}
	foam *= 1.0 - 0.65 * uSpace;
	col = mix( col, uFoam, foam );
	// snow islands: a rim of sea ice with cracks, floes breaking off at its edge
	float iceK = 0.0;
	if ( ice > 0.5 ) {
		float edgeN = 0.006 * aNoise( vec2( ang * 30.0, 1.7 ) ) + 0.003 * aNoise( p * 90.0 );
		iceK = 1.0 - smoothstep( 0.009 - aa, 0.009 + aa, d - edgeN );
		vec3 vo = vec3( fract( p * 230.0 ), 0.0 );
		float n = aNoise( p * 260.0 );
		float crack = 1.0 - smoothstep( 0.0, 0.035 + fwidth( n ) * 2.0, abs( n - 0.5 ) );
		vec3 ic = mix( uIce, uIce * vec3( 0.82, 0.9, 1.0 ), smoothstep( 0.3, 0.8, aNoise( p * 70.0 ) ) );
		ic = mix( ic, ic * vec3( 0.7, 0.82, 0.95 ), crack * 0.8 );
		ic = mix( ic, ic * 0.86, 1.0 - smoothstep( 0.0, 0.0025, abs( d - edgeN - 0.0085 ) ) );
		col = mix( col, ic, iceK );
		foam *= 1.0 - iceK;
	}
	col = oceanFinish( col, p, d );
	float alpha = max( max( 1.0 - smoothstep( 0.03, 0.125, d ), foam ), iceK );
	gl_FragColor = vec4( col, alpha );
	#include <colorspace_fragment>
}`;

export function oceanMaterials(W, time) {
  const u = {
    uTime: time, uHorizonD: W.uHorizonD, uHazeK: W.uHazeK, uHaze: W.uHaze, uPlanetR: W.uPlanetR, uSpace: W.uSpace,
    uSparkK: { value: 1 }, uSparkPx: { value: 5 }, uLiftK: { value: 0 },
    uTurq: { value: new Color() }, uTurqMid: { value: new Color() }, uIce: { value: new Color() },
    uDeep: { value: new Color() }, uMid: { value: new Color() }, uShallow: { value: new Color() }, uFoam: { value: new Color() },
    uSpark: { value: new Color() }, uRefl: { value: new Color() },
  };
  const ocean = new ShaderMaterial({ uniforms: u, vertexShader: OCEAN_VS, fragmentShader: OCEAN_FS });
  const shore = new ShaderMaterial({
    uniforms: u, vertexShader: OCEAN_VS, fragmentShader: SHORE_FS, defines: { SHORE: 1 },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  return { ocean, shore, u };
}

// ---------------------------------------------------------------- sky

const SKY_FS = /* glsl */`
uniform vec3 uUp, uE1, uE2, uSunDir, uMoonDir, uPlanetDir;
uniform float uDip, uTime, uNight, uSpace, uPlanetAng;
uniform vec3 uZen, uMid, uHor, uGlow, uSunCol, uSpIn, uSpOut, uSpGlow;
uniform vec3 uCLit, uCShadow, uCBand, uCRim;
uniform vec4 uPuffs[ 64 ];
uniform int uPuffN;
uniform vec2 uCloudBand;
varying vec3 vDir;
${NOISE}
// DSHP_LITE (the weak-GPU quality levels): the same sky, cheaper. On a small Intel GPU this shader took half
// of a close-up frame (tools/perf, 2026-11-28): it runs for every pixel (drawn first, without a depth test),
// the cloud loop had fwidth inside, so D3D's compiler unrolled all 64 puffs and ran them everywhere, and
// the stars and the space backdrop were worked out also where they cannot be seen. Lite takes every
// derivative before any branch, runs the cloud loop only in the band of elevations the clouds cover, and
// skips the stars by day and space up close. (The clouds' edge softening then comes from those derivatives
// instead of fwidth: the same width to within a fraction of a pixel.)
#ifdef DSHP_LITE
vec3 stars( vec3 dir, float k, float fw ) {
#else
vec3 stars( vec3 dir, float k ) {
#endif
	vec3 sp = dir * 150.0;
	vec3 ci = floor( sp ); vec3 cf = fract( sp ) - 0.5;
	float h = aHash13( ci );
	if ( h <= 0.962 ) return vec3( 0.0 );
	vec3 o = ( vec3( aHash13( ci + 1.3 ), aHash13( ci + 2.7 ), aHash13( ci + 4.1 ) ) - 0.5 ) * 0.5;
	float dd = length( cf - o );
	float sz = 0.07 + 0.12 * pow( aHash13( ci + 7.7 ), 3.0 );
	#ifndef DSHP_LITE
	float fw = fwidth( sp.x ) + 1e-4;
	#endif
	float st = ( 1.0 - smoothstep( sz * 0.2, sz + fw, dd ) ) * ( 0.65 + 0.35 * sin( uTime * 1.3 + h * 97.0 ) );
	vec3 sc = mix( vec3( 0.75, 0.82, 1.0 ), vec3( 1.0, 0.9, 0.75 ), aHash13( ci + 5.5 ) );
	return sc * st * k * ( 0.7 + 0.8 * step( 0.993, h ) );
}
void main() {
	vec3 dir = normalize( vDir );
	#ifdef DSHP_LITE
	// (every derivative first: the branches below can then stay real branches)
	float fwStar = fwidth( dir.x ) * 150.0 + 1e-4;
	float el = asin( clamp( dot( dir, uUp ), - 1.0, 1.0 ) );
	float az = atan( dot( dir, uE2 ), dot( dir, uE1 ) );
	float md = acos( clamp( dot( dir, uMoonDir ), - 1.0, 1.0 ) );
	float fwMoon = fwidth( md ) + 1e-5;
	float azx = dFdx( az ), azy = dFdy( az ), elx = dFdx( el ), ely = dFdy( el );
	azx -= 6.2831853 * floor( azx / 6.2831853 + 0.5 );
	azy -= 6.2831853 * floor( azy / 6.2831853 + 0.5 );
	#endif
	// ---- space: a dark gradient round the planet, a faint blue glow at its limb, stars
	vec3 space = vec3( 0.0 );
	#ifdef DSHP_LITE
	if ( uSpace > 0.0 ) {
	#endif
	float pa = acos( clamp( dot( dir, uPlanetDir ), - 1.0, 1.0 ) );
	float rel = pa / max( uPlanetAng, 1e-3 );
	space = mix( uSpIn, uSpOut, smoothstep( 1.0, 3.2, rel ) );
	space += uSpGlow * exp( - max( 0.0, rel - 1.0 ) * 9.0 ) * 0.35;
	#ifdef DSHP_LITE
	space += stars( dir, 1.0, fwStar );
	}
	#else
	space += stars( dir, 1.0 );
	#endif
	// ---- sky (near the surface): gradient from the visible horizon
	vec3 col = space;
	if ( uSpace < 0.999 ) {
		#ifndef DSHP_LITE
		float el = asin( clamp( dot( dir, uUp ), - 1.0, 1.0 ) );
		#endif
		float e = el + uDip;
		vec3 sky = mix( uHor, uMid, smoothstep( 0.0, 0.16, e ) );
		sky = mix( sky, uZen, smoothstep( 0.12, 0.9, e ) );
		sky = mix( sky, uGlow, ( 1.0 - smoothstep( 0.0, 0.05, e ) ) * 0.75 );
		float sd = max( 0.0, dot( dir, uSunDir ) );
		sky += uSunCol * ( pow( sd, 5.0 ) * 0.38 + pow( sd, 28.0 ) * 0.7 );
		#ifdef DSHP_LITE
		if ( uNight > 0.0 ) {
			float fw = fwMoon;
		#else
		{
			float md = acos( clamp( dot( dir, uMoonDir ), - 1.0, 1.0 ) );
			float fw = fwidth( md ) + 1e-5;
		#endif
			float R = 0.021;
			float disc = 1.0 - smoothstep( R - fw, R + fw, md );
			vec3 off = normalize( uMoonDir + 0.011 * ( uE2 * 0.8 - uUp * 0.6 ) );
			float bite = 1.0 - smoothstep( R * 0.92 - fw, R * 0.92 + fw, acos( clamp( dot( dir, off ), - 1.0, 1.0 ) ) );
			float moon = disc * ( 1.0 - bite * 0.9 ) * step( 0.02, e );
			sky = mix( sky, vec3( 1.06, 1.0, 0.8 ), moon * uNight );
			sky += uNight * vec3( 0.1, 0.12, 0.26 ) * exp( - md / 0.09 ) * 0.5 * step( 0.0, e );
		}
		#ifdef DSHP_LITE
		if ( uNight > 0.0 ) sky += stars( dir, uNight * smoothstep( 0.03, 0.2, e ), fwStar );
		#else
		sky += stars( dir, uNight * smoothstep( 0.03, 0.2, e ) );
		#endif
		// cumulus: puffs in (azimuth, elevation); the frontmost puff decides the normal
		#ifndef DSHP_LITE
		float az = atan( dot( dir, uE2 ), dot( dir, uE1 ) );
		#endif
		vec2 q = vec2( az, e );
		float zMax = - 1.0, wSum = 0.0, cover = 0.0;
		vec3 nSum = vec3( 0.0 );
		const float K = 0.006;
		#ifdef DSHP_LITE
		// (only in the band of elevations the clouds cover; fwidth( d2 ) from the derivatives taken above)
		float ce = cos( el ), se = sin( el );
		if ( e > uCloudBand.x && e < uCloudBand.y ) for ( int i = 0; i < SKY_PUFFS; i ++ ) {
			vec4 P = uPuffs[ i ];
			vec2 dq = q - P.xy;
			float ux = mod( dq.x + 3.14159265, 6.2831853 ) - 3.14159265;
			dq.x = ux * ce;
			float d2 = dot( dq, dq ) / ( P.z * P.z );
			vec2 gx = vec2( azx * ce - ux * se * elx, elx ), gy = vec2( azy * ce - ux * se * ely, ely );
			float fw = 2.0 * ( abs( dot( dq, gx ) ) + abs( dot( dq, gy ) ) ) / ( P.z * P.z ) + 1e-4;
		#else
		for ( int i = 0; i < 64; i ++ ) {
			if ( i >= uPuffN ) break;
			vec4 P = uPuffs[ i ];
			vec2 dq = q - P.xy;
			dq.x = ( mod( dq.x + 3.14159265, 6.2831853 ) - 3.14159265 ) * cos( el );
			float d2 = dot( dq, dq ) / ( P.z * P.z );
			float fw = fwidth( d2 ) + 1e-4;
		#endif
			cover = max( cover, 1.0 - smoothstep( 1.0 - fw, 1.0, d2 ) );
			if ( d2 < 1.0 ) {
				float zz = sqrt( 1.0 - d2 );
				float z = zz * P.z + P.w;
				vec3 nn = vec3( dq / P.z, zz );
				if ( z > zMax ) { float sc = exp( ( zMax - z ) / K ); nSum = nSum * sc + nn; wSum = wSum * sc + 1.0; zMax = z; }
				else { float w = exp( ( z - zMax ) / K ); nSum += nn * w; wSum += w; }
			}
		}
		if ( cover > 0.0 ) {
			vec3 n = wSum > 0.0 ? normalize( nSum ) : vec3( 0.0, 0.0, 1.0 );
			vec3 Lc = normalize( vec3( - 0.55, 0.62, 0.56 ) );
			float ndl = dot( n, Lc );
			float fw = fwidth( ndl ) + 0.01;
			float lit = smoothstep( 0.08 - fw, 0.08 + fw, ndl );
			float band = lit * ( 1.0 - smoothstep( 0.08 + fw, 0.08 + fw + 0.08, ndl ) );
			float under = 1.0 - smoothstep( 0.0, 0.045, e );
			vec3 sh = mix( uCShadow, uCShadow * vec3( 0.9, 0.88, 1.04 ), under );
			vec3 cc = mix( sh, uCLit * mix( 0.94, 1.0, n.y * 0.5 + 0.5 ), lit * ( 1.0 - under * 0.85 ) );
			cc = mix( cc, uCBand, band * 0.55 * ( 1.0 - under ) );
			float edgeK = smoothstep( 0.6, 0.95, 1.0 - n.z ) * smoothstep( 0.1, 0.5, dot( normalize( n.xy + 1e-4 ), Lc.xy ) );
			cc = mix( cc, uCRim, edgeK * 0.75 );
			cc = mix( cc, uHor, under * 0.3 );
			sky = mix( sky, cc, cover );
		}
		col = mix( sky, space, uSpace );
	}
	gl_FragColor = vec4( col, 1.0 );
	#include <colorspace_fragment>
}`;

/** Cumulus banks sitting on the horizon, as puffs (azimuth, elevation, radius, depth). */
function makeClouds(seed) {
  const rnd = mulberry32(seed);
  const puffs = [];
  const clouds = [[-1.25, 0.5, 0.32, 4], [-0.7, 0.24, 0.1, 0], [-0.28, 0.3, 0.12, 0], [0.3, 0.26, 0.1, 0], [0.78, 0.34, 0.14, 0], [2.3, 0.4, 0.14, 0], [3.4, 0.36, 0.22, 2]];
  for (const [az0, w, h, extra] of clouds) {
    for (let i = 0; i < 4; i++) {
      const r = (0.18 + rnd() * 0.08) * h * (extra ? 0.8 : 1);
      puffs.push([az0 + (i / 3 - 0.5) * w * 0.82, r * 0.25 - 0.006, r, rnd() * 0.004]);
    }
    for (let i = 0; i < 2; i++) {
      const r = (0.26 + rnd() * 0.08) * h * (extra ? 0.85 : 1);
      puffs.push([az0 + (i - 0.5) * w * 0.3 + (rnd() - 0.5) * w * 0.08, h * (0.36 + rnd() * 0.08), r, 0.006 + rnd() * 0.004]);
    }
    const r = (0.26 + rnd() * 0.06) * h * (extra ? 0.7 : 1);
    puffs.push([az0 + (rnd() - 0.5) * w * 0.2, h * 0.68, r, 0.012]);
    for (let i = 0; i < extra; i++) {
      const a = (i / Math.max(1, extra - 1) - 0.5) * 2.2;
      const rr = h * (0.12 + rnd() * 0.05);
      puffs.push([az0 + Math.sin(a) * w * 0.22, h * 0.68 + Math.cos(a) * h * 0.2, rr, 0.014 + rnd() * 0.004]);
    }
  }
  const out = puffs.slice(0, 64).map((p) => new Vector4(...p));
  out.n = out.length;
  // (the elevations a puff can reach: e within its radius of its centre; a little margin)
  out.band = new Vector2(Math.min(...out.map((p) => p.y - p.z)) - 0.005, Math.max(...out.map((p) => p.y + p.z)) + 0.005);
  while (out.length < 64) out.push(new Vector4(0, -9, 0.001, 0));
  return out;
}

export function skyMaterial(time) {
  const u = {
    uUp: { value: new Vector3(0, 1, 0) }, uE1: { value: new Vector3(1, 0, 0) }, uE2: { value: new Vector3(0, 0, 1) },
    uSunDir: { value: new Vector3(0, 1, 0) }, uMoonDir: { value: new Vector3(0, 1, 0) }, uPlanetDir: { value: new Vector3(0, 0, -1) },
    uDip: { value: 0 }, uTime: time, uNight: { value: 0 }, uSpace: { value: 1 }, uPlanetAng: { value: 0.25 },
    uZen: { value: new Color() }, uMid: { value: new Color() }, uHor: { value: new Color() }, uGlow: { value: new Color() }, uSunCol: { value: new Color() },
    uSpIn: { value: new Color() }, uSpOut: { value: new Color() }, uSpGlow: { value: new Color() },
    uCLit: { value: new Color() }, uCShadow: { value: new Color() }, uCBand: { value: new Color() }, uCRim: { value: new Color() },
    uPuffs: { value: makeClouds(77) }, uPuffN: { value: 0 }, uCloudBand: { value: new Vector2() },
  };
  u.uPuffN.value = u.uPuffs.value.n;
  u.uCloudBand.value.copy(u.uPuffs.value.band);
  // Drawn after everything opaque, on the far plane, with the depth test: only where nothing else is, so
  // the land and the sea below the horizon no longer pay for it (it used to be drawn first under them;
  // on a small Intel GPU this sky was half of a close-up frame). Everything that does not write depth
  // is transparent and drawn after it, as before. (sky.js: renderOrder after the opaque objects)
  const m = new ShaderMaterial({
    uniforms: u, side: BackSide, depthWrite: false, depthTest: true,
    // (SKY_PUFFS: the lite cloud loop's fixed length)
    defines: { SKY_PUFFS: u.uPuffs.value.n },
    vertexShader: "varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position = p.xyww; }",
    fragmentShader: SKY_FS,
  });
  return { material: m, u };
}

/** Day / night: night 0..1 (1 = night), into the world, ocean and sky uniforms. */
export function applyPalette(night, { W, ocean, sky, glass }) {
  const d = PAL.day, n = PAL.night;
  const lc = (a, b, out) => out.copy(a).lerp(b, night);
  lc(new Color(...d.rim), new Color(...n.rim), W.uRimCol.value);
  lc(C(d.haze), C(n.haze), W.uHaze.value);
  W.uNightK.value = night;
  W.uRim.value = LOOK.rim * (1 - night * 0.35);
  lc(C(d.ocean.shallow), C(n.ocean.shallow), W.uWaterS.value);
  lc(C(d.ocean.mid), C(n.ocean.mid), W.uWaterM.value);
  if (glass) glass.uniforms.uNight.value = night;
  const o = ocean;
  lc(C(d.ocean.deep), C(n.ocean.deep), o.uDeep.value);
  lc(C(d.ocean.mid), C(n.ocean.mid), o.uMid.value);
  lc(C(d.ocean.shallow), C(n.ocean.shallow), o.uShallow.value);
  lc(new Color(...d.ocean.foam), new Color(...n.ocean.foam), o.uFoam.value);
  lc(new Color(...d.ocean.spark), new Color(...n.ocean.spark), o.uSpark.value);
  lc(C(d.ocean.refl), C(n.ocean.refl), o.uRefl.value);
  o.uSparkK.value = 1 - night * 0.55;
  lc(C(0x5ff0d8), C(0x1d6f8c), o.uTurq.value);
  lc(C(0x2bc4d8), C(0x15507e), o.uTurqMid.value);
  lc(C(0xeaf4ff), C(0x8fa8d8), o.uIce.value);
  const s = sky;
  lc(C(d.sky.zen), C(n.sky.zen), s.uZen.value);
  lc(C(d.sky.mid), C(n.sky.mid), s.uMid.value);
  lc(C(d.sky.hor), C(n.sky.hor), s.uHor.value);
  lc(C(d.sky.glow), C(n.sky.glow), s.uGlow.value);
  lc(new Color(...d.sky.sun), new Color(...n.sky.sun), s.uSunCol.value);
  lc(new Color(...d.cloud.lit), new Color(...n.cloud.lit), s.uCLit.value);
  lc(C(d.cloud.shadow), C(n.cloud.shadow), s.uCShadow.value);
  lc(C(d.cloud.band), C(n.cloud.band), s.uCBand.value);
  lc(new Color(...d.cloud.rim), new Color(...n.cloud.rim), s.uCRim.value);
  lc(C(d.space.inner), C(n.space.inner), s.uSpIn.value);
  lc(C(d.space.outer), C(n.space.outer), s.uSpOut.value);
  lc(C(d.space.glow), C(n.space.glow), s.uSpGlow.value);
  s.uNight.value = night;
  return LOOK.bloom.day.map((v, i) => v + (LOOK.bloom.night[i] - v) * night);
}
