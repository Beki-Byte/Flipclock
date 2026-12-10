// Study sounds: several loops at once, one volume each, seamless.
//
// Built-in sounds come from public/sounds (loaded only when switched on,
// then cached for offline use), brown noise is generated, own files are
// kept in IndexedDB. Every buffer is turned into a seamless loop: the end
// is cross-faded into the beginning, so there is never a gap or a click.
import { asset } from '../lib/paths';
import { audio } from './engine';

export interface SoundDef {
  id: string;
  name: string;
  emoji: string;
  kind: 'file' | 'noise' | 'custom';
  file?: string;
  credit?: string;
  source?: string;
}

interface Mix {
  master: number;
  items: Record<string, { on: boolean; vol: number }>;
}

const MIX_KEY = 'flipclock.mix.v1';
const MAX_CUSTOM_SECONDS = 90; // own files: the first 90 s are looped (memory on phones)

let sounds: SoundDef[] = [];
let mix: Mix = loadMix();
const buffers = new Map<string, AudioBuffer>();
const loading = new Map<string, Promise<AudioBuffer | null>>();
const playing = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();
let out: GainNode | null = null;
const listeners = new Set<() => void>();
const state = new Map<string, 'loading' | 'error'>();

function loadMix(): Mix {
  try {
    const raw = localStorage.getItem(MIX_KEY);
    if (raw) return { master: 0.8, items: {}, ...(JSON.parse(raw) as Partial<Mix>) };
  } catch {
    // ignore
  }
  return { master: 0.8, items: {} };
}

function saveMix(): void {
  try {
    localStorage.setItem(MIX_KEY, JSON.stringify(mix));
  } catch {
    // storage disabled
  }
}

function emit(): void {
  listeners.forEach((fn) => fn());
}

export function onAmbience(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function listSounds(): readonly SoundDef[] {
  return sounds;
}

export function soundState(id: string): { on: boolean; vol: number; status?: 'loading' | 'error' } {
  const it = mix.items[id] ?? { on: false, vol: 0.6 };
  return { ...it, status: state.get(id) };
}

export function masterVolume(): number {
  return mix.master;
}

export function anyPlaying(): boolean {
  return Object.values(mix.items).some((i) => i.on);
}

// ---------- seamless loops ----------

/** Cross-fade the end into the beginning; skip a few ms of MP3 padding at both ends. */
export function makeLoop(ctx: BaseAudioContext, buf: AudioBuffer, maxSeconds = Infinity): AudioBuffer {
  const sr = buf.sampleRate;
  const trim = Math.min(Math.floor(0.05 * sr), Math.floor(buf.length / 10));
  const len = Math.min(buf.length - 2 * trim, Math.floor(maxSeconds * sr));
  const x = Math.min(Math.floor(1.5 * sr), Math.floor(len / 3));
  const outLen = len - x;
  const res = ctx.createBuffer(buf.numberOfChannels, outLen, sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c).subarray(trim, trim + len);
    const dst = res.getChannelData(c);
    dst.set(src.subarray(0, outLen));
    for (let i = 0; i < x; i++) {
      const t = i / x;
      dst[i] = src[i] * Math.sin((t * Math.PI) / 2) + src[outLen + i] * Math.cos((t * Math.PI) / 2);
    }
  }
  return res;
}

/** Brown noise: deep, even rumble, good for focus. */
function brownNoise(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = sr * 12;
  const buf = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let last = 0;
    let peak = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last;
      peak = Math.max(peak, Math.abs(last));
    }
    for (let i = 0; i < len; i++) d[i] = (d[i] / peak) * 0.5;
  }
  return makeLoop(ctx, buf);
}

async function getBuffer(def: SoundDef): Promise<AudioBuffer | null> {
  const ready = buffers.get(def.id);
  if (ready) return ready;
  const running = loading.get(def.id);
  if (running) return running;
  const a = audio();
  if (!a) return null;
  const p = (async () => {
    state.set(def.id, 'loading');
    emit();
    try {
      let buf: AudioBuffer;
      if (def.kind === 'noise') buf = brownNoise(a.ctx);
      else {
        const data =
          def.kind === 'custom' ? await (await getCustomBlob(def.id))!.arrayBuffer() : await (await fetch(asset(`sounds/${def.file}`))).arrayBuffer();
        const decoded = await a.ctx.decodeAudioData(data);
        buf = makeLoop(a.ctx, decoded, def.kind === 'custom' ? MAX_CUSTOM_SECONDS : Infinity);
      }
      buffers.set(def.id, buf);
      state.delete(def.id);
      return buf;
    } catch {
      state.set(def.id, 'error');
      return null;
    } finally {
      loading.delete(def.id);
      emit();
    }
  })();
  loading.set(def.id, p);
  return p;
}

// ---------- playback ----------

const curve = (v: number) => v * v; // feels linear to the ear

function output(): GainNode | null {
  const a = audio();
  if (!a) return null;
  if (!out) {
    out = a.ctx.createGain();
    out.gain.value = curve(mix.master);
    out.connect(a.ctx.destination);
  }
  return out;
}

