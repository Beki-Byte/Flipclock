// The 3D globe: day side (Blue Marble), night side with city lights,
// soft terminator, sun glint on the oceans, atmosphere, country borders,
// highlighted country, markers for the favourite cities.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { asset } from '../lib/paths';
import { latLonToXYZ, subsolarPoint, xyzToLatLon } from './sun';
import type { Country } from './countries';

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 p = modelMatrix * vec4(position, 1.0);
    vPosW = p.xyz;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D dayTex;
  uniform sampler2D nightTex;
  uniform sampler2D waterTex;
  uniform sampler2D hiTex;
  uniform vec3 sunDir;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 n = normalize(vNormalW);
    float d = dot(n, sunDir);
    // soft day/night border (about 10 degrees wide)
    float dayAmt = smoothstep(-0.1, 0.16, d);
    vec3 day = texture2D(dayTex, vUv).rgb;
    day *= 0.35 + 0.85 * clamp(d + 0.15, 0.0, 1.0);
    vec3 nightRaw = texture2D(nightTex, vUv).rgb;
    float lum = dot(nightRaw, vec3(0.299, 0.587, 0.114));
    vec3 lights = smoothstep(0.1, 0.6, lum) * vec3(1.0, 0.8, 0.5) * 2.6;
    vec3 night = nightRaw * 0.45 + lights;
    vec3 col = mix(night, day, dayAmt);
    // a hint of sunset colour along the border
    col += vec3(1.0, 0.45, 0.2) * exp(-pow(d / 0.05, 2.0)) * 0.02;
    // sun glint on water
    float water = texture2D(waterTex, vUv).r;
    vec3 v = normalize(cameraPosition - vPosW);
    vec3 h = normalize(sunDir + v);
    col += vec3(1.0, 0.96, 0.88) * pow(max(dot(n, h), 0.0), 320.0) * water * dayAmt * 0.35;
    // highlighted / selected country
    vec4 hi = texture2D(hiTex, vUv);
    col = mix(col, hi.rgb, hi.a);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const atmoVertex = /* glsl */ `
  varying vec3 vN;
  varying vec3 vPosW;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 p = modelMatrix * vec4(position, 1.0);
    vPosW = p.xyz;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`;
const atmoFragment = /* glsl */ `
  uniform vec3 sunDir;
  varying vec3 vN;
  varying vec3 vPosW;
  void main() {
    vec3 v = normalize(cameraPosition - vPosW);
    float rim = pow(1.0 - abs(dot(normalize(vN), v)), 2.6);
    float lit = smoothstep(-0.35, 0.4, dot(normalize(vN), sunDir));
    vec3 c = mix(vec3(0.1, 0.18, 0.4), vec3(0.35, 0.62, 1.0), lit);
    gl_FragColor = vec4(c, rim * (0.25 + 0.75 * lit));
  }
`;

export interface Marker {
  id: string;
  lat: number;
  lon: number;
  label: string;
  home?: boolean;
}

export class Globe {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private earth: THREE.Mesh;
  private material: THREE.ShaderMaterial;
  private atmo: THREE.ShaderMaterial;
  private hiCanvas = document.createElement('canvas');
  private hiTex: THREE.CanvasTexture;
  private borders: THREE.LineSegments | null = null;
  private markerGroup = new THREE.Group();
  private markers: (Marker & { mesh: THREE.Mesh; el: HTMLElement })[] = [];
  private labels: HTMLElement;
  private raf = 0;
  private lastSun = 0;
  private ro: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  private hovered: Country | null = null;
  private selected: Country | null = null;

  /** fires with the country under a tap / click (null = ocean) */
  onPick: (lat: number, lon: number) => void = () => undefined;
  onHover: (lat: number, lon: number) => void = () => undefined;

