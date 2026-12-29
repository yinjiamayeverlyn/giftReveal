import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, Group, LinearMipmapLinearFilter, Mesh,
  PerspectiveCamera, PlaneGeometry, Points, Quaternion, Scene, ShaderMaterial, Texture, Vector2,
  Vector3, WebGLRenderer,
} from 'three';
import type { IUniform } from 'three';
import type { LoadedAssets } from '../preload';
import { isLightBackdrop } from '../defaults';
import type { PackRevealConfig } from '../types';
import { createFoilMap } from './foilMap';
import { bodySheet, stripSheet, TEAR_V } from './geometry';
import type { Clock, Layout, Params, Stage } from './params';
import * as glsl from './shaders';

const VIEW_H = 10; // world units from top to bottom of the screen
const FOV = 28;
const CAM_Z = VIEW_H / 2 / Math.tan((FOV * Math.PI) / 360);
const RAYS_SIZE = 17;

type Uniforms = Record<string, IUniform>;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function material(vertexShader: string, fragmentShader: string, uniforms: Uniforms, solid = false) {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    premultipliedAlpha: true, // shaders output premultiplied colour; alpha 0 = additive
    depthWrite: solid,
    depthTest: solid,
    side: DoubleSide,
    forceSinglePass: true,
  });
}

function artTexture(img: HTMLImageElement, anisotropy: number): Texture {
  const t = new Texture(img);
  t.premultiplyAlpha = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** The unprinted-looking back panel takes its colour from the artwork's top edge. */
function backColour(img: HTMLImageElement): Color {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Color(0.7, 0.7, 0.72);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight * 0.06, 0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return a < 40 ? new Color(0.7, 0.7, 0.72) : new Color(r / 255, g / 255, b / 255);
}

function seeds(count: number): BufferGeometry {
  const s = new Float32Array(count * 4);
  for (let i = 0; i < s.length; i++) s[i] = Math.random();
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new BufferAttribute(s, 4));
  return g;
}

