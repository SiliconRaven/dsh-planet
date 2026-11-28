/**
 * Style lab D · 二次元三渲二 (and E): materials, sky, ocean and post-processing.
 *
 *   toon       MeshLambertMaterial (so it receives the sun's shadow map) whose output is replaced: a
 *              procedural paint per aMat (grass patches + paths + plaza + yard, lip strokes, rock strata +
 *              cracks, warm sand, leaf dapple, roof tiles, wood grain, bark, plaster, stone blocks), then
 *              a crisp cel ramp from the maid's view-space light (uLightDir): hue-shifted blue-violet
 *              shadow, a thin saturated band at the terminator and along cast-shadow edges, a thin rim
 *              light on the side away from the light, × uLight (day/night), warm lamp pools at night,
 *              aerial haze toward the horizon.
 *   cards      the same toon with an alpha-tested leaf texture (canvas-drawn, ink border in R) on
 *              double-sided cards whose normals point out of the crown.
 *   outline    inverted hull, `px` screen pixels × (ref / depth) (thinner far away), clamped in planet
 *              units, ink fades into the haze far away.
 *   lines      crease lines (EdgesGeometry) pulled a hair toward the camera so they win the depth test.
 *   glass      day: sky-blue with two diagonal glints; night: warm, above the bloom threshold.
 *   ocean      coastline SDF: shallow → mid → deep, waterline foam, foam streaks sliding along the
 *              shore, wave lines rolling in, foam round rocks in the shallows, twinkling 4-point
 *              sparkles, fresnel sky sheen, haze to the horizon colour. Night: its own dark palette,
 *              dim blue foam, moonlight sparkles.
 *   sky        a dome centred on the camera; elevation measured from the planet's visible horizon (so
 *              the gradient and the clouds sit on the horizon from any camera height); sun glow (HDR,
 *              blooms), procedural stars at night, cel-shaded cumulus drawn as puffs in (azimuth,
 *              elevation): bright tops, blue-violet undersides, a crisp terminator, silver rims.
 *   post       EffectComposer: RenderPass (4× MSAA half-float target) → UnrealBloomPass (threshold
 *              above 1 by day so only HDR things bloom; lower at night when everything else is dark)
 *              → OutputPass (sRGB). No tone mapping, so the maid's colours are unchanged.
 */