  constructor(private host: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'globe-canvas';
    host.append(this.canvas);
    this.labels = document.createElement('div');
    this.labels.className = 'globe-labels';
    host.append(this.labels);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.camera.position.set(0, 0, 3.2);

    const loader = new THREE.TextureLoader();
    const load = (f: string, srgb = true) => {
      const t = loader.load(asset(`world/${f}`), () => this.render());
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      return t;
    };
    this.hiCanvas.width = 2048;
    this.hiCanvas.height = 1024;
    this.hiTex = new THREE.CanvasTexture(this.hiCanvas);
    this.hiTex.colorSpace = THREE.SRGBColorSpace;

    this.material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        dayTex: { value: load('earth-day.jpg') },
        nightTex: { value: load('earth-night.jpg') },
        waterTex: { value: load('earth-water.png', false) },
        hiTex: { value: this.hiTex },
        sunDir: { value: new THREE.Vector3(1, 0, 0) },
      },
    });
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), this.material);
    this.scene.add(this.earth);

    this.atmo = new THREE.ShaderMaterial({
      vertexShader: atmoVertex,
      fragmentShader: atmoFragment,
      uniforms: { sunDir: this.material.uniforms.sunDir },
      transparent: true,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.06, 64, 32), this.atmo);
    this.scene.add(atmo);
    this.scene.add(this.markerGroup);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.35;
    this.controls.maxDistance = 6;
    this.controls.rotateSpeed = 0.5;
    this.controls.zoomSpeed = 0.8;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.25;
    this.controls.addEventListener('start', () => (this.controls.autoRotate = false));

    this.updateSun();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.bindPointer();
    this.loop();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      mats.forEach((mat) => {
        Object.values((mat as THREE.ShaderMaterial).uniforms ?? {}).forEach((u) => (u.value as THREE.Texture)?.dispose?.());
        mat.dispose();
      });
    });
    this.renderer.dispose();
  }

  /** turn the globe so that lat/lon faces the viewer */
  lookAt(lat: number, lon: number, distance = this.camera.position.length()): void {
    const [x, y, z] = latLonToXYZ(lat, lon);
    this.camera.position.set(x * distance, y * distance, z * distance);
    this.camera.lookAt(0, 0, 0);
    this.controls.update();
  }

  setBorders(list: Country[]): void {
    const pts: number[] = [];
    const r = 1.0015;
    for (const c of list) {
      for (const poly of c.p) {
        for (const ring of poly) {
          for (let i = 1; i < ring.length; i++) {
            const [lon0, lat0] = ring[i - 1];
            const [lon1, lat1] = ring[i];
            if (Math.abs(lon1 - lon0) > 180) continue; // cut at the date line
            const a = latLonToXYZ(lat0, lon0);
            const b = latLonToXYZ(lat1, lon1);
            pts.push(a[0] * r, a[1] * r, a[2] * r, b[0] * r, b[1] * r, b[2] * r);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.borders = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false }));
    this.scene.add(this.borders);
  }

  /** highlight (hover) and selection, painted into an overlay texture */
  setHighlight(hovered: Country | null, selected: Country | null): void {
    if (hovered === this.hovered && selected === this.selected) return;
    this.hovered = hovered;
    this.selected = selected;
    const ctx = this.hiCanvas.getContext('2d')!;
    const W = this.hiCanvas.width;
    const H = this.hiCanvas.height;
    ctx.clearRect(0, 0, W, H);
    const paint = (c: Country, fill: string, stroke: string) => {
      ctx.beginPath();
      for (const poly of c.p) {
        for (const ring of poly) {
          // unwrap rings that cross the date line, draw them three times shifted
          let prev = ring[0][0];
          let off = 0;
          const pts = ring.map(([lon, lat]) => {
            if (lon - prev > 180) off -= 360;
            else if (prev - lon > 180) off += 360;
            prev = lon;
            return [((lon + off + 180) / 360) * W, ((90 - lat) / 180) * H];
          });
          for (const shift of [-W, 0, W]) {
            pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + shift, y) : ctx.moveTo(x + shift, y)));
            ctx.closePath();
          }
        }
      }
      ctx.fillStyle = fill;
      ctx.fill('evenodd');
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    };
    if (hovered && hovered !== selected) paint(hovered, 'rgba(255,214,90,0.22)', 'rgba(255,214,90,0.7)');
    if (selected) paint(selected, 'rgba(255,200,40,0.42)', 'rgba(255,220,90,0.95)');
    this.hiTex.needsUpdate = true;
  }

  setMarkers(list: Marker[]): void {
    this.markers.forEach((m) => {
      this.markerGroup.remove(m.mesh);
      m.mesh.geometry.dispose();
      m.el.remove();
    });
    this.markers = list.map((m) => {
      const [x, y, z] = latLonToXYZ(m.lat, m.lon);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(m.home ? 0.012 : 0.009, 12, 8),
        new THREE.MeshBasicMaterial({ color: m.home ? 0x3fe07a : 0xf7c82a }),
      );
      mesh.position.set(x * 1.003, y * 1.003, z * 1.003);
      this.markerGroup.add(mesh);
      const el = document.createElement('div');
      el.className = 'globe-label' + (m.home ? ' home' : '');
      el.textContent = m.label;
      this.labels.append(el);
      return { ...m, mesh, el };
    });
  }

  private resize(): void {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the whole globe visible on narrow (portrait) screens
    this.camera.fov = w < h ? 2 * Math.atan(Math.tan((40 * Math.PI) / 360) / (w / h)) * (180 / Math.PI) : 40;
    this.camera.fov = Math.min(this.camera.fov, 75);
    this.camera.updateProjectionMatrix();
    this.render();
  }

  private updateSun(): void {
    const s = subsolarPoint(new Date());
    const [x, y, z] = latLonToXYZ(s.lat, s.lon);
    (this.material.uniforms.sunDir.value as THREE.Vector3).set(x, y, z).normalize();
    this.lastSun = Date.now();
  }

  private pick(clientX: number, clientY: number): { lat: number; lon: number } | null {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObject(this.earth, false)[0];
    if (!hit) return null;
    return xyzToLatLon(hit.point.x, hit.point.y, hit.point.z);
  }

  private bindPointer(): void {
    let down: { x: number; y: number; t: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 500;
      down = null;
      if (moved > 6 || !quick) return; // that was a drag, not a tap
      const p = this.pick(e.clientX, e.clientY);
      if (p) this.onPick(p.lat, p.lon);
    });
    let pending = false;
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || pending || e.buttons) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        const p = this.pick(e.clientX, e.clientY);
        if (p) this.onHover(p.lat, p.lon);
        else this.onHover(NaN, NaN);
      });
    });
    this.canvas.addEventListener('pointerleave', () => this.onHover(NaN, NaN));
  }

  private placeLabels(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const camDir = this.camera.position.clone().normalize();
    const v = new THREE.Vector3();
    for (const m of this.markers) {
      v.copy(m.mesh.position);
      const facing = v.clone().normalize().dot(camDir);
      v.project(this.camera);
      const visible = facing > 0.15 && v.z < 1;
      m.el.style.opacity = visible ? String(Math.min(1, (facing - 0.15) * 4)) : '0';
      m.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
    }
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden) return;
    if (Date.now() - this.lastSun > 30_000) this.updateSun();
    // turning slower when zoomed in
    this.controls.rotateSpeed = 0.15 + 0.35 * ((this.camera.position.length() - 1.35) / 4.65);
    this.controls.update();
    this.placeLabels();
    this.render();
  };
}