export class WebGLStage implements Stage {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 1, 60);
  private readonly pack = new Group();
  private readonly strip = new Group();
  private readonly foil: Uniforms;
  private readonly stripFoil: Uniforms;
  private readonly card: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly cardShadow: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly packShadow: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly rays: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly burst: Points<BufferGeometry, ShaderMaterial>;
  private readonly sparkles: Points<BufferGeometry, ShaderMaterial>;
  private readonly textures: Texture[];

  private layout!: Layout;
  private maxDpr: number;
  private readonly shadowStrength: number;
  private slowFrames = 0;
  private lastFrame = 0;
  private readonly onLost: (e: Event) => void;

  // Scratch objects, so rendering allocates nothing per frame
  private readonly v = new Vector3();
  private readonly mouth = new Vector3();
  private readonly q = new Quaternion();
  private readonly qTurn = new Quaternion();
  private readonly e = new Euler();
  private readonly zAxis = new Vector3(0, 0, 1);

  constructor(
    host: HTMLElement,
    assets: LoadedAssets,
    private readonly config: PackRevealConfig,
    onContextLost: () => void,
  ) {
    const weak =
      config.quality === 'low' ||
      (config.quality === 'auto' &&
        (matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4));
    this.maxDpr = config.quality === 'low' ? 1.25 : 2;

    // Throws when WebGL is unavailable; the engine then uses the CSS stage.
    this.renderer = new WebGLRenderer({
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    const canvas = this.renderer.domElement;
    canvas.className = 'pack-reveal__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    this.onLost = (e) => {
      e.preventDefault();
      onContextLost();
    };
    canvas.addEventListener('webglcontextlost', this.onLost);
    this.renderer.setClearColor(0, 0);
    this.camera.position.z = CAM_Z;

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const packetArt = artTexture(assets.packet.el, aniso);
    const revealArt = artTexture(assets.reveal.el, aniso);
    const foilMap = createFoilMap();
    this.textures = [packetArt, revealArt, foilMap];

    const glow = new Color().setStyle(config.glowColor, 'srgb-linear');
    const dust = new Color().setStyle(config.particleColor, 'srgb-linear');

    const light = isLightBackdrop(config);
    const paint = { value: light ? 1 : 0 };
    this.shadowStrength = light ? 0.42 : 1;

    const shared: Uniforms = {
      uArt: { value: packetArt },
      uFoil: { value: foilMap },
      uBackColor: { value: backColour(assets.packet.el) },
      uGlowColor: { value: glow },
      uAspect: { value: 1 },
      uTime: { value: 0 },
      uInflate: { value: 1 },
      uTear: { value: -0.1 },
      uTension: { value: 0 },
      uOpen: { value: 0 },
      uCurl: { value: 3 },
      uInner: { value: 0 },
      uSheen: { value: 1 },
    };
    // Same uniform objects in both, apart from the two that differ
    this.foil = { ...shared, uOpacity: { value: 1 }, uStrip: { value: 0 } };
    this.stripFoil = { ...shared, uOpacity: { value: 1 }, uStrip: { value: 1 } };

    const bodyMat = material(glsl.foilVertex, glsl.foilFragment, this.foil, true);
    const stripMat = material(glsl.foilVertex, glsl.foilFragment, this.stripFoil, true);
    const back = new Mesh(bodySheet(-1), bodyMat);
    const front = new Mesh(bodySheet(1), bodyMat);
    const stripBack = new Mesh(stripSheet(-1), stripMat);
    const stripFront = new Mesh(stripSheet(1), stripMat);
    this.strip.add(stripBack, stripFront);
    this.pack.add(back, front, this.strip);

    const plane = new PlaneGeometry(1, 1);
    const shadow = () =>
      new Mesh(
        plane,
        material(glsl.planeVertex, glsl.shadowFragment, {
          uOpacity: { value: 0 },
          uSoft: { value: 0.16 },
          uHalf: { value: new Vector2(0.3, 0.3) },
        }),
      );
    this.packShadow = shadow();
    this.cardShadow = shadow();
    this.card = new Mesh(
      plane,
      material(
        glsl.planeVertex,
        glsl.cardFragment,
        {
          uArt: { value: revealArt },
          uOpacity: { value: 1 },
          uShine: { value: -0.5 },
          uAspect: { value: 1 },
        },
        true,
      ),
    );
    this.rays = new Mesh(
      plane,
      material(glsl.planeVertex, glsl.raysFragment, {
        uColor: { value: glow },
        uPaint: paint,
        uTime: { value: 0 },
        uRays: { value: 0 },
        uCone: { value: 1 },
        uBurst: { value: 0 },
        uBurstOpacity: { value: 0 },
      }),
    );
    this.rays.scale.setScalar(RAYS_SIZE);

    this.burst = new Points(
      seeds(weak ? 70 : 150),
      material(glsl.burstVertex, glsl.pointFragment, {
        uColor: { value: dust },
        uPaint: paint,
        uLife: { value: 0 },
        uPx: { value: 1 },
        uTime: { value: 0 },
      }),
    );
    this.sparkles = new Points(
      seeds(weak ? 5 : 8),
      material(glsl.sparkleVertex, glsl.pointFragment, {
        uColor: { value: dust },
        uPaint: paint,
        uAmount: { value: 0 },
        uPx: { value: 1 },
        uTime: { value: 0 },
        uArea: { value: new Vector2(1, 1) },
      }),
    );

    // Explicit order: the image is drawn between the back and front panels
    [this.packShadow, back, this.rays, this.cardShadow, this.card, front, stripBack, stripFront,
      this.burst, this.sparkles].forEach((o, i) => {
      o.renderOrder = i;
      o.frustumCulled = false;
    });
    this.scene.add(this.packShadow, this.pack, this.rays, this.cardShadow, this.card, this.burst, this.sparkles);

    // Upload and compile now, so the first frames do not stutter
    this.textures.forEach((t) => this.renderer.initTexture(t));
    this.renderer.compile(this.scene, this.camera);
  }

  resize(layout: Layout): void {
    this.layout = layout;
    this.camera.aspect = layout.width / layout.height;
    this.camera.updateProjectionMatrix();
    this.foil.uAspect.value = layout.packetAspect;
    this.card.material.uniforms.uAspect.value = layout.revealAspect;
    this.applyResolution();
  }

  private applyResolution(): void {
    const { width, height } = this.layout;
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    const px = (height * dpr) / VIEW_H;
    this.burst.material.uniforms.uPx.value = px;
    this.sparkles.material.uniforms.uPx.value = px;
  }

  /** Sustained slow frames: trade resolution for smoothness. */
  private adapt(): void {
    if (this.config.quality !== 'auto') return;
    const now = performance.now();
    const dt = now - this.lastFrame;
    this.lastFrame = now;
    if (dt > 250) return; // the tab was in the background
    this.slowFrames = dt > 24 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    if (this.slowFrames > 45 && dpr > 1) {
      this.maxDpr = Math.max(1, dpr - 0.5);
      this.slowFrames = 0;
      this.applyResolution();
    }
  }

  render(p: Params, clock: Clock): void {
    this.adapt();
    const { layout, pack } = this;
    const { time, float } = clock;
    const unit = VIEW_H / layout.height;
    const packH = layout.packet.h * unit;

    // --- Packet ---
    const s = packH * p.packScale;
    pack.visible = p.packOpacity > 0.002;
    pack.position.set(p.packX, p.packY + float.y * p.idle, p.packZ);
    pack.rotation.set(
      p.packRx + float.rx * p.idle,
      p.packRy + float.ry * p.idle,
      p.packRz + float.rz * p.idle,
    );
    pack.scale.set(s, s * p.packStretch, s);
    pack.updateMatrixWorld(true);

    const f = this.foil;
    f.uTime.value = time;
    f.uInflate.value = p.inflate;
    f.uTear.value = p.tear;
    f.uTension.value = p.tension;
    f.uOpen.value = p.open;
    f.uCurl.value = p.curl;
    f.uInner.value = p.innerGlow;
    f.uOpacity.value = p.packOpacity;

    this.strip.visible = p.stripOpacity > 0.002;
    this.strip.position.set(p.stripX, p.stripY, p.stripZ);
    this.strip.rotation.set(p.stripRx, 0, p.stripRz);
    this.stripFoil.uOpacity.value = p.packOpacity * p.stripOpacity;

    // Falls away from the light; softer and fainter as the packet floats higher
    const lift = float.y * p.idle;
    const ps = this.packShadow;
    ps.visible = pack.visible;
    ps.position.set(pack.position.x + 0.12, pack.position.y - 0.42 - lift * 1.3, -1.2);
    ps.rotation.z = pack.rotation.z;
    ps.scale.set(s * layout.packetAspect * 1.75, s * 1.55, 1);
    ps.material.uniforms.uSoft.value = 0.15 + lift * 0.12;
    ps.material.uniforms.uOpacity.value = (0.62 - lift * 0.5) * p.packOpacity * this.shadowStrength;

    // --- Promotional image: rides in the packet's frame, then flies free ---
    const sideways = layout.revealAspect > 1.15; // wide artwork travels standing on end
    const ra = layout.revealAspect;
    const upW = sideways ? 1 / ra : ra; // width for a height of 1 while inside
    const inH = Math.min(0.8, (layout.packetAspect * 0.76) / upW);
    const lip = TEAR_V - 0.5;
    const localY = lerp(lip - 0.035 - inH / 2, lip + inH / 2 + 0.01, p.cardOut);
    const card = this.card;
    card.visible = p.cardVisible > 0.5 && p.cardOpacity > 0.002;
    this.v.set(0, localY, 0).applyMatrix4(pack.matrixWorld);
    const bob = p.cardFloat * this.config.idleIntensity;
    card.position.set(
      lerp(this.v.x, 0, p.cardFree),
      lerp(this.v.y, 0, p.cardFree) + p.cardY + bob * 0.05 * Math.sin(time * 1.1),
      lerp(this.v.z, 0, p.cardFree),
    );
    this.e.set(
      p.cardRx + bob * 0.018 * Math.sin(time * 0.8),
      p.cardRy + bob * 0.035 * Math.sin(time * 0.65),
      0,
    );
    card.quaternion.copy(pack.quaternion).slerp(this.q.setFromEuler(this.e), p.cardFree);
    if (sideways) {
      this.qTurn.setFromAxisAngle(this.zAxis, (Math.PI / 2) * (1 - p.cardTurn));
      card.quaternion.multiply(this.qTurn);
    }
    const hIn = (sideways ? inH / ra : inH) * s;
    const h = lerp(hIn, layout.reveal.h * unit, p.cardFree) * p.cardScale;
    card.scale.set(h * ra, h, 1);
    card.material.uniforms.uOpacity.value = p.cardOpacity;
    card.material.uniforms.uShine.value = p.shine;

    const cs = this.cardShadow;
    cs.visible = card.visible && p.cardFree > 0.01;
    cs.position.set(card.position.x, card.position.y - 0.28, card.position.z - 0.5);
    cs.quaternion.copy(card.quaternion);
    // A constant-width margin around any aspect ratio
    const m = 1.1;
    cs.scale.set(card.scale.x + m, card.scale.y + m, 1);
    cs.material.uniforms.uHalf.value.set(
      (0.5 * card.scale.x) / (card.scale.x + m),
      (0.5 * card.scale.y) / (card.scale.y + m),
    );
    cs.material.uniforms.uSoft.value = 0.09;
    cs.material.uniforms.uOpacity.value = 0.5 * p.cardFree * p.cardOpacity * this.shadowStrength;

    // --- Light ---
    this.mouth.set(0, lip, 0).applyMatrix4(pack.matrixWorld);
    const rays = this.rays;
    rays.visible = p.rays > 0.002 || p.burstOpacity > 0.002;
    rays.position.set(
      lerp(this.mouth.x, 0, p.raysFree),
      lerp(this.mouth.y, 0, p.raysFree),
      lerp(this.mouth.z, 0, p.raysFree),
    );
    const ru = rays.material.uniforms;
    ru.uTime.value = time;
    ru.uRays.value = p.rays;
    ru.uCone.value = p.raysCone;
    ru.uBurst.value = p.burst;
    ru.uBurstOpacity.value = p.burstOpacity;

    this.burst.visible = p.particles > 0 && p.particles < 1;
    if (this.burst.visible) {
      this.burst.position.copy(this.mouth);
      if (p.packY < -3.4) this.burst.position.y = -3.4 + lip * packH;
      this.burst.material.uniforms.uLife.value = p.particles;
      this.burst.material.uniforms.uTime.value = time;
    }
    this.sparkles.visible = p.idle > 0.01;
    if (this.sparkles.visible) {
      const su = this.sparkles.material.uniforms;
      this.sparkles.position.copy(pack.position);
      su.uArea.value.set(packH * layout.packetAspect * 1.25, packH * 1.05);
      su.uAmount.value = p.idle * p.packOpacity;
      su.uTime.value = time;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onLost);
    this.scene.traverse((o) => {
      if (o instanceof Mesh || o instanceof Points) {
        o.geometry.dispose();
        (o.material as ShaderMaterial).dispose();
      }
    });
    this.textures.forEach((t) => t.dispose());
    this.renderer.dispose();
    // Browsers cap live contexts, so free this one now (unless it is already gone)
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss();
    canvas.remove();
  }
}