import {
  BackSide, CanvasTexture, Color, DoubleSide, HalfFloatType, IcosahedronGeometry, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, RGBADepthPacking, ShaderMaterial, SphereGeometry,
  Vector2, Vector3, Vector4, WebGLRenderTarget,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { rawColor } from "../src/scene/characters/materials.js";
import { GROUND_Y } from "../src/scene/islands.js";
import { mulberry32, smoothstep } from "../src/scene/util.js";
import { coastSdfTexture } from "./style-lab-toon.js";
import { mergeList } from "./style-lab-anime.js";

const TAU = Math.PI * 2;
const C = (hex) => new Color(hex);

/** D: crisp cel; E: painterly (soft ramp, no world ink, bigger brush, more bloom and haze). */
export const ANIME_LOOKS = {
  d: {
    id: "d", name: "二次元三渲二", soft: 0.004, band: 0.75, bandW: 0.05, term: 0.5, rimW: 0.62, rim: 0.55,
    outline: { px: 1.35, ref: 0.55, minW: 0.00004, maxW: 0.00026 }, lines: true, brush: 1,
    bloom: { day: [0.5, 0.42, 1.04], night: [0.85, 0.5, 0.62] }, hazeK: 0.85,
    shadow: "#8C8ED8",
  },
  e: {
    id: "e", name: "厚涂动画背景", soft: 0.09, band: 0.35, bandW: 0.12, term: 0.47, rimW: 0.5, rim: 0.7,
    outline: null, lines: false, brush: 0.55, brushEdge: 1, cloudSoft: 1, bounce: 1,
    pal: {
      day: {
        grass: [0x7ab65d, 0xa2cf69, 0xcfe58b], lip: 0x5ba35f, rock: [0xf4e3c9, 0xe4caac, 0xcfb197], haze: 0xdaeeff,
        sky: { zen: 0x3b79dc, mid: 0x72b6f0, hor: 0xdaf1ff, glow: 0xfff7ec },
        cloud: { shadow: 0xbcc0ec, band: 0xfff2e8 },
        ocean: { deep: 0x2463c6, mid: 0x3ba7e0, shallow: 0x82e6d6 },
      },
    },
    bloom: { day: [0.62, 0.75, 1.04], night: [0.95, 0.7, 0.62] }, hazeK: 1.0,
    shadow: "#9A98DC",
  },
};

const PAL = {
  day: {
    grass: [0x6bb05b, 0x8fcb62, 0xbadf74], lip: 0x4b9a55, rock: [0xf0dfc6, 0xdcc4a8, 0xc7aa8f], seam: 0x9c8072, crack: 0x6c5464,
    sand: 0xf8e5bc, sandWet: 0xd8b88b, path: 0xebd09d, pathEdge: 0xc9a173, plaza: [0xf4ede2, 0xe1d4c2], grout: 0xb3a28f, dirt: 0xe2bd89,
    rim: [1.0, 0.96, 0.9], haze: 0xcde8ff,
    sky: { zen: 0x2a63d6, mid: 0x55a2ee, hor: 0xc6e9ff, glow: 0xeff9ff, sun: [1.0, 0.93, 0.8] },
    cloud: { lit: [1.03, 1.03, 1.06], shadow: 0xa9aee6, band: 0xfff0ea, rim: [1.12, 1.1, 1.05] },
    ocean: { deep: 0x1c56c4, mid: 0x2b9be2, shallow: 0x67e4dc, foam: [1.06, 1.06, 1.06], spark: [1.9, 1.9, 1.8], refl: 0xd2ecff },
  },
  night: {
    rim: [0.42, 0.58, 1.0], haze: 0x27336e,
    sky: { zen: 0x060b26, mid: 0x111c52, hor: 0x2a3678, glow: 0x463f8c, sun: [0.0, 0.0, 0.0] },
    cloud: { lit: [0.045, 0.06, 0.15], shadow: 0x0c1234, band: 0x18204c, rim: [0.22, 0.3, 0.62] },
    ocean: { deep: 0x061334, mid: 0x0c285e, shallow: 0x174c7a, foam: [0.32, 0.42, 0.66], spark: [0.85, 0.95, 1.45], refl: 0x26336e },
  },
};

/** PAL with a look's overrides (one level deep: sky / cloud / ocean are merged key by key). */
function palOf(look) {
  const merge = (base, over = {}) => {
    const out = { ...base };
    for (const [k, v] of Object.entries(over)) out[k] = v && typeof v === "object" && !Array.isArray(v) ? { ...base[k], ...v } : v;
    return out;
  };
  return { day: merge(PAL.day, look.pal?.day), night: merge(PAL.night, look.pal?.night) };
}

// ---------------------------------------------------------------- GLSL

const NOISE = /* glsl */`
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
	for ( int i = 0; i < 4; i ++ ) { s += a * aNoise( p ); p = mat2( 1.6, 1.2, - 1.2, 1.6 ) * p + 3.1; a *= 0.5; }
	return s / 0.9375;
}
vec3 aSat( vec3 c, float k ) { float l = dot( c, vec3( 0.299, 0.587, 0.114 ) ); return max( vec3( 0.0 ), mix( vec3( l ), c, k ) ); }
/** detail fade: 1 while a feature of N cells per unit is several pixels wide, 0 when it would alias */
float aFade( float perPx ) { return 1.0 - smoothstep( 0.18, 0.45, perPx ); }
`;

const TOON_PARS = /* glsl */`
uniform vec3 uLight;
uniform vec3 uLightDir;
uniform vec3 uShadow;
uniform float uSoft, uBand, uBandW, uTerm, uRimW, uRim, uBrush, uBrushEdge, uBounce, uHazeK, uHorizonD, uNightK, uGlowR, uInkOn;
uniform vec3 uRimCol, uHaze, uWarm, uInk;
uniform vec2 uRimDir, uSunXZ;
uniform vec3 uGrass0, uGrass1, uGrass2, uLip, uRock0, uRock1, uRock2, uSeam, uCrack, uSand, uSandWet;
uniform vec3 uPath, uPathEdge, uPlaza0, uPlaza1, uGrout, uDirt;
uniform vec4 uPaths[ 8 ];
uniform int uPathN;
uniform float uPathW;
uniform vec3 uPlaza;
uniform vec4 uYard;
uniform vec3 uGlow[ 6 ];
uniform int uGlowN;
varying float vMat;
varying vec2 vUv2;
varying vec3 vLocal;
varying vec3 vWPos;
varying vec3 vNV;
${NOISE}
float aSeg( vec2 p, vec4 s ) { vec2 pa = p - s.xy, ba = s.zw - s.xy; float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 ); return length( pa - ba * h ); }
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
vec3 aGrassPaint( vec3 lp ) {
	vec2 p = lp.xz;
	vec2 q = mat2( 0.8, - 0.6, 0.6, 0.8 ) * p * 36.0 * uBrush;
	q.y *= 2.3;
	float fine = aFade( fwidth( p.x ) * 520.0 );
	float n = aFbm( q ) + 0.16 * ( aNoise( p * 520.0 ) - 0.5 ) * fine;
	n += 0.12 * dot( p, uSunXZ ) / 0.17;
	float sw = 0.025 / uBrush;
	vec3 c = mix( uGrass0, uGrass1, smoothstep( 0.37 - sw, 0.37 + sw, n ) );
	c = mix( c, uGrass2, smoothstep( 0.6 - sw, 0.6 + sw, n ) );
	// short blade strokes, close up only
	vec2 s = p * 900.0;
	vec2 sf = fract( s ) - 0.5;
	float h = aHash12( floor( s ) );
	float blade = step( 0.7, h ) * ( 1.0 - smoothstep( 0.05, 0.12, abs( sf.x + sf.y * ( h - 0.85 ) * 2.0 ) ) ) * step( abs( sf.y ), 0.4 );
	c *= 1.0 - 0.14 * blade * aFade( fwidth( s.x ) );
	// darker toward the lip
	// paths
	float d = 1.0;
	for ( int i = 0; i < 8; i ++ ) { if ( i >= uPathN ) break; d = min( d, aSeg( p, uPaths[ i ] ) ); }
	float pd = d - uPathW + 0.0012 * ( aNoise( p * 240.0 ) - 0.5 ) + 0.0006 * ( aNoise( p * 800.0 ) - 0.5 ) * fine;
	float aa = fwidth( pd ) + 1e-6;
	vec3 pc = mix( uPath, uPathEdge, smoothstep( - 0.0024, 0.0, pd ) );
	pc *= 0.95 + 0.1 * aNoise( p * 650.0 ) * fine;
	// a painted shadow line where the grass meets the path
	c *= 1.0 - 0.18 * ( 1.0 - smoothstep( 0.0, 0.0014, pd ) ) * step( 0.0, pd );
	c = mix( c, pc, 1.0 - smoothstep( - aa, aa, pd ) );
	// yard
	vec2 yq = p - uYard.xy; float ya = atan( yq.y, yq.x );
	float yr = uYard.z * ( 1.0 + 0.09 * sin( 3.0 * ya + uYard.w ) + 0.05 * sin( 5.0 * ya + uYard.w * 2.0 ) );
	float ye = length( yq ) - yr + 0.004 * ( aFbm( p * 160.0 ) - 0.5 );
	float aa3 = fwidth( ye ) + 1e-6;
	vec3 yc = uDirt * ( 0.92 + 0.14 * aNoise( p * 380.0 ) );
	yc = mix( yc, uPathEdge, ( 1.0 - smoothstep( - 0.003, 0.0, ye ) ) * 0.0 + smoothstep( - 0.003, 0.0, ye ) * 0.45 );
	c *= 1.0 - 0.18 * ( 1.0 - smoothstep( 0.0, 0.0016, ye ) ) * step( 0.0, ye );
	c = mix( c, yc, 1.0 - smoothstep( - aa3, aa3, ye ) );
	// plaza: paving stones in a ring border
	float pr = length( p - uPlaza.xy );
	float pe = pr - uPlaza.z + 0.0012 * ( aNoise( vec2( atan( p.y, p.x ) * 5.0, 0.5 ) ) - 0.5 );
	if ( pe < 0.003 ) {
		vec3 vo = aVoronoi( p * 210.0 );
		vec3 st = mix( uPlaza0, uPlaza1, vo.z );
		float gw = 0.05 + 0.25 * clamp( fwidth( p.x ) * 210.0, 0.0, 1.0 );
		st = mix( uGrout, st, smoothstep( gw * 0.6, gw, vo.y ) );
		st *= 1.0 - 0.1 * smoothstep( - 0.0055, - 0.0035, pe );
		float aa2 = fwidth( pe ) + 1e-6;
		c *= 1.0 - 0.2 * ( 1.0 - smoothstep( 0.0, 0.0016, pe ) ) * step( 0.0, pe );
		c = mix( c, st, 1.0 - smoothstep( - aa2, aa2, pe ) );
	}
	return c;
}
vec3 aLipPaint( vec3 lp ) {
	float ang = atan( lp.z, lp.x );
	float st = aNoise( vec2( ang * 520.0, lp.y * 160.0 ) );
	return uLip * ( 0.84 + 0.3 * st );
}
vec3 aRockPaint( vec3 lp ) {
	float ang = atan( lp.z, lp.x );
	float yy = lp.y + 0.0024 * sin( ang * 7.0 + 1.3 ) + 0.0014 * sin( ang * 19.0 + 0.4 ) + 0.0014 * ( aNoise( vec2( ang * 30.0, lp.y * 200.0 ) ) - 0.5 );
	float bh = 0.0082 / uBrush;
	float band = floor( yy / bh );
	float fb = fract( yy / bh );
	float fw = fwidth( yy / bh );
	float h = aHash12( vec2( band, 3.7 ) );
	vec3 c = h < 0.45 ? uRock0 : ( h < 0.8 ? uRock1 : uRock2 );
	// blocks: vertical joints at random spacing along each stratum
	float u = ang / 6.2831853 * ( 150.0 + 60.0 * h ) + band * 0.37;
	float ui = floor( u ), uf = fract( u );
	float hb = aHash12( vec2( ui, band ) );
	c *= 0.93 + 0.12 * hb;
	float fu = fwidth( u );
	float joint = step( 0.72, hb ) * ( 1.0 - smoothstep( 0.0, 0.04 + fu, uf ) ) * smoothstep( 0.1, 0.25, fb ) * ( 1.0 - smoothstep( 0.6, 0.9, fb ) );
	// seam under each stratum, a lighter lip above it
	float seam = 1.0 - smoothstep( 0.0, 0.07 + fw, fb );
	c = mix( c, uSeam, max( seam, joint * 0.8 ) * 0.85 );
	c *= 1.0 + 0.07 * smoothstep( 0.07, 0.16, fb ) * ( 1.0 - smoothstep( 0.16, 0.3, fb ) );
	c *= 0.95 + 0.08 * aNoise( vec2( ang * 300.0, lp.y * 1400.0 ) ) * aFade( fw * 4.0 );
	// cracks
	float cells = 84.0;
	float cu = ang / 6.2831853 * cells;
	float ci = floor( cu ), cf = fract( cu );
	float hc = aHash12( vec2( ci, 9.1 ) );
	if ( hc > 0.62 ) {
		float x0 = 0.25 + 0.5 * aHash12( vec2( ci, 2.3 ) );
		float jag = 0.14 * ( aNoise( vec2( ci * 7.0, lp.y * 600.0 ) ) - 0.5 );
		float y0 = mix( - 0.01, 0.025, aHash12( vec2( ci, 4.4 ) ) );
		float y1 = y0 + 0.008 + 0.014 * aHash12( vec2( ci, 5.5 ) );
		float on = smoothstep( y0, y0 + 0.002, lp.y ) * ( 1.0 - smoothstep( y1 - 0.002, y1, lp.y ) );
		float cw = fwidth( cu ) * 0.8 + 0.02;
		c = mix( c, uCrack, on * ( 1.0 - smoothstep( cw * 0.5, cw, abs( cf - x0 - jag ) ) ) * 0.9 );
	}
	// in the shade of the grass lip
	c *= 1.0 - 0.28 * smoothstep( GROUND_Y - 0.013, GROUND_Y - 0.0055, lp.y );
	return c;
}
vec3 aSandPaint( vec3 lp ) {
	float rho = length( lp.xz );
	float sea = sqrt( max( 0.0, 1.0 - rho * rho ) ) - 1.0;
	float above = lp.y - sea;
	vec3 c = mix( uSandWet, uSand, smoothstep( 0.0008, 0.0026, above ) );
	c *= 0.95 + 0.08 * aNoise( lp.xz * 900.0 ) * aFade( fwidth( lp.x ) * 900.0 );
	return c;
}
float aLeafPaint( vec3 lp ) {
	float n = aNoise3( lp * 1300.0 * uBrush );
	return 0.9 + 0.2 * smoothstep( 0.45, 0.62, n ) * aFade( fwidth( lp.x ) * 1300.0 );
}
vec3 aRoofPaint( vec2 uv ) {
	float rows = uv.y / 0.0029;
	float ri = floor( rows ), rf = fract( rows );
	float u = uv.x / 0.0036 + 0.5 * mod( ri, 2.0 );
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
float aBarkPaint( vec2 uv ) {
	return 0.84 + 0.22 * smoothstep( 0.35, 0.7, aNoise( vec2( uv.x * 9.0, uv.y * 260.0 ) ) );
}
float aWallPaint( vec2 uv, vec3 lp ) {
	float c = 0.97 + 0.05 * aNoise( uv * 700.0 ) * aFade( fwidth( uv.x ) * 700.0 );
	return c * ( 1.0 - 0.1 * ( 1.0 - smoothstep( GROUND_Y + 0.0032, GROUND_Y + 0.008, lp.y ) ) );
}
float aStonePaint( vec2 uv ) {
	float rows = uv.y / 0.0016;
	float ri = floor( rows ), rf = fract( rows );
	float u = uv.x / 0.0034 + 0.5 * mod( ri, 2.0 );
	float uf = fract( u );
	float fw = fwidth( rows ) + fwidth( u );
	float h = aHash12( vec2( floor( u ), ri ) );
	float m = smoothstep( 0.0, 0.1 + fw, rf ) * smoothstep( 0.0, 0.06 + fw, uf ) * smoothstep( 0.0, 0.06 + fw, 1.0 - uf );
	return ( 0.9 + 0.12 * h ) * mix( 0.72, 1.0, mix( 1.0, m, aFade( fw ) ) );
}
`.replace(/GROUND_Y/g, GROUND_Y.toFixed(4));

const TOON_FRAG = /* glsl */`
	{
		vec3 lp = vLocal;
		int pm = int( vMat + 0.5 );
		vec3 base = diffuseColor.rgb;
		float inkK = 0.0;
		if ( pm == 1 ) base *= aGrassPaint( lp );
		else if ( pm == 2 ) base *= aLipPaint( lp );
		else if ( pm == 3 ) base *= aRockPaint( lp );
		else if ( pm == 4 ) base *= aSandPaint( lp );
		else if ( pm == 5 ) base *= aLeafPaint( lp );
		else if ( pm == 6 ) base *= aRoofPaint( vUv2 );
		else if ( pm == 7 ) base *= aWoodPaint( vUv2 );
		else if ( pm == 8 ) base *= aBarkPaint( vUv2 );
		else if ( pm == 9 ) base *= aWallPaint( vUv2, lp );
		else if ( pm == 10 ) base *= aStonePaint( vUv2 );
		else if ( pm == 13 ) base *= 0.92 + 0.12 * aNoise3( lp * 1500.0 );
		#ifdef USE_MAP
			vec4 leafTx = texture2D( map, vMapUv );
			base = vColor.rgb * mix( 0.74, 1.08, leafTx.g );
			inkK = ( 1.0 - smoothstep( 0.2, 0.45, leafTx.r ) ) * uInkOn;
		#endif
		vec3 N = normalize( vNV );
		float th = dot( N, uLightDir ) * 0.5 + 0.5;
		// E: a brushy terminator (the shadow edge wanders like a paint stroke)
		th += ( aNoise3( lp * vec3( 520.0, 1500.0, 520.0 ) ) + 0.5 * aNoise3( lp * 1900.0 ) - 0.75 ) * 0.14 * uBrushEdge;
		float e = uSoft + fwidth( th ) * 0.75;
		float term = uTerm + ( pm == 3 ? 0.035 : 0.0 );
		float lit = smoothstep( term - e, term + e, th );
		float tsh = 1.0;
		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
			if ( receiveShadow ) tsh = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
		#endif
		tsh = smoothstep( 0.32 - uSoft * 2.0, 0.68 + uSoft * 2.0, tsh );
		float Lk = min( lit, tsh );
		vec3 shadowC = base * uShadow;
		shadowC = aSat( shadowC, 1.22 );
		vec3 col = mix( shadowC, base, Lk );
		float band = lit * ( 1.0 - smoothstep( term + e, term + e + min( uBandW, fwidth( th ) * 2.5 + 0.004 ), th ) ) * tsh;
		float bandS = 0.0;
		vec3 bandC = aSat( base, 1.75 ) * mix( uShadow, vec3( 1.0 ), 0.74 ) * vec3( 1.06, 0.96, 0.96 );
		col = mix( col, bandC, clamp( max( band, bandS ), 0.0, 1.0 ) * uBand * ( pm == 3 ? 0.4 : 1.0 ) );
		col += base * uBounce * 0.2 * ( 1.0 - Lk ) * vec3( 1.0, 0.84, 0.62 ) * smoothstep( - 0.1, 0.6, - N.y );
		// rim on the side away from the light
		vec3 V = normalize( vViewPosition );
		float fres = 1.0 - clamp( abs( dot( N, V ) ), 0.0, 1.0 );
		float side = smoothstep( 0.35, 0.65, dot( N.xy, uRimDir ) );
		float rimK = smoothstep( uRimW, uRimW + 0.05 + fwidth( fres ), fres ) * side;
		col += uRimCol * rimK * uRim * mix( 1.0, 0.5, Lk ) * mix( vec3( 1.0 ), base, 0.35 );
		col = min( col, vec3( 1.0 ) );
		col = mix( col, mix( uInk, base * 0.25, 0.35 ), inkK );
		col *= uLight;
		col = mix( col, dot( col, vec3( 0.3, 0.55, 0.15 ) ) * vec3( 0.55, 0.74, 1.35 ), uNightK * 0.5 );
		// warm light pools from lit windows and the lamp (night only); a warm tint, never white
		float warmK = 0.0;
		for ( int i = 0; i < 6; i ++ ) {
			if ( i >= uGlowN ) break;
			float d = length( lp - uGlow[ i ] );
			float f = 1.0 - smoothstep( 0.0, uGlowR, d );
			warmK += f * f;
		}
		col = mix( col, base * uWarm, clamp( warmK, 0.0, 1.0 ) * uNightK * 0.75 );
		// aerial haze toward the horizon
		float dist = length( vWPos - cameraPosition );
		float hz = smoothstep( 0.5, 1.0, dist / uHorizonD );
		col = mix( col, uHaze, hz * hz * uHazeK );
		outgoingLight = col;
	}
	#include <opaque_fragment>`;

/** Shared uniform objects for every world material. */
function worldUniforms(U, look) {
  const u = (v) => ({ value: v });
  const p = palOf(look).day;
  return {
    uLight: U.uLight, uLightDir: U.uLightDir,
    uShadow: u(rawColor(look.shadow)), uSoft: u(look.soft), uBand: u(look.band), uBandW: u(look.bandW), uTerm: u(look.term),
    uRimW: u(look.rimW), uRim: u(look.rim), uRimCol: u(new Color(...p.rim)), uRimDir: u(new Vector2(1, 0.25).normalize()),
    uBrush: u(look.brush), uBrushEdge: u(look.brushEdge ?? 0), uBounce: u(look.bounce ?? 0), uHazeK: u(look.hazeK), uHorizonD: u(1.3), uHaze: u(C(p.haze)),
    uNightK: u(0), uGlowR: u(0.042), uWarm: u(new Color(1.0, 0.56, 0.24)), uInk: u(C(0x15132a)), uInkOn: u(look.outline ? 1 : 0.55),
    uSunXZ: u(new Vector2(1, 0)),
    uGrass0: u(C(p.grass[0])), uGrass1: u(C(p.grass[1])), uGrass2: u(C(p.grass[2])), uLip: u(C(p.lip)),
    uRock0: u(C(p.rock[0])), uRock1: u(C(p.rock[1])), uRock2: u(C(p.rock[2])), uSeam: u(C(p.seam)), uCrack: u(C(p.crack)),
    uSand: u(C(p.sand)), uSandWet: u(C(p.sandWet)), uPath: u(C(p.path)), uPathEdge: u(C(p.pathEdge)),
    uPlaza0: u(C(p.plaza[0])), uPlaza1: u(C(p.plaza[1])), uGrout: u(C(p.grout)), uDirt: u(C(p.dirt)),
    uPaths: u(Array.from({ length: 8 }, () => new Vector4())), uPathN: u(0), uPathW: u(0.005),
    uPlaza: u(new Vector3(0, 0, 0.03)), uYard: u(new Vector4()),
    uGlow: u(Array.from({ length: 6 }, () => new Vector3())), uGlowN: u(0),
  };
}

/** The world cel material (Lambert underneath, for the shadow map). */
function toonMaterial(W, { side, map } = {}) {
  const m = new MeshLambertMaterial({ vertexColors: true });
  if (side != null) m.side = side;
  if (map) { m.map = map; m.alphaTest = 0.5; m.alphaToCoverage = true; }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, W);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aMat;\nattribute vec2 aUv;\nvarying float vMat;\nvarying vec2 vUv2;\nvarying vec3 vLocal;\nvarying vec3 vWPos;\nvarying vec3 vNV;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvMat = aMat; vUv2 = aUv; vLocal = transformed; vWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vNV = normalMatrix * objectNormal;");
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
  m.customProgramCacheKey = () => `lab-anime-toon${map ? "-cards" : ""}`;
  return m;
}

