import * as THREE from 'three';
import { createShaderUniforms } from './shaders.js';
import { LookSystem } from './look.js';
import { PhysicsWorld } from './physics.js';
import { loadCarLibrary } from './cars.js';
import { CityBuilder } from './builder.js';
import { SignalsSystem } from './signals.js';
import { StreetLife } from './life.js';
import { Crowd } from './peds.js';
import { PlayerController } from './player.js';
import { PlayerCar } from './car.js';
import { CourierBike } from './bike.js';
import { NavSystem } from './nav.js';
import { DialogueSystem } from './dialogue.js';
import { DeliverySystem } from './delivery.js';
import { StoryDirector } from './story.js';
import { RouteGuide } from './guide.js';
import { AudioSystem } from './audio.js';
import { RadioPlayer } from './radio.js';
import { HudSystem } from './hud.js';
import { SegmentLayouts } from './layouts.js';
import { FX_CFG } from './config.js';
import { patchHeightFog, installHdri, installFx } from './fx.js';
import { EdgeDressing } from './edges.js';
import { installTouch } from './touch.js';

const params = new URLSearchParams(window.location.search);
const FRESH_SAVE = params.get('new') === '1';
const FREE_DRIVE = params.get('drive') === '1';
const AUTO_START = params.get('autostart') === '1';
const LITE = params.get('lite') === '1';   // phones: set by index.html (?mobile=0 for the full look)
const FIXED_DT = 1 / 60;

// Screenshot harness (?cam=a|b|c|e|f|h|i): fixed camera, no HUD / story, seeded Math.random. See orchestration/QUALITY_GATES.md.
const CAM = params.get('cam');
if (CAM) {
  let seed = 0x5eed1234;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.__CHUY__ = { ready: false, cam: CAM };
  const st = document.createElement('style');
  st.textContent = 'body > :not(canvas):not(script){display:none !important}';
  document.head.appendChild(st);
}

const loadEl = document.getElementById('loading');
const loadText = document.getElementById('loading-text');
const loadFill = document.getElementById('loading-fill');
const welcomeEl = document.getElementById('welcome');

function progress(p, msg) {
  loadFill.style.width = `${Math.round(p * 100)}%`;
  if (msg) loadText.textContent = msg;
}