async function start(id: string): Promise<void> {
  const def = sounds.find((s) => s.id === id);
  const o = output();
  if (!def || !o || playing.has(id)) return;
  const buf = await getBuffer(def);
  const a = audio();
  if (!buf || !a || !mix.items[id]?.on || playing.has(id)) return;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const gain = a.ctx.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(curve(mix.items[id].vol), a.ctx.currentTime, 0.35); // soft fade in
  src.connect(gain).connect(o);
  // random start point, so two sessions never sound exactly the same
  src.start(0, Math.random() * buf.duration);
  playing.set(id, { src, gain });
}

function stop(id: string): void {
  const p = playing.get(id);
  const a = audio();
  if (!p || !a) return;
  playing.delete(id);
  p.gain.gain.setTargetAtTime(0, a.ctx.currentTime, 0.25); // soft fade out
  p.src.stop(a.ctx.currentTime + 1.5);
}

export function toggleSound(id: string): void {
  const it = mix.items[id] ?? { on: false, vol: 0.6 };
  mix.items[id] = { ...it, on: !it.on };
  saveMix();
  if (mix.items[id].on) void start(id);
  else stop(id);
  emit();
}

export function setSoundVolume(id: string, vol: number): void {
  const it = mix.items[id] ?? { on: false, vol };
  mix.items[id] = { ...it, vol };
  saveMix();
  const p = playing.get(id);
  const a = audio();
  if (p && a) p.gain.gain.setTargetAtTime(curve(vol), a.ctx.currentTime, 0.08);
  // no emit(): re-drawing the tiles while dragging would make the slider lose the finger
}

export function setMasterVolume(v: number): void {
  mix.master = v;
  saveMix();
  const a = audio();
  if (out && a) out.gain.setTargetAtTime(curve(v), a.ctx.currentTime, 0.08);
}

/** for tests: how many sounds are really playing right now */
export function playingCount(): number {
  return playing.size;
}

export function allOff(): void {
  for (const id of Object.keys(mix.items)) {
    mix.items[id].on = false;
    stop(id);
  }
  saveMix();
  emit();
}

// ---------- own files (IndexedDB) ----------

interface CustomRow {
  id: string;
  name: string;
  blob: Blob;
  added: number;
}

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('flipclock', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('sounds', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction('sounds', mode).objectStore('sounds'));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getCustomBlob(id: string): Promise<Blob | undefined> {
  return (await tx<CustomRow | undefined>('readonly', (s) => s.get(id)))?.blob;
}

async function loadCustom(): Promise<SoundDef[]> {
  try {
    const rows = await tx<CustomRow[]>('readonly', (s) => s.getAll());
    return rows.sort((a, b) => a.added - b.added).map((r) => ({ id: r.id, name: r.name, emoji: '🎵', kind: 'custom' as const }));
  } catch {
    return [];
  }
}

export async function addCustomFiles(files: FileList | File[]): Promise<number> {
  let n = 0;
  for (const f of Array.from(files)) {
    if (!f.type.startsWith('audio/') && !/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i.test(f.name)) continue;
    const row: CustomRow = { id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: f.name.replace(/\.[^.]+$/, ''), blob: f, added: Date.now() };
    await tx('readwrite', (s) => s.put(row));
    n++;
  }
  await refreshList();
  return n;
}

export async function renameCustom(id: string, name: string): Promise<void> {
  const row = await tx<CustomRow | undefined>('readonly', (s) => s.get(id));
  if (!row) return;
  await tx('readwrite', (s) => s.put({ ...row, name }));
  await refreshList();
}

export async function removeCustom(id: string): Promise<void> {
  stop(id);
  delete mix.items[id];
  saveMix();
  buffers.delete(id);
  await tx('readwrite', (s) => s.delete(id));
  await refreshList();
}

// ---------- start-up ----------

async function refreshList(): Promise<void> {
  let builtIn: SoundDef[] = [];
  try {
    const res = await fetch(asset('sounds/sounds.json'));
    const data = (await res.json()) as { id: string; name: string; emoji: string; file: string; credit: string; source: string }[];
    builtIn = data.map((d) => ({ ...d, kind: 'file' as const }));
  } catch {
    // offline and never loaded: only noise + own files
  }
  sounds = [...builtIn, { id: 'brown', name: 'Braunes Rauschen', emoji: '🟤', kind: 'noise' }, ...(await loadCustom())];
  emit();
}

export async function initAmbience(): Promise<void> {
  await refreshList();
  // the mix from last time continues with the first tap (browsers need a gesture for sound)
  if (anyPlaying()) {
    const resume = () => {
      for (const [id, it] of Object.entries(mix.items)) if (it.on) void start(id);
    };
    window.addEventListener('pointerdown', () => setTimeout(resume, 0), { once: true });
    window.addEventListener('keydown', () => setTimeout(resume, 0), { once: true });
  }
}