/** Inverted hull: px screen pixels × clamp(ref / depth), clamped to [minW, maxW] planet units. */
function outlineMaterial(W, { px, ref, minW, maxW }) {
  const m = new MeshBasicMaterial({ vertexColors: true, side: BackSide });
  const uni = { uPx: { value: px }, uRef: { value: ref }, uMinW: { value: minW }, uMaxW: { value: maxW }, uResY: { value: 800 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni, { uLight: W.uLight, uHaze: W.uHaze, uHazeK: W.uHazeK, uHorizonD: W.uHorizonD });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aW;\nuniform float uPx, uRef, uMinW, uMaxW, uResY;\nvarying vec3 vOlW;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
	{
		vec4 olMv = modelViewMatrix * vec4( transformed, 1.0 );
		float dz = max( - olMv.z, 1e-4 );
		float olPx = 2.0 * dz / ( projectionMatrix[ 1 ][ 1 ] * uResY );
		transformed += normalize( normal ) * clamp( uPx * clamp( uRef / dz, 0.5, 1.3 ) * olPx, uMinW, uMaxW ) * aW;
	}`)
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvOlW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLight;\nuniform vec3 uHaze;\nuniform float uHazeK, uHorizonD;\nvarying vec3 vOlW;")
      .replace("#include <color_fragment>", `#include <color_fragment>
	diffuseColor.rgb *= uLight;
	{
		float hz = smoothstep( 0.45, 1.0, length( vOlW - cameraPosition ) / uHorizonD );
		diffuseColor.rgb = mix( diffuseColor.rgb, uHaze, hz * uHazeK );
	}`);
  };
  m.customProgramCacheKey = () => "lab-anime-outline";
  m.userData.uni = uni;
  return m;
}

/** Crease lines, pulled toward the camera by a fraction of their depth. */
function lineMaterial(W) {
  const m = new LineBasicMaterial({ color: new Color(0x15132a).lerp(new Color(0x4a4f8a), 0.25) });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLight = W.uLight;
    sh.vertexShader = sh.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
	mvPosition.xyz *= 0.9992;
	gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLight;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb *= uLight;");
  };
  m.customProgramCacheKey = () => "lab-anime-lines";
  return m;
}

function glassMaterial(W) {
  const uni = { uLight: W.uLight, uNight: { value: 0 }, uWarm: { value: new Color(1.0, 0.62, 0.24) }, uGlowK: { value: 1.6 } };
  const m = new ShaderMaterial({
    vertexColors: true,
    uniforms: uni,
    vertexShader: /* glsl */`
varying vec2 vG; varying vec3 vC;
void main() { vG = uv; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: /* glsl */`
uniform vec3 uLight; uniform float uNight; uniform vec3 uWarm; uniform float uGlowK;
varying vec2 vG; varying vec3 vC;
void main() {
	vec3 day = vC * mix( 0.72, 1.12, vG.y );
	float s = vG.x * 0.8 + vG.y;
	float aa = fwidth( s ) + 1e-4;
	float g = max( 1.0 - smoothstep( 0.07 - aa, 0.07 + aa, abs( s - 0.92 ) ), 1.0 - smoothstep( 0.03 - aa, 0.03 + aa, abs( s - 1.16 ) ) );
	day = mix( day, vec3( 1.0 ), g * 0.85 ) * uLight;
	vec3 night = uWarm * uGlowK * mix( 0.85, 1.1, vG.y );
	gl_FragColor = vec4( mix( day, night, uNight ), 1.0 );
	#include <colorspace_fragment>
}`,
  });
  return m;
}