async function boot() {
  patchHeightFog();   // ?fx=1: before any material compiles
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  // Near=0.5, Far=12000 gives 17x better depth-buffer precision (kills Z-fighting flicker!)
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 12000);
  const shared = createShaderUniforms();

  const look = new LookSystem(renderer, scene, camera, shared);
  if (LITE) look.setQuality(false);   // no GTAO / CAS, lower pixel ratio, tighter shadow box
  const fxReady = installFx(look);   // ?fx=1: N8AO + grain (src/fx.js)
  const physics = new PhysicsWorld();
  const audio = new AudioSystem();
  const radio = new RadioPlayer();

  progress(0.06, 'Загружаем данные проспекта Чуй (OSM)…');
  const [data, carLib] = await Promise.all([
    fetch('/assets/chuy/chuy_block.json').then((r) => r.json()),
    loadCarLibrary(undefined, shared),
    audio.initManifest(),
    radio.init(),
    look.loadSkies().then(() => installHdri(look)).catch((e) => console.warn('Sky load fallback', e)),
  ]);

  const streetPts = data.street_pts || [];
  const nearestStreet = (x, z) => {
    let best = '', bd = 2600;
    for (let i = 0; i < streetPts.length; i++) {
      const p = streetPts[i];
      const dd = (p[0] - x) ** 2 + (p[1] - z) ** 2;
      if (dd < bd) { bd = dd; best = p[2]; }
    }
    return best;
  };

  const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 8);
  const builder = new CityBuilder(scene, physics, shared, carLib, maxAniso, renderer);
  await builder.build(data, progress);
  await fxReady;
  if (params.get('layouts') !== '0') await new SegmentLayouts(scene, physics, builder).setup(data); // T-034 street layouts (?layouts=0 = before)
  if (params.get('edges') !== '0') await new EdgeDressing(scene, physics).setup(); // S5 edge props from ready assets (?edges=0 = before)

  progress(0.88, 'Запускаем светофоры, велосипед, Camry и трафик…');
  const signals = new SignalsSystem(scene, physics);
  signals.setup(data);

  const player = new PlayerController(scene, camera, physics);
  const car = new PlayerCar(scene, physics, shared);
  const bike = new CourierBike(scene, physics, shared);
  const initialSkin = params.get('skin') || (() => { try { return localStorage.getItem('bishkek_skin_v2') || 'rb_male_17'; } catch { return 'rb_male_17'; } })();
  await Promise.all([player.setup(data.spawn, initialSkin), car.setup(data.spawn)]);
  bike.setup(data.spawn);
  player.attachCar(car);
  player.attachBike(bike);

  const life = new StreetLife(scene, shared, carLib, signals);
  // pedestrians live in peds.js (T-036); life.js keeps the traffic and hands over only the sidewalk graph
  // ?oldpeds=1 keeps the 70 peds of life.js for A/B measurements
  const OLD_PEDS = params.get('oldpeds') === '1';
  await life.setup(OLD_PEDS ? data : { ...data, ped_paths: [] }, player, car);
  const crowd = new Crowd(scene, camera, shared, physics);
  crowd.life = life;   // walkers wait for and step round the traffic
  if (!OLD_PEDS) await crowd.setup(data, 'summer');
  const lifeResolve = life.resolveDynamic.bind(life);
  life.resolveDynamic = (x, z, r, vx = 0, vz = 0, isVehicle = false) => {
    const res = lifeResolve(x, z, r, vx, vz, isVehicle);
    return isVehicle ? crowd.react(res, x, z, r, vx, vz) : res;
  };

  const nav = new NavSystem();
  nav.setup(data, physics);

  const dialogue = new DialogueSystem();
  await dialogue.load('/story/ru/script.txt');
  dialogue.onLineStarted((line) => radio.setDucked(line.ch === 'call' || line.ch === 'voice'));
  dialogue.onLineEnded(() => radio.setDucked(false));

  const delivery = new DeliverySystem(scene, physics, nav, shared);
  await delivery.setup(data, player, FRESH_SAVE);
  car.setLife(life);
  bike.setLife(life);
  car.onImpact((imp) => { delivery.notifyImpact(imp); player.addShake(Math.min(0.42, imp * 0.032)); });
  bike.onImpact((imp) => { delivery.notifyImpact(imp); player.addShake(Math.min(0.35, imp * 0.038)); });

  const guide = new RouteGuide(scene, physics, nav, delivery, player, dialogue, nearestStreet);
  const story = new StoryDirector();
  const hud = new HudSystem();

  let wetness = 0.15;
  let snow = 0.0;
  let smog = 0.0;
  let season = 'summer';
  let weather = 'clear';
  const applyEvening = (on) => {
    look.apply(on);
    builder.setNight(on ? 1.0 : 0.0);
    car.setEveningMode(on);
    audio.setEvening(on);
    syncEnvUi();
  };
  const applyWetness = (w) => {
    wetness = w;
    look.setWetness(w);
    builder.setWetness(w);
    car.wet = w;
  };
  const applySnow = (s) => {
    snow = s;
    shared.uSnow.value = s;
    look.setSnow(s);
    car.snow = s;
    bike.snow = s;
  };
  const applySmog = (s) => {
    smog = s;
    shared.uSmog.value = s;
    look.setSmog(s);
  };
  const syncEnvUi = () => {
    const sLbl = { summer: '☀️ Лето', autumn: '🍂 Осень', winter: '❄️ Зима' }[season] || '☀️ Лето';
    const wLbl = { clear: 'Ясно', rain: 'Дождь', smog: 'Смог' }[weather] || 'Ясно';
    const tLbl = look.evening ? ' · Вечер' : '';
    const btn = document.getElementById('env-btn');
    if (btn) btn.textContent = `${sLbl} · ${wLbl}${tLbl}`;
    document.querySelectorAll('#env-pop .env-row').forEach((row) => {
      const grp = row.dataset.group;
      const cur = grp === 'season' ? season : (grp === 'weather' ? weather : (grp === 'skin' ? player.skinId : (look.evening ? 'evening' : 'day')));
      row.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.val === cur));
    });
  };
  const applySeason = (s) => {
    season = s;
    look.setSeason(s);
    crowd.setSeason(s);
    applySnow(s === 'winter' ? 0.92 : 0.0);
    if (s === 'winter' && weather === 'rain') { weather = 'clear'; applyWetness(0.28); }
    else if (weather === 'clear') applyWetness(s === 'autumn' ? 0.28 : 0.12);
    syncEnvUi();
  };
  const applyWeather = (w) => {
    weather = w;
    if (w === 'rain') { applyWetness(0.85); applySmog(0.0); audio.setRain(true); if (season === 'winter') { season = 'autumn'; look.setSeason('autumn'); applySnow(0.0); } }
    else if (w === 'smog') { applySmog(0.95); applyWetness(0.18); audio.setRain(false); }
    else { applySmog(0.0); audio.setRain(false); applyWetness(season === 'autumn' ? 0.28 : 0.12); }
    syncEnvUi();
  };

  document.getElementById('env-btn')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    document.getElementById('env-pop')?.classList.toggle('hidden');
  });
  document.getElementById('env-pop')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const b = ev.target.closest('button[data-val]');
    if (!b) return;
    const grp = b.parentElement?.dataset.group;
    if (grp === 'season') applySeason(b.dataset.val);
    else if (grp === 'weather') applyWeather(b.dataset.val);
    else if (grp === 'time') applyEvening(b.dataset.val === 'evening');
    else if (grp === 'skin') {
      player.setSkin(b.dataset.val).then(() => syncEnvUi());
    }
  });

  applyEvening(false);
  applySeason('summer');
  applyWeather('clear');

  const sp = data.spawn;
  const SHOTS = {
    spawn: [[sp.x - 5.5, 2.8, sp.z - 6.0], [sp.x + 2.2, 1.05, sp.z + 0.5]],
    chuy_east: [[160, 2.9, 42], [295, 2.6, 48]],
    telecom: [[705, 4.0, 81], [748, 17.5, 124]],
    ala_too: [[12, 4.8, 165], [12, 14, -45]],
    cinema: [[332, 3.2, 60], [328, 5.8, 22]],
    tsum: [[868, 5.0, 78], [892, 15.0, 22]],
    aerial: [[196, 175, 220], [196, 0, 44]],
  };
  const SHOT_KEYS = {
    Digit1: ['spawn', 'Спавн (Нурик · велик · Camry)'],
    Digit2: ['chuy_east', 'Проспект Чуй (восток)'],
    Digit3: ['telecom', 'Кыргызтелеком · Куранты'],
    Digit4: ['ala_too', 'Площадь Ала-Тоо'],
    Digit5: ['cinema', 'Кинотеатр «Ала-Тоо»'],
    Digit6: ['tsum', 'ЦУМ «Айчурек»'],
  };

  const applyShot = (id) => {
    const s = SHOTS[id] || SHOTS.chuy_east;
    player.lockCamera(s[0], s[1]);
    look.update(0.016, { x: s[0][0], z: s[0][2] });
    builder.updateNightLights({ x: s[0][0], z: s[0][2] });
    builder.updateLod(camera.position);
    look.render();
    return s;
  };

  // Make Camry XV70 right beside Nurik immediately accessible — zero story lock!
  // Also supports ?drive=1 (or clicking "Свободная езда") to spawn straight inside Camry with zero story/calls.
  const startGame = async (freeDrive) => {
    welcomeEl.classList.add('hidden');
    hud.show();
    story.setup(nav, delivery, dialogue, player, FRESH_SAVE, freeDrive);
    hud.setup(data, { delivery, story, guide, player, car, bike, dialogue, nearestStreet, look });
    // the courier starts sitting on the moped (founder, cycle 1); free drive still starts in the Camry
    if (freeDrive) player.enterCar();
    else player.enterBike();
    await audio.unlock({ camera, player, car, life, nav, signals, hud, delivery, dialogue, guide });
    if (!AUTO_START) {
      radio.start();
      safePointerLock();
    }
  };

  // Input handling
  const keys = new Set();
  let dragging = false;
  let lastMouseX = 0, lastMouseY = 0;
  let radioRetried = false;

  const maybeStartRadio = () => {
    if (!radioRetried && !AUTO_START && radio.enabled && !radio.playing && welcomeEl.classList.contains('hidden')) {
      radioRetried = true;
      radio.start();
    }
  };

  window.addEventListener('keydown', (e) => {
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    const fresh = !keys.has(e.code);
    keys.add(e.code);
    if (!fresh || !welcomeEl.classList.contains('hidden')) return;
    maybeStartRadio();

    if (e.code === 'KeyF') {
      if (player.driving) player.exitCar();
      else if (player.biking) player.exitBike();
      else {
        const dBike = Math.hypot(player.position.x - bike.position.x, player.position.z - bike.position.z);
        const dCar = Math.hypot(player.position.x - car.position.x, player.position.z - car.position.z);
        if (dBike < 2.8 && dBike <= dCar) {
          player.enterBike();
          hud.showToast('Велосипед курьера · H — звонок · Shift — спринт', 2.4);
        } else if (dCar < 3.8) {
          if (story.carUnlocked()) player.enterCar();
          else dialogue.bark('say_car_locked');
        }
      }
    } else if (e.code === 'KeyH') {
      if (player.driving) audio.play3d('horn_short', car.position.x, car.position.z, 0, 1.0);
      else if (player.biking) audio.playBikeBell();
    } else if (e.code === 'KeyL') {
      const on = car.toggleLights();
      hud.showToast(on ? 'Фары включены' : 'Фары выключены', 1.8);
    } else if (e.code === 'KeyN') {
      applyEvening(!look.evening);
      hud.showToast(look.evening ? 'Вечер (ChuyLook LUT)' : 'День (ChuyLook LUT)', 2.0);
    } else if (e.code === 'KeyR') {
      applyWeather(weather === 'rain' ? 'clear' : 'rain');
      hud.showToast(weather === 'rain' ? 'Погода: дождь' : 'Погода: ясно', 2.0);
    } else if (e.code === 'KeyG') {
      applyWeather(weather === 'smog' ? 'clear' : 'smog');
      hud.showToast(weather === 'smog' ? 'Бишкекский смог (AQI 340)' : 'Смог: чисто (AQI 28)', 2.2);
    } else if (e.code === 'KeyJ') {
      applySeason(season === 'winter' ? 'summer' : 'winter');
      hud.showToast(season === 'winter' ? 'Сезон: Зима (снег и гололёд)' : 'Сезон: Лето', 2.2);
    } else if (e.code === 'KeyV') {
      document.getElementById('env-pop')?.classList.toggle('hidden');
    } else if (e.code === 'KeyB') {
      const on = radio.toggle();
      hud.showToast(on ? `Радио: ${radio.currentTitle()}` : 'Радио на паузе', 2.0);
    } else if (e.code === 'BracketLeft') {
      radio.prev();
      hud.showToast(`♪ ${radio.currentTitle()}`, 2.0);
    } else if (e.code === 'BracketRight') {
      radio.next();
      hud.showToast(`♪ ${radio.currentTitle()}`, 2.0);
    } else if (e.code === 'Minus') {
      hud.showToast(`Радио громкость: ${radio.adjustVolume(-0.1)}%`, 1.4);
    } else if (e.code === 'Equal') {
      hud.showToast(`Радио громкость: ${radio.adjustVolume(0.1)}%`, 1.4);
    } else if (e.code === 'Digit0') {
      player.unlockCamera();
      hud.showToast('Камера: игрок', 1.6);
    } else if (SHOT_KEYS[e.code]) {
      const [id, label] = SHOT_KEYS[e.code];
      applyShot(id);
      hud.showToast(`Обзор: ${label} · 0 — назад`, 2.6);
    } else if (e.code === 'KeyM') {
      hud.toggleBigMap();
    } else if (e.code === 'Tab') {
      hud.togglePhone();
    } else if (e.code === 'KeyQ' && hud.phoneOpen) {
      hud.setTab(hud.tab - 1);
    } else if (e.code === 'KeyE' && hud.phoneOpen) {
      hud.setTab(hud.tab + 1);
    } else if (e.code === 'Enter') {
      dialogue.skip();
    } else if (e.code === 'F1') {
      e.preventDefault();
      hud.toggleHelp();
    } else if (e.code === 'F2') {
      e.preventDefault();
      look.setQuality(!look.highQuality);
      hud.showToast(look.highQuality ? 'Качество: высокое' : 'Качество: быстрое (0.77×)', 2.0);
    } else if (e.code === 'F3') {
      e.preventDefault();
      const on = dialogue.toggleMat();
      hud.showToast(on ? 'Мат: включён' : 'Мат: запикан', 2.0);
    } else if (e.code === 'F4') {
      e.preventDefault();
      hud.togglePerf();
    } else if (e.code === 'Escape') {
      if (hud.helpOpen) hud.toggleHelp(false);
      else if (hud.phoneOpen) hud.togglePhone();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  installTouch({ keys, player, isPlaying: () => welcomeEl.classList.contains('hidden') && !hud.phoneOpen && !hud.helpOpen });

  let pointerLockBlocked = false;
  const safePointerLock = () => {
    if (pointerLockBlocked || document.pointerLockElement || !canvas.requestPointerLock) return;
    try {
      const res = canvas.requestPointerLock();
      if (res && typeof res.catch === 'function') {
        res.catch(() => { pointerLockBlocked = true; });
      }
    } catch {
      pointerLockBlocked = true;
    }
  };
  document.addEventListener('pointerlockerror', () => { pointerLockBlocked = true; });

  canvas.addEventListener('mousedown', (e) => {
    maybeStartRadio();
    if (welcomeEl.classList.contains('hidden') && !hud.phoneOpen && !hud.helpOpen) {
      if (!AUTO_START) safePointerLock();
      dragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    }
  });
  window.addEventListener('mouseup', () => { dragging = false; });
  window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas) {
      player.onMouseDelta(e.movementX, e.movementY);
    } else if (dragging) {
      player.onMouseDelta(e.clientX - lastMouseX, e.clientY - lastMouseY);
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    }
  });
  window.addEventListener('wheel', (e) => {
    if (welcomeEl.classList.contains('hidden') && !hud.phoneOpen && !hud.helpOpen) {
      player.onWheelDelta(e.deltaY);
    }
  }, { passive: true });

  window.addEventListener('resize', () => look.resize(window.innerWidth, window.innerHeight));

  document.getElementById('btn-play').addEventListener('click', () => startGame(false));
  document.getElementById('btn-drive').addEventListener('click', () => startGame(true));

  // Debug / visual verification API
  window.__CHUY__ = {
    scene,
    renderer,
    camera,
    stats: () => ({
      ...builder.stats,
      aiCars: life.cars.length,
      buses: life.cars.filter((c) => c.bus).length,
      peds: OLD_PEDS ? life.peds.length : crowd.stats.total,
      pedsNear: crowd.stats.near,
      pedsDrawn: crowd.stats.drawn,
      pedsRing60: crowd.stats.ring,
      pedsHealth: OLD_PEDS ? null : crowd.health(),
      pedNav: crowd.stats.nav,
      carsLib: carLib.map((c) => c.name),
      radioTracks: radio.tracks.map((t) => t.title),
      bikePos: bike.position.toArray(),
      pos: player.getFocusPosition().toArray(),
      fps: hud.fps,
      frameMs: Number(hud.frameMs.toFixed(1)),
      ...look.perf,
      evening: look.evening,
      wetness,
      snow,
      smog,
    }),
    setEvening: (on) => applyEvening(Boolean(on)),
    setSeason: (s) => applySeason(s),
    setWeather: (w) => applyWeather(w),
    setWetness: (w) => applyWetness(Number(w)),
    setSnow: (s) => applySnow(Number(s)),
    setSmog: (s) => applySmog(Number(s)),
    setAO: (on) => look.setAO(on),
    setSkin: (id) => player.setSkin(id).then((ok) => { syncEnvUi(); return ok; }),
    setShot: applyShot,
    unlockCamera: () => player.unlockCamera(),
    enterBike: () => player.enterBike(),
    enterCar: () => player.enterCar(),
    lookAt: (pos, target) => {
      player.lockCamera(pos, target);
      look.update(0.016, { x: pos[0], z: pos[2] });
      builder.updateNightLights({ x: pos[0], z: pos[2] });
      builder.updateLod(camera.position);
      look.render();
    },
    profile: () => {
      const out = {};
      const count = (root) => {
        let meshes = 0, tris = 0, shadowMeshes = 0, shadowTris = 0;
        root.traverse((o) => {
          if (!o.isMesh || !o.visible || !o.geometry) return;
          // check ancestor visibility
          let p = o.parent;
          while (p) { if (!p.visible) return; p = p.parent; }
          const cnt = o.isInstancedMesh ? o.count : 1;
          const idx = o.geometry.index;
          const gt = (idx ? idx.count : o.geometry.attributes.position.count) / 3;
          meshes++;
          tris += gt * cnt;
          if (o.castShadow) { shadowMeshes++; shadowTris += gt * cnt; }
        });
        return { meshes, tris: Math.round(tris), shadowMeshes, shadowTris: Math.round(shadowTris) };
      };
      for (const ch of scene.children) {
        if (ch.name === 'ChuyBlock') {
          for (const sub of ch.children) out[`Block.${sub.name}`] = count(sub);
        } else if (ch.name) out[ch.name] = count(ch);
      }
      return out;
    },
    start: (drv = false) => startGame(drv),
    togglePhone: () => hud.togglePhone(),
    togglePerf: () => hud.togglePerf(),
    dbg: { delivery, story, player, bike, car, dialogue },
  };

  if (FX_CFG.wet) {
    // ?wet=1: streets after rain. Surfaces get rain-level wetness (puddles reflect the env), look.js stays below its
    // rain threshold (0.45), so no rain streaks and no darkened sky
    applyWetness(0.75);
    look.setWetness(0.4);
  }
  progress(1.0, 'Готово!');
  loadEl.classList.add('hidden');
  if (CAM) {
    // Deterministic frame: seeded traffic/peds warmed up with fixed steps, frozen clock, camera locked, then ready=true.
    const spx = sp.x, spz = sp.z;
    const camB = [[spx - 30, 1.85, spz + 2], [spx + 60, 4.15, spz - 3]];
    const CAM_SHOTS = {
      a: SHOTS.spawn,
      b: camB,
      c: [[236, 1.8, 120], [232, 6, 260]],
      e: [[80, 120, 260], [220, 0, 40]],
      h: [[246, 1.5, 46], [206, 3, 52]],
      i: [[34, 2.0, 2], [12, 14, -120]],
      g: [[20, 70, -150], [70, 75, 1500]],
      f: camB,
    };
    // ?cam=x&cpos=X,Y,Z&clook=X,Y,Z or ?campos=x,y,z,lx,ly,lz: any fixed camera (game coords), for photo <-> game pairs
    if (params.get('cpos') && params.get('clook')) {
      CAM_SHOTS.x = [params.get('cpos').split(',').map(Number), params.get('clook').split(',').map(Number)];
    }
    const cp = (params.get('campos') || '').split(',').map(Number);
    const cs = cp.length === 6 && cp.every(Number.isFinite) ? [cp.slice(0, 3), cp.slice(3)] : (CAM_SHOTS[CAM] || CAM_SHOTS.a);
    if (CAM === 'f') applyEvening(true);
    const noKeys = new Set();
    for (let i = 0; i < 600; i++) {
      car.update(FIXED_DT, noKeys);
      bike.update(FIXED_DT, noKeys);
      player.update(FIXED_DT, noKeys);
      signals.update(FIXED_DT);
      life.update(FIXED_DT);
    }
    // crowd warm-up at the shot place: 20 s of walking, so the frame shows people mid-stride and the health check is real
    player.lockCamera(cs[0], cs[1]);
    camera.updateMatrixWorld();
    if (!OLD_PEDS) for (let i = 0; i < 1200; i++) { if (i % 2 === 0) life.update(FIXED_DT * 2); crowd.update(FIXED_DT); }
    shared.uTime.value = 12.0;
    const pos = { x: cs[0][0], z: cs[0][2] };
    let frames = 0, t0 = 0, fps = 0, frameMs = 0;
    const camFrame = (now) => {
      requestAnimationFrame(camFrame);
      player.lockCamera(cs[0], cs[1]);
      builder.updateLod(camera.position);   // distance LODs around the shot camera, as in play
      look.update(0, pos);
      builder.updateNightLights(pos);
      look.render();
      frames++;
      if (frames === 60) t0 = now;
      if (frames === 180) {
        frameMs = (now - t0) / 120;
        fps = Math.round(1000 / frameMs);
      }
      if (frames === 200) window.__CHUY__.ready = true;
    };
    const baseStats = window.__CHUY__.stats;
    window.__CHUY__.ready = false;
    window.__CHUY__.stats = () => ({ ...baseStats(), cam: CAM, fps, frameMs: Number(frameMs.toFixed(1)) });
    requestAnimationFrame(camFrame);
    return;
  }
  if (AUTO_START) {
    await startGame(FREE_DRIVE);
  } else {
    welcomeEl.classList.remove('hidden');
  }

  let last = performance.now();
  let physAccum = 0;
  let nightTick = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    shared.uTime.value = now * 0.001;

    // Fixed-timestep physics accumulator (stable car/bike/character feel across framerates!)
    physAccum += dt;
    let steps = 0;
    while (physAccum >= FIXED_DT && steps < 3) {
      car.update(FIXED_DT, keys);
      bike.update(FIXED_DT, keys);
      player.update(FIXED_DT, keys);
      physAccum -= FIXED_DT;
      steps++;
    }
    if (steps === 0) player._updateCamera(dt);

    signals.update(dt);
    life.update(dt);
    crowd.update(dt);
    if (welcomeEl.classList.contains('hidden')) {
      dialogue.update(dt);
      delivery.update(dt);
      story.update(dt);
      guide.update(dt, shared.uTime.value);
      hud.update(dt);
      audio.update(dt);
    }

    const focus = player.getFocusPosition();
    look.update(dt, focus);
    builder.updateLod(camera.position);   // no-op until the camera moved 3 m
    nightTick -= dt;
    if (nightTick <= 0) {
      nightTick = 0.35;
      builder.updateNightLights(focus);
    }
    look.render();
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  loadText.textContent = `Ошибка запуска: ${err.message}`;
});