// ---------------------------------------------------------------- leaf texture

function leafTexture() {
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
  // the union's border in ink (R = 0)
  g.fillStyle = "#000"; g.strokeStyle = "#000"; g.lineWidth = 11; g.lineJoin = "round";
  for (const L of leaves) { path(L); g.stroke(); g.fill(); }
  // each leaf: a darker shade line (not ink), then its fill (R = 1, G = shade)
  for (const L of leaves) {
    path(L);
    g.lineWidth = 3.5; g.strokeStyle = `rgb(255, ${Math.round(L[5] * 255 * 0.35)}, 255)`; g.stroke();
    g.fillStyle = `rgb(255, ${Math.round(L[5] * 255)}, 255)`; g.fill();
    // midrib
    const [x, y, a, l] = L;
    g.beginPath();
    g.moveTo(x - Math.cos(a) * l * 0.38, y - Math.sin(a) * l * 0.38);
    g.lineTo(x + Math.cos(a) * l * 0.3, y + Math.sin(a) * l * 0.3);
    g.lineWidth = 2; g.strokeStyle = `rgb(255, ${Math.round(L[5] * 255 * 0.7)}, 255)`; g.stroke();
  }
  // an opaque white corner for tuft blades and flowers (uv 0.985, 0.015)
  g.fillStyle = "#fff";
  g.fillRect(N - 9, N - 9, 9, 9);
  const t = new CanvasTexture(cv);
  t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- ocean

const OCEAN_VS = /* glsl */`
uniform mat4 uIslandInv;
varying vec3 vLocal; varying vec3 vN; varying vec3 vV; varying vec3 vWP;
void main() {
	vec4 wp = modelMatrix * vec4( position, 1.0 );
	vWP = wp.xyz;
	vLocal = ( uIslandInv * wp ).xyz;
	vec4 mv = viewMatrix * wp;
	vN = normalize( normalMatrix * normal );
	vV = normalize( - mv.xyz );
	gl_Position = projectionMatrix * mv;
}`;

const OCEAN_FS = /* glsl */`
uniform sampler2D uSdf;
uniform float uHalf, uTime, uHorizonD, uHazeK, uSparkK, uSparkPx;
uniform vec3 uDeep, uMid, uShallow, uFoam, uSpark, uRefl, uHaze;
uniform vec4 uRocks[ 8 ];
uniform int uRockN;
uniform vec2 uStreak;
varying vec3 vLocal; varying vec3 vN; varying vec3 vV; varying vec3 vWP;
${NOISE}
float sdf( vec2 p ) {
	vec2 uv = p / ( 2.0 * uHalf ) + 0.5;
	if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) return 0.5;
	return texture2D( uSdf, uv ).r;
}
float sparkle( vec2 p, vec2 dx, vec2 dy, float cell, float seed, float dens ) {
	vec2 q = p / cell;
	vec2 c = floor( q );
	vec2 f = fract( q ) - 0.5;
	float h = aHash12( c + seed );
	if ( h > dens ) return 0.0;
	vec2 o = ( vec2( aHash12( c + seed + 1.7 ), aHash12( c + seed + 3.1 ) ) - 0.5 ) * 0.6;
	vec2 e = ( f - o ) * cell;
	// water offset -> pixel offset: solve a * dx + b * dy = e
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
void main() {
	vec2 p = vLocal.xz;
	float d = vLocal.y > - 0.5 ? sdf( p ) : 0.5;
	float ang = atan( vLocal.z, vLocal.x );
	float aa = max( fwidth( d ), 1e-5 );
	float wob = 0.0008 * sin( ang * 23.0 + uTime * 1.6 ) + 0.0005 * sin( ang * 41.0 - uTime * 2.1 );
	// depth: shallow → mid (a soft but quick step) → deep
	vec3 col = mix( uShallow, uMid, smoothstep( 0.005, 0.016, d + wob ) );
	col = mix( col, uDeep, smoothstep( 0.03, 0.12, d ) );
	// lighter ripple cells in the shallows
	float rip = aNoise( p * 150.0 + vec2( uTime * 0.25, - uTime * 0.18 ) ) + aNoise( p * 260.0 - vec2( uTime * 0.2, uTime * 0.3 ) );
	col = mix( col, mix( uShallow, vec3( 1.0 ), 0.25 ), smoothstep( 1.25, 1.4, rip ) * ( 1.0 - smoothstep( 0.008, 0.02, d ) ) * 0.5 );
	// open-water strokes (screen-horizontal dashes), drifting
	{
		vec2 q = p * 90.0;
		vec2 sq = vec2( dot( q, uStreak ), dot( q, vec2( - uStreak.y, uStreak.x ) ) * 3.0 );
		sq.x += uTime * 0.15;
		vec2 ci = floor( sq ); vec2 cf = fract( sq ) - 0.5;
		float h = aHash12( ci );
		float dash = step( 0.78, h ) * ( 1.0 - smoothstep( 0.18, 0.26, abs( cf.x ) ) ) * ( 1.0 - smoothstep( 0.04, 0.12, abs( cf.y ) ) );
		dash *= 0.5 + 0.5 * sin( uTime * 0.8 + h * 30.0 );
		col = mix( col, mix( col, uRefl, 0.6 ), dash * smoothstep( 0.03, 0.06, d ) * 0.6 );
	}
	// fresnel sky sheen
	float fres = pow( 1.0 - clamp( dot( vN, vV ), 0.0, 1.0 ), 3.0 );
	col = mix( col, uRefl, fres * 0.55 );
	// foam: the waterline, streaks sliding along the shore, wave lines rolling in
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
	for ( int i = 0; i < 8; i ++ ) {
		if ( i >= uRockN ) break;
		float dr = length( p - uRocks[ i ].xy ) - uRocks[ i ].z;
		float ra = aNoise( vec2( atan( p.y - uRocks[ i ].y, p.x - uRocks[ i ].x ) * 3.0, uTime * 0.5 ) );
		float fr = 1.0 - smoothstep( - aa, aa, dr - 0.0012 - 0.0006 * ra );
		float ring = fract( uTime * 0.25 + float( i ) * 0.3 );
		fr = max( fr, ( 1.0 - smoothstep( 0.0003, 0.0003 + aa, abs( dr - 0.0015 - ring * 0.006 ) ) ) * ( 1.0 - ring ) );
		foam = max( foam, fr );
		col = mix( col, uShallow, ( 1.0 - smoothstep( 0.0, 0.006, dr ) ) * 0.6 );
	}
	col = mix( col, uFoam, foam );
	// sparkles on open water
	vec2 pdx = dFdx( p ), pdy = dFdy( p );
	float sp = sparkle( p, pdx, pdy, 0.026, 0.0, 0.1 * uSparkK ) + sparkle( p + 0.013, pdx, pdy, 0.041, 7.0, 0.14 * uSparkK );
	col = mix( col, uSpark, clamp( sp, 0.0, 1.0 ) * smoothstep( 0.012, 0.03, d ) );
	// haze toward the horizon
	float dist = length( vWP - cameraPosition );
	float hz = smoothstep( 0.42, 1.0, dist / uHorizonD );
	col = mix( col, uHaze, pow( hz, 1.6 ) * uHazeK );
	gl_FragColor = vec4( col, 1.0 );
	#include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- sky

const SKY_FS = /* glsl */`
uniform vec3 uUp, uE1, uE2, uSunDir, uMoonDir;
uniform float uDip, uTime, uNight, uCloudSoft;
uniform vec3 uZen, uMid, uHor, uGlow, uSunCol;
uniform vec3 uCLit, uCShadow, uCBand, uCRim;
uniform vec4 uPuffs[ 64 ];
uniform int uPuffN;
varying vec3 vDir;
${NOISE}
void main() {
	vec3 dir = normalize( vDir );
	float el = asin( clamp( dot( dir, uUp ), - 1.0, 1.0 ) );
	float e = el + uDip;
	vec3 col = mix( uHor, uMid, smoothstep( 0.0, 0.16, e ) );
	col = mix( col, uZen, smoothstep( 0.12, 0.9, e ) );
	col = mix( col, uGlow, ( 1.0 - smoothstep( 0.0, 0.05, e ) ) * 0.75 );
	float sd = max( 0.0, dot( dir, uSunDir ) );
	col += uSunCol * ( pow( sd, 5.0 ) * 0.38 + pow( sd, 28.0 ) * 0.7 );
	{
		float md = acos( clamp( dot( dir, uMoonDir ), - 1.0, 1.0 ) );
		float R = 0.021;
		float fw = fwidth( md ) + 1e-5;
		float disc = 1.0 - smoothstep( R - fw, R + fw, md );
		// crescent: a second disc, offset toward the lower right, takes a bite
		vec3 off = normalize( uMoonDir + 0.011 * ( uE2 * 0.8 - uUp * 0.6 ) );
		float bite = 1.0 - smoothstep( R * 0.92 - fw, R * 0.92 + fw, acos( clamp( dot( dir, off ), - 1.0, 1.0 ) ) );
		float moon = disc * ( 1.0 - bite * 0.9 );
		col = mix( col, vec3( 1.06, 1.0, 0.8 ), moon * uNight );
		col += uNight * vec3( 0.1, 0.12, 0.26 ) * exp( - md / 0.09 ) * 0.5;
	}
	// stars
	{
		vec3 sp = dir * 150.0;
		vec3 ci = floor( sp ); vec3 cf = fract( sp ) - 0.5;
		float h = aHash13( ci );
		if ( h > 0.962 ) {
			vec3 o = ( vec3( aHash13( ci + 1.3 ), aHash13( ci + 2.7 ), aHash13( ci + 4.1 ) ) - 0.5 ) * 0.5;
			float dd = length( cf - o );
			float sz = 0.07 + 0.12 * pow( aHash13( ci + 7.7 ), 3.0 );
			float fw = fwidth( sp.x ) + 1e-4;
			float st = ( 1.0 - smoothstep( sz * 0.2, sz + fw, dd ) ) * ( 0.65 + 0.35 * sin( uTime * 1.3 + h * 97.0 ) );
			vec3 sc = mix( vec3( 0.75, 0.82, 1.0 ), vec3( 1.0, 0.9, 0.75 ), aHash13( ci + 5.5 ) );
			col += sc * st * uNight * smoothstep( 0.03, 0.2, e ) * ( 0.7 + 0.8 * step( 0.993, h ) );
		}
	}
	// cumulus: puffs in (azimuth, elevation); the frontmost puff decides the normal
	float az = atan( dot( dir, uE2 ), dot( dir, uE1 ) );
	vec2 q = vec2( az, e );
	float zMax = - 1.0, z2 = - 1.0, wSum = 0.0, cover = 0.0;
	vec3 nSum = vec3( 0.0 );
	const float K = 0.006;
	for ( int i = 0; i < 64; i ++ ) {
		if ( i >= uPuffN ) break;
		vec4 P = uPuffs[ i ];
		vec2 dq = q - P.xy;
		dq.x = ( mod( dq.x + 3.14159265, 6.2831853 ) - 3.14159265 ) * cos( el );
		// E: brushy, softer cloud edges
		float d2 = dot( dq, dq ) / ( P.z * P.z );
		d2 += ( aNoise( q * 70.0 + float( i ) ) + 0.5 * aNoise( q * 190.0 ) - 0.75 ) * 0.3 * uCloudSoft * smoothstep( 0.4, 1.0, d2 );
		float fw = fwidth( d2 ) + 1e-4 + 0.12 * uCloudSoft;
		cover = max( cover, 1.0 - smoothstep( 1.0 - fw, 1.0, d2 ) );
		if ( d2 < 1.0 ) {
			float zz = sqrt( 1.0 - d2 );
			float z = zz * P.z + P.w;
			vec3 nn = vec3( dq / P.z, zz );
			if ( z > zMax ) { float sc = exp( ( zMax - z ) / K ); nSum = nSum * sc + nn; wSum = wSum * sc + 1.0; z2 = zMax; zMax = z; }
			else { float w = exp( ( z - zMax ) / K ); nSum += nn * w; wSum += w; z2 = max( z2, z ); }
		}
	}
	if ( cover > 0.0 ) {
		vec3 n = wSum > 0.0 ? normalize( nSum ) : vec3( 0.0, 0.0, 1.0 );
		vec3 Lc = normalize( vec3( - 0.55, 0.62, 0.56 ) );
		float ndl = dot( n, Lc );
		float fw = fwidth( ndl ) + 0.01 + 0.12 * uCloudSoft;
		float lit = smoothstep( 0.08 - fw, 0.08 + fw, ndl );
		float band = lit * ( 1.0 - smoothstep( 0.08 + fw, 0.08 + fw + 0.08, ndl ) );
		// the underside of the bank is in shade whatever the puff normal says
		float under = 1.0 - smoothstep( 0.0, 0.045, e );
		vec3 sh = mix( uCShadow, uCShadow * vec3( 0.9, 0.88, 1.04 ), under );
		vec3 cc = mix( sh, uCLit * mix( 0.94, 1.0, n.y * 0.5 + 0.5 ), lit * ( 1.0 - under * 0.85 ) );
		cc = mix( cc, uCBand, band * 0.55 * ( 1.0 - under ) );
		// crease where two puffs meet, and a silver lining on the edge toward the light
		float crease = ( 1.0 - smoothstep( 0.0, 0.0025 + fwidth( zMax - z2 ), zMax - z2 ) ) * step( - 0.5, z2 );
		cc = mix( cc, sh, crease * 0.0 );
		float edgeK = smoothstep( 0.6, 0.95, 1.0 - n.z ) * smoothstep( 0.1, 0.5, dot( normalize( n.xy + 1e-4 ), Lc.xy ) );
		cc = mix( cc, uCRim, edgeK * 0.75 );
		cc = mix( cc, uHor, under * 0.3 );
		col = mix( col, cc, cover );
	}
	gl_FragColor = vec4( col, 1.0 );
	#include <colorspace_fragment>
}`;

function makeClouds(seed) {
  const rnd = mulberry32(seed);
  const puffs = [];
  // cumulus banks sitting on the horizon: [azimuth, width, height, extra top puffs] in radians (true angle)
  const clouds = [[-1.25, 0.5, 0.32, 4], [-0.7, 0.24, 0.1, 0], [-0.28, 0.3, 0.12, 0], [0.3, 0.26, 0.1, 0], [0.78, 0.34, 0.14, 0], [2.3, 0.4, 0.14, 0]];
  for (const [az0, w, h, extra] of clouds) {
    const nb = 5;
    for (let i = 0; i < nb; i++) {
      const r = (0.18 + rnd() * 0.08) * h * (extra ? 0.8 : 1);
      puffs.push([az0 + (i / (nb - 1) - 0.5) * w * 0.82, r * 0.25 - 0.006, r, rnd() * 0.004]);
    }
    for (let i = 0; i < 3; i++) {
      const r = (0.26 + rnd() * 0.08) * h * (extra ? 0.85 : 1);
      puffs.push([az0 + (i - 1) * w * 0.24 + (rnd() - 0.5) * w * 0.08, h * (0.36 + rnd() * 0.08), r, 0.006 + rnd() * 0.004]);
    }
    const r = (0.26 + rnd() * 0.06) * h * (extra ? 0.7 : 1);
    puffs.push([az0 + (rnd() - 0.5) * w * 0.2, h * 0.68, r, 0.012]);
    puffs.push([az0 + (rnd() < 0.5 ? -1 : 1) * w * 0.2, h * 0.55, r * 0.75, 0.01]);
    for (let i = 0; i < extra; i++) {
      const a = (i / Math.max(1, extra - 1) - 0.5) * 2.2;
      const rr = h * (0.12 + rnd() * 0.05);
      puffs.push([az0 + Math.sin(a) * w * 0.22, h * 0.68 + Math.cos(a) * h * 0.2, rr, 0.014 + rnd() * 0.004]);
    }
  }
  const out = puffs.slice(0, 64).map((p) => new Vector4(...p));
  out.n = out.length;
  while (out.length < 64) out.push(new Vector4(0, -9, 0.001, 0));
  return out;
}

// ---------------------------------------------------------------- the whole D/E world

/**
 * Builds the meshes, materials, sky and post chain. Call setHour(dayF), place(camera) after the camera
 * moves, render() each frame.
 */
export function createAnimeWorld({ look, U, scene, root, sky, renderer, camera, built, named }) {
  const W = worldUniforms(U, look);
  W.uPathN.value = Math.min(8, built.paths.length);
  built.paths.slice(0, 8).forEach((s, i) => W.uPaths.value[i].set(...s));
  W.uPathW.value = built.pathW;
  W.uPlaza.value.set(...built.plaza);
  W.uYard.value.set(...built.yard);
  W.uGlowN.value = Math.min(6, built.glowPts.length);
  built.glowPts.slice(0, 6).forEach((p, i) => W.uGlow.value[i].set(p[0], p[1], p[2]));

  const toon = toonMaterial(W);
  const leafTex = leafTexture();
  const cardsMat = toonMaterial(W, { side: DoubleSide, map: leafTex });
  const P = built.parts;
  const terrain = named(new Mesh(mergeList(P.terrain), toon), "terrain");
  terrain.receiveShadow = true;
  const props = named(new Mesh(mergeList(P.toon), toon), "props");
  props.castShadow = props.receiveShadow = true;
  const cards = named(new Mesh(mergeList(P.cards), cardsMat), "leaf-cards");
  cards.castShadow = cards.receiveShadow = true;
  cards.customDepthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: leafTex, alphaTest: 0.5, side: DoubleSide });
  root.add(terrain, props, cards);
  let outline = null;
  if (look.outline) {
    outline = outlineMaterial(W, look.outline);
    root.add(named(new Mesh(mergeList(P.hull), outline), "outline"));
  }
  if (look.lines && P.lines.length) {
    const lg = mergeList(P.lines.map((g) => { const h = g.clone(); for (const k of Object.keys(h.attributes)) if (k !== "position") h.deleteAttribute(k); return h; }));
    root.add(named(new LineSegments(lg, lineMaterial(W)), "crease-lines"));
  }
  const glassMat = glassMaterial(W);
  root.add(named(new Mesh(mergeList(P.glass), glassMat), "glass"));

  // ocean
  sky.ocean.visible = false;
  const sdf = coastSdfTexture(built.coast.waterR);
  const oceanU = {
    uSdf: { value: sdf.tex }, uHalf: { value: sdf.half }, uIslandInv: { value: root.matrixWorld.clone().invert() },
    uTime: sky.time, uHorizonD: W.uHorizonD, uHazeK: W.uHazeK, uHaze: W.uHaze, uSparkK: { value: 1 }, uSparkPx: { value: 5 * renderer.getPixelRatio() },
    uDeep: { value: new Color() }, uMid: { value: new Color() }, uShallow: { value: new Color() }, uFoam: { value: new Color() },
    uSpark: { value: new Color() }, uRefl: { value: new Color() }, uStreak: { value: new Vector2(1, 0) },
    uRocks: { value: Array.from({ length: 8 }, () => new Vector4()) }, uRockN: { value: Math.min(8, built.rocks.length) },
  };
  built.rocks.slice(0, 8).forEach((r, i) => oceanU.uRocks.value[i].set(r[0], r[1], r[2], 0));
  const ocean = named(new Mesh(new IcosahedronGeometry(1, 40), new ShaderMaterial({ uniforms: oceanU, vertexShader: OCEAN_VS, fragmentShader: OCEAN_FS })), "ocean");
  ocean.receiveShadow = false;
  scene.add(ocean);

  // sky dome (follows the camera); the real sky's stars, halos and atmosphere shell are hidden
  for (const o of scene.children) if (o.isPoints && !o.material.map) o.visible = false;
  sky.setGlows([]);
  const skyU = {
    uUp: { value: new Vector3(0, 1, 0) }, uE1: { value: new Vector3(1, 0, 0) }, uE2: { value: new Vector3(0, 0, 1) },
    uSunDir: { value: new Vector3(0, 1, 0) }, uMoonDir: { value: new Vector3(0, 1, 0) }, uDip: { value: 0 }, uTime: sky.time, uNight: { value: 0 },
    uZen: { value: new Color() }, uMid: { value: new Color() }, uHor: { value: new Color() }, uGlow: { value: new Color() }, uSunCol: { value: new Color() },
    uCLit: { value: new Color() }, uCShadow: { value: new Color() }, uCBand: { value: new Color() }, uCRim: { value: new Color() },
    uPuffs: { value: makeClouds(77) }, uPuffN: { value: 0 }, uCloudSoft: { value: look.cloudSoft ?? 0 },
  };
  skyU.uPuffN.value = skyU.uPuffs.value.n;
  const skyMat = new ShaderMaterial({
    uniforms: skyU, side: BackSide, depthWrite: false, depthTest: false,
    vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
    fragmentShader: SKY_FS,
  });
  const dome = named(new Mesh(new SphereGeometry(30, 48, 24), skyMat), "sky");
  dome.renderOrder = -100;
  dome.frustumCulled = false;
  scene.add(dome);

  // post
  const size = new Vector2();
  renderer.getSize(size);
  const rt = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(size.x, size.y), ...look.bloom.day);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let refDir = new Vector3(1, 0, 0);
  const api = {
    W, composer, bloom, ocean, dome,
    setRef(v) { refDir = v.clone(); },
    setHour(f) {
      const night = 1 - smoothstep(0.15, 0.8, f.day);
      const lerpC = (a, b, out) => out.copy(a).lerp(b, night);
      const { day: d, night: n } = palOf(look);
      lerpC(new Color(...d.rim), new Color(...n.rim), W.uRimCol.value);
      lerpC(C(d.haze), C(n.haze), W.uHaze.value);
      W.uNightK.value = night;
      W.uRim.value = look.rim * (1 - night * 0.35);
      glassMat.uniforms.uNight.value = night;
      const o = oceanU;
      lerpC(C(d.ocean.deep), C(n.ocean.deep), o.uDeep.value);
      lerpC(C(d.ocean.mid), C(n.ocean.mid), o.uMid.value);
      lerpC(C(d.ocean.shallow), C(n.ocean.shallow), o.uShallow.value);
      lerpC(new Color(...d.ocean.foam), new Color(...n.ocean.foam), o.uFoam.value);
      lerpC(new Color(...d.ocean.spark), new Color(...n.ocean.spark), o.uSpark.value);
      lerpC(C(d.ocean.refl), C(n.ocean.refl), o.uRefl.value);
      o.uSparkK.value = 1 - night * 0.55;
      const s = skyU;
      lerpC(C(d.sky.zen), C(n.sky.zen), s.uZen.value);
      lerpC(C(d.sky.mid), C(n.sky.mid), s.uMid.value);
      lerpC(C(d.sky.hor), C(n.sky.hor), s.uHor.value);
      lerpC(C(d.sky.glow), C(n.sky.glow), s.uGlow.value);
      lerpC(new Color(...d.sky.sun), new Color(...n.sky.sun), s.uSunCol.value);
      lerpC(new Color(...d.cloud.lit), new Color(...n.cloud.lit), s.uCLit.value);
      lerpC(C(d.cloud.shadow), C(n.cloud.shadow), s.uCShadow.value);
      lerpC(C(d.cloud.band), C(n.cloud.band), s.uCBand.value);
      lerpC(new Color(...d.cloud.rim), new Color(...n.cloud.rim), s.uCRim.value);
      s.uNight.value = night;
      const [st, ra, thr] = look.bloom.day.map((v, i) => v + (look.bloom.night[i] - v) * night);
      bloom.strength = st; bloom.radius = ra; bloom.threshold = thr;
      return night;
    },
    place() {
      const w = renderer.domElement.width, h = renderer.domElement.height;
      composer.setPixelRatio(1);
      composer.setSize(w, h);
      if (outline) outline.userData.uni.uResY.value = h;
      const cp = camera.position;
      const dCam = cp.length();
      W.uHorizonD.value = Math.sqrt(Math.max(1e-4, dCam * dCam - 1));
      const up = cp.clone().normalize();
      skyU.uUp.value.copy(up);
      skyU.uDip.value = Math.acos(Math.min(1, 1 / dCam));
      const e1 = refDir.clone().addScaledVector(up, -refDir.dot(up)).normalize();
      skyU.uE1.value.copy(e1);
      skyU.uE2.value.copy(e1.clone().cross(up).normalize());
      // the sun glow sits up and to the left of the view (the light comes from the upper left)
      const sunV = new Vector3(-0.55, 0.62, -0.55).normalize().transformDirection(camera.matrixWorld);
      skyU.uSunDir.value.copy(sunV);
      skyU.uMoonDir.value.copy(new Vector3(-0.27, 0.235, -0.93).normalize().transformDirection(camera.matrixWorld));
      dome.position.copy(cp);
      const ld = U.uLightDir.value.clone().transformDirection(camera.matrixWorld);
      W.uSunXZ.value.set(ld.x, ld.z).normalize();
      const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      oceanU.uStreak.value.set(right.x, right.z).normalize();
      sky.setAtmosphereFade(0);
    },
    render() { composer.render(); },
  };
  return api;
}
