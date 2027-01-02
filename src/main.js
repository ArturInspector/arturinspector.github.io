import { installEarlyPictures, uploadPictures } from './pictures.js';
import { startCover } from './cover.js';
import { countMemory, memory, dropArrays } from './phoneMem.js';
import { prepareShops } from './shops.js';
import { prepareRazzakova } from './razzakova.js';
import { SIDEWALK_Y, clamp, lerpAngle } from './config.js';
import { thinZebras } from './streetPaint.js';
import { Overhead } from './overhead.js';
import * as THREE from 'three';
import { createShaderUniforms } from './shaders.js';
import { LookSystem } from './look.js';
import { PhysicsWorld } from './physics.js';
import { loadCarLibrary } from './cars.js';
import { CityBuilder } from './builder.js';
import { SignalsSystem } from './signals.js';
import { StreetLife } from './life.js';
import { Chaos } from './chaos.js';
import { WheelFx } from './wheelFx.js';
import { FarTraffic } from './farTraffic.js';
import { Dressing } from './dressing.js';
import { Dogs } from './dogs.js';
import { Riders } from './riders.js';
import { Balls } from './yardGame.js';
import { Smoke } from './smoke.js';
import { sightsData, sightsCity, updateSights } from './sights.js';
import { Flocks } from './flocks.js';
import { SkyLife } from './skyLife.js';
import { BARE } from './phone.js';
import { StreetAir } from './streetAir.js';
import { Podezd } from './podezd.js';
import { Ask } from './ask.js';
import { Police, STATIONS } from './police.js';
import { Patrol } from './patrol.js';
import { AutoQuality } from './autoQuality.js';
import { RoadCars } from './roadCars.js';
import { WildJobs } from './wild.js';
import { Race } from './race.js';
import { Crowd } from './peds.js';
import { PlayerController } from './player.js';
import { PlayerCar } from './car.js';
import { CourierBike } from './bike.js';
import { Loose } from './impact.js';
import { Underfoot } from './underfoot.js';
import { MOTOS } from './motoSpecs.js';
import { StreetMotos } from './streetMotos.js';
import { NavSystem } from './nav.js';
import { DialogueSystem } from './dialogue.js';
import { DeliverySystem } from './delivery.js';
import { StoryDirector } from './story.js';
import { RouteGuide } from './guide.js';
import { AudioSystem } from './audio.js';
import { RadioPlayer } from './radio.js';
import { HudSystem } from './hud.js';
import { SegmentLayouts } from './layouts.js';
import { SmallCull } from './smallCull.js';
import { FX_CFG } from './config.js';
import { CityLight, cityTrees, cityUniforms, patchCityLight } from './cityLight.js';
import { patchHeightFog, installHdri, installFx } from './fx.js';
import { patchSunlight } from './sunlight.js';
import { patchStreet } from './streetRefl.js';
import { EdgeDressing } from './edges.js';
import { installWet } from './wet.js';
import { Pause } from './pause.js';
import { squareData } from './square.js';
import { alaTooData } from './alatoo.js';
import { circusData } from './circus.js';
import { victoryData } from './victory.js';
import { patchCrisp } from './cladding.js';
import { installGrade, ResolutionGovernor } from './post.js';
import { installTouch, MOBILE } from './touch.js';
import { pollPad } from './pad.js';
import { Settings } from './settings.js';
import { GARAGE, SPECS } from './carSpecs.js';
import { Garage } from './garage.js';
import { Exotics } from './exotics.js';
import { Theft } from './theft.js';
import { Blast } from './blast.js';
import { Health, HOSPITALS } from './health.js';
import { Workshop } from './workshop.js';
import { Taxi } from './taxi.js';
import { BusRoute } from './busRoute.js';
import { Spikes } from './spikes.js';
import { Cockpit } from './cockpit.js';
import { BigMap } from './bigMap.js';
import { Fists } from './fists.js';
import { CarWear } from './carWear.js';
import { Goals } from './goals.js';
import { HeroMotion } from './heroMotion.js';
import { Reactions } from './reactions.js';
import { StreetEvents } from './events.js';
import { Rescue } from './rescue.js';
import { Snacks } from './snacks.js';
import { Treasure } from './treasure.js';
import { Stunts } from './stunts.js';
import { MomCalls } from './mom.js';
import { FreeRide } from './free.js';
import { t as tr, LANG, setLang, localizePage } from './i18n.js';
localizePage();
import { patchTerrain } from './terrain.js';
import { Uptown, PLACES } from './uptown.js';
import { thin } from './parking.js';
import { buildShopFronts } from './shopFronts.js';
import { installTexBudget } from './texBudget.js';
import { holdStill } from './still.js';
import { ShadowCache, GRID } from './shadowCache.js';
import { primeAll } from './prime.js';
import { splitWide } from './split.js';
import { skipFarLamps, steadyLamps } from './cheapPixel.js';
import { evenHeadlamps } from './headlamp.js';
import { installCompressor } from './gpuCompress.js';
import { BACK, LIGHT, TITLE, remember, toTitle } from './comeback.js';
import { loaded, playing } from './stats.js';
import { LoadClock } from './loadClock.js';
import { Ahead } from './ahead.js';

const params = new URLSearchParams(window.location.search);
const FRESH_SAVE = params.get('new') === '1';
const FREE_DRIVE = params.get('drive') === '1';
const AUTO_START = params.get('autostart') === '1';
const PLAY = params.get('play');                 // ?play=ride|work|race: past the start screen, for links and checks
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
let stopCover = () => {};
if (!CAM && !AUTO_START) stopCover = startCover(loadEl);   // the pictures change while the city loads
const loadText = document.getElementById('loading-text');
const loadFill = document.getElementById('loading-fill');
const welcomeEl = document.getElementById('welcome');

const lineEl = document.getElementById('menu-line'), barEl = document.getElementById('menu-fill');
const clock = new LoadClock((text, k) => { for (const e of [loadText, lineEl]) if (e.textContent !== text) e.textContent = text; for (const e of [loadFill, barEl]) e.style.transform = `scaleX(${k.toFixed(3)})`; });
const progress = (p) => clock.part(p / 0.9);   // the city itself; after it the clock is told about shaders and pictures by lookAhead()

async function boot() {
  // the hosted build has smaller copies of the heavy textures and models for phones (tools/slim_build.py)
  const small = LITE && window.__PHONE__ ? new Set(window.__PHONE__) : null;
  if (small) THREE.DefaultLoadingManager.setURLModifier((u) => { const [p, q] = u.split('?'); return small.has(p) ? p.replace(/\.(\w+)$/, '.m.$1') + (q ? `?${q}` : '') : u; });
  installEarlyPictures();
  patchHeightFog();   // ?fx=1: before any material compiles
  patchSunlight(!BARE);   // sun / shade balance, shadows of the whole district; same rule
  if (!BARE) patchStreet();   // houses and trees in the reflections; same rule
  if (params.get('cheap') !== '0') { skipFarLamps(); evenHeadlamps(); }   // the second one: the line of src/headlamp.js that went with the old loop
  const FRONTS = params.get('fronts') !== '0';   // ?fronts=0 = shops as they were
  const CITY = params.get('citylight') !== '0'; if (CITY) patchCityLight();   // ?citylight=0: before; light that knows the houses and crowns around (src/cityLight.js)
  if (!LITE && params.get('uptown') !== '0') patchTerrain();   // hills (src/terrain.js)
  if (!BARE && params.get('crisp') !== '0') patchCrisp();   // no sparkle on bent normals (src/cladding.js)
  const canvas = document.getElementById('gl');
  if (params.get('texbudget') !== '0') installTexBudget(canvas);   // ?texbudget=0: full-size model textures (4 GB)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  countMemory(renderer.getContext());   // phones: src/phoneMem.js
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LIGHT ? 1 : 2.0));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const packer = params.get('pack') !== '0' ? installCompressor(renderer) : { step: () => false, stats: {} };
  let packWait = 0;
  const scene = new THREE.Scene();
  // Near=0.5, Far=12000 gives 17x better depth-buffer precision (kills Z-fighting flicker!)
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 60000);   // the range behind the city is 1-41 km away; depth precision depends on near, not on far
  const shared = createShaderUniforms();

  const look = new LookSystem(renderer, scene, camera, shared);
  if (LITE) look.setQuality(false);   // no GTAO / CAS, lower pixel ratio, tighter shadow box
  const fxReady = installFx(look);   // ?fx=1: N8AO + grain (src/fx.js)
  const physics = new PhysicsWorld();
  const audio = new AudioSystem();
  const radio = new RadioPlayer();

  progress(0.06, 'Загружаем данные проспекта Чуй (OSM)…');
  // the city above the Chuy strip (src/uptown.js): ?uptown=0 = without it; phones keep the old map (memory)
  const uptownReady = LITE || params.get('uptown') === '0' ? null : Uptown.load().catch((e) => { console.error('uptown', e); return null; });
  const [data, carLib] = await Promise.all([
    fetch('/assets/chuy/chuy_block.json').then((r) => r.json()),
    loadCarLibrary(undefined, shared),
    audio.initManifest(),
    radio.init(),
    look.loadSkies().then(() => installHdri(look)).catch((e) => console.warn('Sky load fallback', e)),
  ]);

  data.parked = thin(data.parked || []);      // fewer cars at the kerb (parking.js)
  squareData(data);
  alaTooData(data);
  sightsData(data);   // ?sights=0: without the ten places of src/sights.js
  if (params.get('places') !== '0') { circusData(data); victoryData(data); }   // ?places=0: the old generated models on bare ground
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
  builder.eye = camera;
  const uptown = await uptownReady;
  if (uptown && FX_CFG.yard) await prepareShops(uptown.d, uptown.brands);
  data.uptown = Boolean(uptown);
  if (uptown) sightsCity(uptown.d);
  uptown?.mergeBuildings(data);
  thinZebras(data);
  if (!LITE) prepareRazzakova(data);
  if (uptown && params.get('at')) uptown.spawnAt(data, params.get('at'));
  const at0 = (CAM && (params.get('cpos') || params.get('campos'))?.split(',').map(Number)) || BACK?.pos || [data.spawn.x, 0, data.spawn.z];
  data.start = { x: at0[0], z: at0[2] };   // what is near it is loaded first, the rest on approach
  const ahead = new Ahead({ renderer, scene, camera, target: () => look.composer.readBuffer, pictures: !LITE });   // phones have little video memory: only what was in sight is sent ahead
  if (!CAM && steadyLamps.on && params.get('early') !== '0') {
    const lamps = Array.from({ length: 10 }, () => new THREE.PointLight(0, 0)), heads = [0, 1].map(() => new THREE.SpotLight(0, 0));   // as many as builder.js and car.js will make
    ahead.first = ahead.early(new THREE.Vector3(at0[0], 1, at0[2]), () => [...(builder.lampPool.length ? [] : lamps), ...(scene.getObjectByProperty('isSpotLight', true) ? [] : heads)],
      () => (!look.gradePass ? [] : look.composer.passes.filter((p) => (p.enabled || p === look.bloomPass) && p !== look.renderPass).flatMap((p, i, a) => [...new Set([...Object.values(p).flat(), p._fsQuad?.material, p.quad?.material].filter((m) => m?.isShaderMaterial))].map((m) => [m, i === a.length - 1]))))
      .catch((e) => console.warn('early', e));
  }
  await builder.build(data, progress);
  look.sunExtra.leaf = builder.mats.leafDepth;
  if (uptown) {
    progress(0.8, 'Строим город выше Чуя: Политех, вокзал, микрорайоны…');
    await uptown.build(builder, data);
    if (!FRONTS || !await buildShopFronts(builder, uptown, uptown.brands)) uptown._signs(uptown.signTex);   // after the houses are planned, before release()
  }
  await fxReady;
  installGrade(look);   // after fx: it replaces the output / LUT / CAS / grain chain
  if (!LITE) installWet(look);   // reflections on wet roads (src/wet.js)
  const governor = new ResolutionGovernor(look);
  const fpsEl = document.createElement('div'); fpsEl.id = 'fps'; fpsEl.hidden = true; document.body.appendChild(fpsEl);
  if (params.get('layouts') !== '0') await new SegmentLayouts(scene, physics, builder).setup(data); // T-034 street layouts (?layouts=0 = before)
  if (params.get('edges') !== '0') await new EdgeDressing(scene, physics).setup(); // S5 edge props from ready assets (?edges=0 = before)

  progress(0.88, 'Запускаем светофоры, велосипед, Camry и трафик…');
  uptown?.mergeGraph(data);
  const signals = new SignalsSystem(scene, physics);
  signals.setup(data, uptown?.d.parked);
  if (!LITE) builder.lodSets.push(new Overhead(scene, [...data.lamps.filter((l) => l[3] !== 2), ...(uptown?.d.lamps || [])], SIDEWALK_Y));
  builder.lodSets.push({ update: (x, z) => signals.view(x, z) });
  builder.lodSets.push(new SmallCull(['StreetFurniture', 'RoadHardware', 'FacadeDetails', 'EdgeDressing', 'SegmentLayouts', 'Fences', 'Barriers', 'Buildings'].map((n) => scene.getObjectByName(n)),
    (o) => /_L\d$/.test(o.name)));   // *_L0.. belong to the distance LOD sets

  const player = new PlayerController(scene, camera, physics);
  const car = new PlayerCar(scene, physics, shared);
  const bike = new CourierBike(scene, physics, shared);
  const initialSkin = params.get('skin') || (() => { try { return localStorage.getItem('bishkek_skin_v2') || 'rb_male_17'; } catch { return 'rb_male_17'; } })();
  await Promise.all([player.setup(data.spawn, initialSkin), car.setup(data.spawn)]);
  bike.setup(data.spawn);
  player.attachCar(car);
  player.attachBike(bike);

  const life = new StreetLife(scene, shared, carLib, signals);
  life.camera = camera;
  // pedestrians live in peds.js (T-036); life.js keeps the traffic and hands over only the sidewalk graph
  // ?oldpeds=1 keeps the 70 peds of life.js for A/B measurements
  const OLD_PEDS = params.get('oldpeds') === '1';
  await life.setup(OLD_PEDS ? data : { ...data, ped_paths: [] }, player, car);
  const crowd = new Crowd(scene, camera, shared, physics);
  life.crowd = crowd; life.physics = physics;
  life.onHorn = (c, long) => audio?.play3d(long ? 'horn_long' : 'horn_short', c.node.position.x, c.node.position.z, -2, 0.88 + (c.vmax % 1) * 0.24);
  crowd.life = life;   // walkers wait for and step round the traffic
  if (!OLD_PEDS) await crowd.setup(data, 'summer');
  let roads = null;   // police and the wedding
  const lifeResolve = life.resolveDynamic.bind(life);
  life.resolveDynamic = (x, z, r, vx = 0, vz = 0, isVehicle = false, y = 0, m = undefined) => {
    const res = lifeResolve(x, z, r, vx, vz, isVehicle, y, m);
    if (roads && y > -1.2) roads.resolve(res, x, z, r, vx, vz);
    return isVehicle ? crowd.react(res, x, z, r, vx, vz, y, isVehicle === 'soft') : res;
  };
  // the player's car meets others by its outline and its weight (impact.js); people as before
  const lifeBodies = life.bodies.bind(life), lifePeople = life.walkers.bind(life), loose = life.loose = car.loose = new Loose(physics);
  life.bodies = (x, z, R, y, out = []) => { lifeBodies(x, z, R, y, out); if (roads && y > -1.2) roads.bodies(x, z, R, out); return out; };
  life.walkers = (x, z, r, vx, vz, y = 0) => crowd.react(lifePeople(x, z, r, vx, vz), x, z, r, vx, vz, y);
  life.onKnock = loose.onKnock = (x, z, v) => { audio?.play3d(v > 6 ? 'crash_heavy' : 'bump_1', x, z, clamp(v - 8, -8, 0)); fx?.sparks(x, 0.5, z, 0, 0, Math.min(18, Math.round(v * 2)), 1.6); };

  const nav = new NavSystem();
  nav.setup(data, physics);

  const dialogue = new DialogueSystem();
  await dialogue.load();
  dialogue.onLineStarted((line) => radio.setDucked(line.ch === 'call' || line.ch === 'voice'));
  dialogue.onLineEnded(() => radio.setDucked(false));

  const delivery = new DeliverySystem(scene, physics, nav, shared);
  await delivery.setup(data, player, FRESH_SAVE);
  const street = params.get('street') === '0' ? null : await new Dressing({ scene, physics, data, builder, shared, loader: builder.gltfLoader, lamps: uptown?.d?.lamps, hedges: [...(builder.hedgeRuns || []), ...(uptown?.d?.hedges || [])], yards: LITE ? null : uptown?.d?.yards, outer: LITE ? null : uptown?.outskirts?.life }).build();
  if (data.posts.length && !OLD_PEDS) crowd.addPosts(data.posts);   // people of the places (sights.js)
  if (street?.posts?.length && !OLD_PEDS) crowd.addPosts(street.posts);   // sellers, customers, people at the tables and on the benches
  if (params.get('split') !== '0') { const s = splitWide(builder.root, new Set(builder.inner)); console.log(`Split: ${s.meshes.length} wide meshes, +${s.made} cells: ${s.meshes.join(', ')}`); }
  const crowns = CITY ? cityTrees(data, uptown) : null;   // before release(): it lets go of the tree lists
  uptown?.release(data);
  if (params.get('openland') !== '0') look.openLand = uptown?.outskirts?.open;   // ?openland=0: pale shade in the suburbs, as before
  if (LITE && !CAM) { data.ctx_buildings = []; dropArrays(THREE, ['ContextBuildings', 'Buildings', 'Landmarks', 'AlaTooRange', 'Foothills', 'BlockSurface', 'Kerbs', 'Roads', 'ContextRoads', 'RoadPaint', 'BuildingSites'].map((n) => builder.root.getObjectByName(n))); }
  car.setLife(life);
  bike.setLife(life); bike.loader = () => car._loader;
  const underfoot = builder.groundTex ? new Underfoot(look.renderer, builder.grounds || [{ splat: builder.groundTex.splat, rect: builder.blockRect }, ...Object.values(builder.plots || {})], physics) : null; car.underfoot = bike.underfoot = underfoot;
  car.onImpact((imp) => { delivery.notifyImpact(imp); player.addShake(Math.min(0.42, imp * 0.032)); });
  car.onJolt = (j) => player.addShake(Math.min(0.13, (j - 0.025) * 0.9));
  bike.onJolt = (j) => player.addShake(Math.min(0.1, (j - 0.03) * 0.8));
  bike.onImpact((imp) => { delivery.notifyImpact(imp); player.addShake(Math.min(0.35, imp * 0.038)); });

  const guide = new RouteGuide(scene, physics, nav, delivery, player, dialogue, nearestStreet);
  const story = new StoryDirector();
  const hud = new HudSystem();
  const mom = new MomCalls({ dialogue, delivery, story, hud, audio, blocked: () => hud.phoneOpen || hud.helpOpen || settings.open });

  let steamT = 0, wear = null, goals = null, fists = null, events = null, rescue = null, snacks = null, treasure = null, stunts = null, reactions = null, theft = null, blast = null, health = null, workshop = null, taxi = null, busRoute = null, spikes = null, cockpit = null, bigMap = null, ask = null, police = null, wild = null, chaos = null, race = null, fx = null, air = null, dogs = null, balls = null, smoke = null, sheep = null, skyLife = null, farTraffic = null, podezd = null, toDoor = params.get('at') === 'podezd';   // after the whole city stands, see below
  let wetness = 0.15;
  let snow = 0.0;
  let smog = 0.0;
  let season = 'summer';
  let weather = 'clear';
  let eveningReady = false, eveningWanted = false;
  // Shaders of every mesh, also of those not in view yet. The program depends on the render target, so set the one in use
  const compileAll = () => {
    const rt = renderer.getRenderTarget();
    renderer.setRenderTarget(look.composer.readBuffer);
    const ready = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(rt);
    return ready;
  };
  // The start waits for what is ahead of the player at the place where it begins, and well to the sides: shaders and pictures in small pieces, then a
  // first look. What is behind his back comes next, and then the rest of the city, while the menu is read and on the first metres (src/ahead.js).
  const lookAhead = async () => {
    const had = ahead.pile?.length > 12 ? 0.3 : 0;
    clock.stage('shaders'); await ahead.endEarly((k) => clock.part(k * had));
    player._updateCamera(1); camera.updateMatrixWorld();
    const focus = player.getFocusPosition();
    look.update(0.001, focus); builder.updateLod(camera.position); builder.updateNightLights(focus);
    const all = ahead.seen(true);
    await ahead.need(all, { shaders: (k) => clock.part(had + k * (1 - had)), pictures: (k) => { clock.stage('pictures'); clock.part(k); } });
    clock.stage('look'); ahead.hide();
    for (let k = 0; packer.step(4); k++) if (k % 4 === 3) await new Promise((r) => { setTimeout(r, 0); });
    const every = look.shadowEveryFrame; look.shadowEveryFrame = true;
    await ahead.slices(() => look.render(), 10, (k) => clock.part(k * 0.9));
    look.shadowEveryFrame = every;
    for (let k = 1; k <= 2; k++) { look.render(); await ahead.through(); clock.part(0.9 + k * 0.05); }   // two: the shadow map is drawn in every second frame
    ahead.note('looked ahead');
    return all.size;
  };
  // Shaders are finished one by one: the first question about a program waits until the driver is done with it, so it is asked here
  // and not in the middle of the first frame that needs a hundred of them. A broken program is left alone.
  const settled = new WeakSet();
  const collect = (mats, queue) => { for (const m of mats) for (const p of renderer.properties.get(m).programs?.values() || []) if (!settled.has(p)) { settled.add(p); queue.push(p); } };
  const settle = (queue, ms) => {
    const gl = renderer.getContext(), t = performance.now();
    do { const k = queue.findIndex((p) => p.isReady()); if (k < 0) return; const [p] = queue.splice(k, 1); if (p.program && gl.getProgramParameter(p.program, gl.LINK_STATUS)) p.getUniforms(); } while (queue.length && performance.now() - t < ms);
  };
  // Something that comes after the start: its pictures and shaders go to the video card one by one, before anybody sees it
  const prime = async (o, more = []) => {
    const seen = new Set(more.filter(Boolean)), next = () => new Promise((r) => { requestAnimationFrame(r); });
    o.traverse((c) => { for (const m of [c.material].flat()) for (const v of Object.values(m || {})) if (v?.isTexture && !v.isRenderTargetTexture && v.version > 0 && v.image) seen.add(v); });
    for (const t of seen) { await uploadPictures(renderer, [t]); await next(); }
    const rt = renderer.getRenderTarget(), queue = [];
    renderer.setRenderTarget(look.composer.readBuffer);
    const mats = renderer.compile(o, camera, scene);
    renderer.setRenderTarget(rt);
    collect(mats, queue);
    while (queue.length) { await next(); settle(queue, 4); }
    await next();
  };
  const applyEvening = async (on) => {
    eveningWanted = on;
    if (on && !eveningReady) {
      await look.loadEvening();
      if (!steadyLamps.on) {   // ?cheap=0: the lamps are not there yet, every material needs a new shader for them. Build them in the background, then switch
        const lights = [...builder.lampPool, ...car.headSpots], was = lights.map((l) => l.visible), bg = scene.environment;
        for (const l of lights) l.visible = true;
        scene.environment = look.envEvening || bg;
        const ready = compileAll();
        scene.environment = bg;
        lights.forEach((l, i) => { l.visible = was[i]; });
        await ready;
      }
      eveningReady = true;
      if (!eveningWanted) return;
    }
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
    bike.wet = w;
  };
  const applySnow = (s) => {
    snow = s;
    shared.uSnow.value = s;
    builder.matteGround();
    look.setSnow(s);
    uptown?.seasonChanged(camera.position);
    car.snow = s;
    bike.snow = s;
  };
  const applySmog = (s) => {
    smog = s;
    shared.uSmog.value = s;
    look.setSmog(s);
  };
  // Season, weather and time are three independent choices; everything else follows from them
  const applyWorld = () => {
    const winter = season === 'winter', precip = weather === 'rain';
    look.snowfall = winter && precip;
    const roses = scene.getObjectByName('PolyRoses');
    if (roses) roses.count = winter ? 0 : roses.instanceMatrix.count;   // its own LOD drives .visible
    look.setSeason(season);
    crowd.setSeason(season);
    smoke?.setSeason(season);
    for (const s of street?.lots?.lights || []) s.off = Boolean(s.summer) && winter;
    if (street?.lots) { builder.nightLamps?.refresh(); builder.nightLamps?.update(builder.lampSpots, shared.uNight.value); }
    if (street) street.summer.visible = !winter;   // tables on the pavement are put away for the winter
    applySnow(winter ? 0.92 : 0.0);
    applySmog(weather === 'smog' ? 0.95 : 0.0);
    applyWetness(precip && !winter ? 0.85 : season === 'summer' ? 0.12 : 0.28);
    audio.setRain(precip && !winter);
    builder.matteGround();
    syncEnvUi();
  };
  const applyGolden = (on) => { look.setGolden(on); syncEnvUi(); };
  const applySeason = (s) => { season = s; applyWorld(); };
  const applyWeather = (w) => { weather = w; applyWorld(); };

  const seasons = [['summer', 'Лето'], ['autumn', 'Осень'], ['winter', 'Зима']];
  const weathers = () => [['clear', 'Ясно'], ['rain', season === 'winter' ? 'Снегопад' : 'Дождь'], ['smog', 'Смог']];
  let free = null, exotics = null;
  // the garage: the model comes from the net only when it is picked
  const pickCar = (id) => {
    if (race?.on) { hud.showToast('В гонке у всех одна машина', 2); return; }
    if (id === car.want && !car.dead) return;
    car.take(id, paints[id] || 0).then(() => { if (car.model === id) hud.showToast(SPECS[id].name, 1.8); syncEnvUi(); }).catch(() => { hud.showToast('Машина не загрузилась', 2.4); settings.save('car'); syncEnvUi(); });
  };
  const pickMoto = (id) => {
    if (id === bike.want) return;
    if (player.fallen) { syncEnvUi(); return; }
    bike.take(id, paints[id] || 0).then(() => { if (bike.model === id) hud.showToast(MOTOS[id].name, 1.8); syncEnvUi(); }).catch(() => { hud.showToast('Мотоцикл не загрузился', 2.4); settings.save('moto'); syncEnvUi(); });
  };
  // every car and motorcycle remembers its own colour
  const PAINTS = 'bishkek_paint_v1'; let paints = {}; try { paints = JSON.parse(localStorage.getItem(PAINTS) || '{}') || {}; } catch { /* ignore */ }
  const colours = (S) => (S.colors || [['Как есть']]).map((c, i) => [String(i), c[0]]);
  const repaint = (v, k) => { if (race?.on && v === car) return; paints[v.want] = Number(k) || 0; try { localStorage.setItem(PAINTS, JSON.stringify(paints)); } catch { /* ignore */ } v.take(v.want, paints[v.want]).catch(() => {}); };
  const autoQ = new AutoQuality({ look, governor, builder, crowd, hud, lite: LITE });      // the picture follows the device
  const settings = new Settings([
    { id: 'lang', group: 'Город', label: 'Язык', own: true, options: () => [['en', 'English'], ['ru', 'Русский']], get: () => LANG, set: (v) => { if (v !== LANG) setLang(v); } },
    { id: 'season', group: 'Город', label: 'Сезон', options: () => seasons, get: () => season, set: applySeason },
    { id: 'weather', group: 'Город', label: 'Погода', options: weathers, get: () => weather, set: applyWeather },
    { id: 'time', group: 'Город', label: 'Время', options: () => [['day', 'День'], ['golden', 'Закат'], ['evening', 'Вечер']], get: () => (eveningWanted ? 'evening' : look.golden ? 'golden' : 'day'), set: (v) => { applyGolden(v === 'golden'); applyEvening(v === 'evening'); } },
    { id: 'volume', group: 'Звук', label: 'Игра', range: true, get: () => audio.volume * 100, set: (v) => audio.setVolume(v / 100) },
    { id: 'radio', group: 'Звук', label: 'Радио', range: true, get: () => Math.round(radio.baseVol * 100), set: (v) => radio.setVolume(v / 100) },
    { id: 'mat', group: 'Звук', label: 'Мат', own: true, options: () => [['on', 'Как есть'], ['off', 'Запикать']], get: () => (dialogue.mat ? 'on' : 'off'), set: (v) => { if (dialogue.mat !== (v === 'on')) dialogue.toggleMat(); } },
    // a computer that was given the lite look (weak video card) can ask for the full one: next to nothing can be changed on the way
    ...(LITE && !MOBILE && autoQ.allowed ? [{ id: 'look', own: true, group: 'Управление и картинка', label: 'Графика', options: () => [['lite', 'Облегчённая'], ['full', 'Полная']], get: () => 'lite', set: (v) => { if (v === 'full') autoQ.restart(2); } }] : []),
    // «Авто»: the game watches its own speed and keeps 30 frames a second and more (src/autoQuality.js); the rest are by hand
    ...(LITE ? [] : [{ id: 'quality', group: 'Управление и картинка', label: 'Графика', options: () => [...(autoQ?.allowed ? [['auto', 'Авто']] : []), ['sharp', 'Чётко'], ['high', 'Красиво'], ['low', 'Быстро']], get: () => (autoQ?.on ? 'auto' : !look.highQuality ? 'low' : governor.pinned ? 'sharp' : 'high'), set: (v) => { autoQ?.enable(v === 'auto'); if (v === 'auto') { governor.pin(false); return; } if (look.highQuality !== (v !== 'low')) look.setQuality(v !== 'low'); builder.details?.setScale(v === 'low' ? 0.6 : 1); governor.pin(v === 'sharp'); } }]),
    { id: 'fps', group: 'Управление и картинка', label: 'Кадры в секунду', options: () => [['on', 'Видно'], ['off', 'Скрыты']], get: () => (fpsEl.hidden ? 'off' : 'on'), set: (v) => { fpsEl.hidden = v !== 'on'; } },
    { id: 'sens', group: 'Управление и картинка', label: MOBILE ? 'Камера' : 'Мышь', range: true, get: () => player.lookSens * 50, set: (v) => { player.lookSens = Math.max(5, v) / 50; } },
    { id: 'car', group: 'Герой', label: 'Машина', open: () => { settings.toggle(false); garage.toggle(true); }, options: () => GARAGE.map((id) => [id, SPECS[id].name]), get: () => car.want, set: pickCar },
    { id: 'paint', group: 'Герой', label: 'Цвет машины', own: true, wrap: true, options: () => colours(SPECS[car.want]), get: () => String(car.color || 0), set: (k) => repaint(car, k) },
    { id: 'moto', group: 'Герой', label: 'Мотоцикл', wrap: true, options: () => Object.entries(MOTOS).map(([id, m]) => [id, m.name]), get: () => bike.want, set: pickMoto },
    { id: 'motoPaint', group: 'Герой', label: 'Цвет мотоцикла', own: true, wrap: true, options: () => colours(MOTOS[bike.want]), get: () => String(bike.color || 0), set: (k) => repaint(bike, k) },
    { id: 'skin', group: 'Герой', label: 'Облик', own: true, wrap: true, options: () => [['rb_male_17', 'Курьер'], ['rb_male_10', 'Спорт'], ['rb_delivery', 'Фланель'], ['rb_male_04', 'Худи'], ['rb_female_11', 'Девушка'], ['nurik', 'Нурик']], get: () => player.skinId, set: (v) => { player.setSkin(v).then(() => syncEnvUi()); } },
  ], {
    canOpen: () => welcomeEl.classList.contains('hidden') && !hud.phoneOpen && !hud.helpOpen,
    onOpen: () => { keys.clear(); if (document.pointerLockElement) document.exitPointerLock(); },
    summary: () => `${{ summer: '☀️', autumn: '🍂', winter: '❄️' }[season]} ${seasons.find(([v]) => v === season)[1]} · ${weathers().find(([v]) => v === weather)[1]}${eveningWanted ? ' · Вечер' : ''}`,
  });
  // every car on one screen, by make: U, or the «Машина» row of the settings
  const garage = new Garage({ ids: GARAGE, get: () => car.want, pick: (id) => settings.choose('car', id), where: (id) => exotics?.where(id) || '',
    canOpen: () => welcomeEl.classList.contains('hidden') && !hud.phoneOpen && !hud.helpOpen && !settings.open && !pause.open && !bigMap?.open && !race?.panel && !health?.out,
    onOpen: () => { keys.clear(); if (document.pointerLockElement) document.exitPointerLock(); } });
  function syncEnvUi() { settings?.sync(); }

  applyEvening(false);
  applyWorld();
  settings.load();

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

  if (uptown) {
    ['politech', 'mkr', 'vokzal'].forEach((id, i) => {
      SHOTS[id] = PLACES[id].cam;
      SHOT_KEYS[`Digit${7 + i}`] = [id, PLACES[id].label];
    });
  }

  const applyShot = (id) => {
    const s = SHOTS[id] || SHOTS.chuy_east;
    player.lockCamera(s[0], s[1]);
    look.update(0.016, { x: s[0][0], z: s[0][2] });
    builder.updateNightLights({ x: s[0][0], z: s[0][2] });
    builder.updateLod(camera.position);
    look.render();
    return s;
  };

  // Старт: камера сама гуляет по городу, поверх только название и кнопка
  // Перенестись к месту: на дорогу рядом, лицом к нему
  const goTo = ({ x, z, look: at }) => {
    const d = nav.closestDriveNode(x, z), rx = -Math.cos(d.yaw), rz = Math.sin(d.yaw);
    const put = (v, px, pz) => { v.yaw = d.yaw; v.speed = 0; v.vx = v.vz = v.angVel = 0; v.steer = 0; v.position.set(px, physics.groundHeight(px, pz, d.y), pz); };
    if (!player.driving && !player.biking) player.enterBike();
    if (player.driving) { car.teleport(d.x, d.z, d.yaw, d.y); put(bike, d.x + rx * 3, d.z + rz * 3); }
    else { put(bike, d.x + rx * 1.5, d.z + rz * 1.5); car.teleport(d.x - Math.sin(d.yaw) * 17, d.z - Math.cos(d.yaw) * 17, d.yaw); }   // clear of the camera
    player.camYaw = Math.atan2(at[0] - d.x, at[1] - d.z) + Math.PI; player._pivInit = false;
    stuckT = 0;
  };
  // on foot at the kerb of the street nearest to a door; his moped and a car stand there too
  const standAt = (x, z) => {
    if (player.driving) player.exitCar(); if (player.biking) player.exitBike();
    const d = nav.closestDriveNode(x, z), rx = -Math.cos(d.yaw), rz = Math.sin(d.yaw), s = Math.sin(d.yaw), c = Math.cos(d.yaw), at = physics.resolveCircle(d.x + rx * 5.6, d.z + rz * 5.6, 0.5, d.y);
    player.root.position.set(at.x, physics.surface(at.x, at.z, d.y + 0.3) + 0.03, at.z); player.vx = player.vy = player.vz = 0; player.yaw = d.yaw; player.avatarYaw.rotation.set(0, d.yaw, 0); player.avatarYaw.position.set(0, 0, 0); player.root.visible = true;
    bike.yaw = d.yaw; bike.speed = 0; bike.vx = bike.vz = 0; bike.steer = 0; const bx = d.x + rx * 3.2 + s * 5, bz = d.z + rz * 3.2 + c * 5; bike.position.set(bx, physics.groundHeight(bx, bz, d.y), bz);
    if (story.freeDrive || story.carUnlocked()) car.teleport(d.x + rx * 2.2 - s * 7, d.z + rz * 2.2 - c * 7, d.yaw, d.y);
    player.camYaw = d.yaw + Math.PI; player._pivInit = false; stuckT = 0;
  };
  const SIGHTS = [
    { label: 'Площадь Ала-Тоо', x: 12, z: 50, look: [12, -32] },
    { label: 'Кинотеатр «Ала-Тоо»', x: 332, z: 50, look: [328, 22] },
    { label: 'ЦУМ', x: 885, z: 60, look: [892, 22] },
    { label: 'Куранты', x: 710, z: 85, look: [748, 124] },
    ...(uptown ? Object.values(PLACES).map((p) => ({ label: p.label, x: p.x, z: p.z, look: [p.cam[1][0], p.cam[1][2]] })) : []),
  ];

  // Make Camry XV70 right beside Nurik immediately accessible — zero story lock!
  // Also supports ?drive=1 (or clicking "Свободная езда") to spawn straight inside Camry with zero story/calls.
  free = new FreeRide({ sights: SIGHTS, nav, physics, guide, story, dialogue, player, delivery, blocked: () => hud.phoneOpen || hud.helpOpen || settings.open });
  const startGame = async (freeDrive, onBike = false) => {
    welcomeEl.classList.add('hidden');
    ahead.playing = true;
    player.unlockCamera();
    hud.show();
    story.setup(nav, delivery, dialogue, player, FRESH_SAVE, freeDrive);
    hud.setup(data, { delivery, story, guide, player, car, bike, dialogue, nearestStreet, look, mom, openSettings: () => settings.toggle(true) });
    // the courier starts sitting on the moped (founder, cycle 1); free drive still starts in the Camry
    hud.setMode(!freeDrive);
    if (freeDrive && !onBike) player.enterCar();
    else player.enterBike();
    if (onBike && !BACK) { const x = bike.position.x + Math.sin(bike.yaw) * 14, z = bike.position.z + Math.cos(bike.yaw) * 14; bike.position.set(x, physics.groundHeight(x, z), z); player._pivInit = false; }   // away from the cars parked at the start point
    if (onBike) car.teleport(bike.position.x - Math.sin(bike.yaw) * 17, bike.position.z - Math.cos(bike.yaw) * 17, bike.yaw);   // not under the camera
    // the sounds may take a while on a slow line: the mouse, the radio and the audio itself need the click that started all this
    const sounds = wakeSound();
    if (!AUTO_START) {
      playing(() => !pause.open);
      safePointerLock();
    }
    await sounds;
  };
  // the browser allows sound only in the press itself, and the city may need a few seconds more after it: the song fills them
  let awake = null;
  const wakeSound = () => (awake ??= (() => {
    const sounds = audio.unlock({ camera, player, car, life, nav, signals, hud, delivery, dialogue, guide });
    if (!AUTO_START) { radio.attach(audio.ctx); radio.start(); }
    return sounds;
  })());
  const melt = () => { stopCover(); loadEl.classList.add('gone'); setTimeout(() => loadEl.classList.add('hidden'), 1000); };   // the title melts into the city

  // The first order: on foot a few steps from the cafe door, the moped at the kerb behind him. -> the cafe
  story.placeFirst = () => {
    const free = (x, z, r) => { const c = physics.resolveCircle(x, z, r); return Math.hypot(c.x - x, c.z - z) < 0.05; };
    const way = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6); for (let i = 1; i < n; i++) if (!free(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 0.45)) return false; return true; };
    const near = delivery.pickups.map((q) => ({ q, d: Math.hypot(q.x - data.spawn.x, q.z - data.spawn.z), road: nav.closestDriveNode(q.x, q.z) }))
      .map((c) => ({ ...c, off: Math.hypot(c.road.x - c.q.x, c.road.z - c.q.z) })).filter((c) => c.d < 900 && c.off < 45).sort((a, b) => a.d + Math.max(0, a.off - 14) * 40 - b.d - Math.max(0, b.off - 14) * 40);   // on a street, not in a back yard
    for (const { q, road } of near) {
      const to = Math.atan2(road.x - q.x, road.z - q.z), at = (x, z, a, r) => [x + Math.sin(a) * r, z + Math.cos(a) * r];
      for (const r of [9, 8, 10, 7, 6]) for (const turn of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.57, -1.57]) {
        const me = at(q.x, q.z, to + turn, r);
        if (!free(...me, 0.7) || !way(me, [q.x, q.z])) continue;
        for (const side of [1.2, -1.2, 0.7, -0.7, 1.7, -1.7, 0]) {
          const m = at(...me, to + turn + side, 2.6);
          if (!free(...m, 1.1) || !way(me, m)) continue;
          if (player.driving) player.exitCar(); if (player.biking) player.exitBike();
          const face = Math.atan2(q.x - me[0], q.z - me[1]);
          bike.speed = 0; bike.yaw = road.yaw; bike.position.set(m[0], physics.groundHeight(...m), m[1]); bike.setActive(false);
          player.root.position.set(me[0], physics.groundHeight(...me) + 0.05, me[1]); player.vx = player.vy = player.vz = 0;
          player.yaw = face; if (player.avatarYaw) player.avatarYaw.rotation.set(0, face, 0);
          player.camYaw = face + Math.PI; player._pivInit = false;
          return q;
        }
      }
    }
    return near[0]?.q;
  };

  // the page was lost in the middle of a ride (comeback.js): the same place, vehicle and job
  const putBack = () => {
    const [x, y, z, yaw] = BACK.pos;
    if (![x, y, z, yaw].every(Number.isFinite)) return false;
    if (BACK.car) car.teleport(x, z, yaw, y);
    else { bike.yaw = yaw; bike.speed = 0; bike.position.set(x, physics.groundHeight(x, z, y), z); }
    player.camYaw = yaw + Math.PI; player._pivInit = false;
    return true;
  };
  const comeBack = () => {
    if (!putBack()) return;
    if (BACK.work) { hud.setMode(true); story.startWork(false); }
    if (BACK.crashed) hud.showToast('Видеокарта перегрузилась. Едем дальше с того же места, картинка чуть легче', 7);
  };
  let rideT = 0;
  const rideSave = (dt) => {
    if (AUTO_START || (rideT -= dt) > 0 || player.fallen) return;
    rideT = 2;
    const v = player.driving ? car : bike, p = player.getFocusPosition(), at = player.driving || player.biking ? v.position : p;
    remember({ pos: [at.x, at.y, at.z, player.driving || player.biking ? v.yaw : 0].map((n) => Math.round(n * 100) / 100), car: Boolean(player.driving), work: !story.freeDrive });
  };

  // T: put a stuck vehicle back on the nearest lane
  const recover = () => {
    const v = player.driving ? car : player.biking ? bike : null;
    if (!v || player.fallen) return;
    if (race?.active) { race.putBack(); stuckT = 0; return; }
    const d = nav.closestDriveNode(v.position.x, v.position.z, v.position.y);
    v.yaw = d.yaw; v.speed = 0; v.vx = v.vz = v.angVel = 0; v.steer = 0;
    v.position.set(d.x, physics.groundHeight(d.x, d.z, d.y), d.z);
    player.camYaw = d.yaw + Math.PI; player._pivInit = false;
    stuckT = 0;
  };
  let stuckT = 0;
  const watchStuck = (dt) => {
    const v = player.driving ? car : player.biking ? bike : null;
    const push = v && (keys.has('KeyW') || keys.has('ArrowUp') || keys.has('KeyS') || keys.has('ArrowDown'));
    stuckT = push && !race?.frozen && !player.fallen && !police.asking && Math.abs(v.speed) < 0.6 ? stuckT + dt : 0;
    if (stuckT > 2) { hud.showToast('Застрял? T — вернуться на дорогу', 3.0); stuckT = -6; }
  };

  // Input handling
  const keys = new Set();
  let dragging = false, guardBtn = false;
  let lastMouseX = 0, lastMouseY = 0;
  let radioRetried = false;

  // what is playing: a line above the speed for a few seconds
  const nowEl = document.getElementById('radio-now');
  let nowT = 0;
  const radioNow = () => {
    if (!radio.track || !radio.enabled || !welcomeEl.classList.contains('hidden')) return;
    nowEl.firstChild.textContent = tr(radio.currentTitle()); nowEl.lastChild.textContent = tr(radio.station.name);
    nowEl.classList.add('on');
    clearTimeout(nowT); nowT = setTimeout(() => nowEl.classList.remove('on'), 4500);
  };
  radio.onChange = (what) => { if (what === 'track') radioNow(); if (pause.open) pause.sync(); };

  const pause = new Pause({
    radio,
    items: [
      { id: 'go', label: 'Продолжить', run: () => pause.toggle(false) },
      { id: 'race', label: 'Выйти из гонки', shown: () => Boolean(race?.on), run: () => { pause.toggle(false); race.leave(); } },
      { id: 'phone', label: 'Телефон', shown: () => !hud.phoneTaken && !race?.on, run: () => { phoneNext = true; pause.toggle(false); hud.togglePhone(); } },
      { id: 'settings', label: 'Настройки', run: () => settings.toggle(true) },
      { id: 'help', label: 'Подсказки по клавишам', shown: () => !MOBILE, run: () => hud.toggleHelp(true) },
      { id: 'road', label: 'Застрял, на дорогу', shown: () => player.driving || player.biking, run: () => { recover(); pause.toggle(false); } },
      { id: 'quit', label: 'На главный экран', sure: () => (story.freeDrive ? '' : 'Точно? Текущий заказ пропадёт'), run: toTitle },
    ],
    canOpen: () => welcomeEl.classList.contains('hidden') && !race?.panel && !settings.open && !garage.open && !hud.phoneOpen && !hud.helpOpen && !bigMap?.open && !health?.out,
    status: () => { const p = player.getFocusPosition(); return `${tr(nearestStreet(p.x, p.z) || 'центр Бишкека')} · ${tr(eveningWanted ? 'вечер' : 'день')}`; },
    onOpen: () => { keys.clear(); dragging = false; if (document.pointerLockElement) document.exitPointerLock(); audio.ctx?.suspend(); },
    onClose: () => {
      audio.ctx?.resume();
      if (phoneNext) { phoneNext = false; return; }
      clearTimeout(lockRetry);
      if (!AUTO_START) { safePointerLock(); lockRetry = setTimeout(() => { if (!hud.phoneOpen && !settings.open && !hud.helpOpen) safePointerLock(); }, 1300); }
    },
    helpOpen: () => hud.helpOpen, closeHelp: () => hud.toggleHelp(false),
    saveVolume: () => { settings.save('radio'); settings.sync(); },
  });
  let phoneNext = false;

  const maybeStartRadio = () => {
    if (!radioRetried && !AUTO_START && radio.enabled && !radio.playing && welcomeEl.classList.contains('hidden')) {
      radioRetried = true;
      radio.start();
    }
  };

  // the game starts by itself, and a browser gives sound only after the first touch
  const wake = () => {
    if (AUTO_START || !welcomeEl.classList.contains('hidden') || pause.open) return;
    if (audio.ctx && audio.ctx.state !== 'running') audio.ctx.resume();   // iPhone: also 'interrupted', after a call
    if (radio.enabled && !radio.playing) radio.start();
  };
  for (const ev of ['pointerup', 'touchend', 'keydown']) window.addEventListener(ev, wake);

  window.addEventListener('keydown', (e) => {
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    const fresh = !keys.has(e.code);
    keys.add(e.code);
    if (!fresh || !welcomeEl.classList.contains('hidden')) return;
    maybeStartRadio();
    if (pause.open) keys.clear();

    if (e.code === 'KeyF' && race?.on) {
      hud.showToast('В гонке из машины не выходят', 2);
    } else if (e.code === 'KeyF') {
      if (theft?.act) return;
      if (player.driving) player.exitCar();
      else if (player.biking) player.exitBike();
      else if (!theft?.press()) {
        const dBike = Math.hypot(player.position.x - bike.position.x, player.position.z - bike.position.z);
        const dCar = Math.hypot(player.position.x - car.position.x, player.position.z - car.position.z);
        if (dBike < 2.8 && dBike <= dCar) {
          player.enterBike();
          hud.showToast(MOBILE ? 'Поехали' : 'Поехали. H — сигнал', 2.4);
        } else if (dCar < 3.8 && !car.dead) {
          if (story.carUnlocked()) player.enterCar();
          else dialogue.bark('say_car_locked');
        }
      }
    } else if (e.code === 'KeyT') {
      recover();
    } else if (e.code === 'KeyH') {
      if (player.driving) { audio.play3d('horn_short', car.position.x, car.position.z, 0, 1.0); reactions?.horn(); }
      else if (player.biking) audio.playBikeBell();
    } else if (e.code === 'KeyC') {
      if (player.biking) settings.cycle('moto', e.shiftKey ? -1 : 1);
      else if (story.carUnlocked()) settings.cycle('car', e.shiftKey ? -1 : 1); else dialogue.bark('say_car_locked');
    } else if (e.code === 'KeyZ') {
      if (player.driving || player.biking) hud.showToast(player.cycleView(e.shiftKey ? -1 : 1), 1.6);
    } else if (e.code === 'KeyK') {
      if (player.biking) hud.showToast(settings.cycle('motoPaint', e.shiftKey ? -1 : 1), 1.4);
      else if (story.carUnlocked()) hud.showToast(settings.cycle('paint', e.shiftKey ? -1 : 1), 1.4);
    } else if (e.code === 'KeyL') {
      const on = car.toggleLights();
      hud.showToast(on ? 'Фары включены' : 'Фары выключены', 1.8);
    } else if (e.code === 'KeyN') {
      hud.showToast(`Время: ${settings.cycle('time').toLowerCase()}`, 2.0);
    } else if (e.code === 'KeyR') {
      hud.showToast(`Погода: ${settings.choose('weather', weather === 'rain' ? 'clear' : 'rain').toLowerCase()}`, 2.0);
    } else if (e.code === 'KeyG') {
      hud.showToast(`Погода: ${settings.choose('weather', weather === 'smog' ? 'clear' : 'smog').toLowerCase()}`, 2.0);
    } else if (e.code === 'KeyJ') {
      hud.showToast(`Сезон: ${settings.cycle('season').toLowerCase()}`, 2.0);
    } else if (e.code === 'KeyV') {
      settings.toggle();
    } else if (e.code === 'KeyU') {
      garage.toggle();
    } else if (e.code === 'KeyB') {
      if (!radio.toggle()) hud.showToast(radio.track ? 'Радио выключено' : 'Радио пусто', 2.0); else radioNow();
    } else if (e.code === 'KeyX') {
      radio.nextStation();
    } else if (e.code === 'BracketLeft') {
      radio.prev();
    } else if (e.code === 'BracketRight') {
      radio.next();
    } else if (e.code === 'Minus') {
      hud.showToast(`Радио громкость: ${radio.adjustVolume(-0.1)}%`, 1.4); settings.save('radio'); settings.sync();
    } else if (e.code === 'Equal') {
      hud.showToast(`Радио громкость: ${radio.adjustVolume(0.1)}%`, 1.4); settings.save('radio'); settings.sync();
    } else if (e.code === 'Digit0') {
      player.unlockCamera();
      hud.showToast('Камера: игрок', 1.6);
    } else if (SHOT_KEYS[e.code]) {
      const [id, label] = SHOT_KEYS[e.code];
      applyShot(id);
      hud.showToast(`Обзор: ${label} · 0 — назад`, 2.6);
    } else if (e.code === 'KeyM') {
      bigMap?.toggle(true);
    } else if (e.code === 'Tab') {
      hud.togglePhone();
    } else if (e.code === 'KeyQ' && hud.phoneOpen) {
      hud.stepTab(-1);
    } else if (e.code === 'KeyE' && hud.phoneOpen) {
      hud.stepTab(1);
    } else if (e.code === 'KeyQ' && !e.repeat && !player.driving && !player.biking) {
      // Q with a direction key: a step out of the way. Q alone: the guard, held (fists.js)
      if (keys.has('KeyW') || keys.has('KeyA') || keys.has('KeyS') || keys.has('KeyD') || keys.has('ArrowUp') || keys.has('ArrowLeft') || keys.has('ArrowDown') || keys.has('ArrowRight')) fists?.dodge(player.vx, player.vz);
    } else if (e.code === 'KeyE') {
      if (fists?.mad.size || !snacks?.press()) fists?.press();      // food first: the seller stands right there
    } else if (e.code === 'Enter') {
      dialogue.skip();
    } else if (e.code === 'F1') {
      e.preventDefault();
      hud.toggleHelp();
    } else if (e.code === 'F2') {
      e.preventDefault();
      if (!LITE) hud.showToast(`Графика: ${settings.cycle('quality').toLowerCase()}`, 2.0);
    } else if (e.code === 'F3') {
      e.preventDefault();
      const on = dialogue.toggleMat(); settings.sync();
      hud.showToast(on ? 'Мат: включён' : 'Мат: запикан', 2.0);
    } else if (e.code === 'F4') {
      e.preventDefault();
      hud.togglePerf();
    } else if (e.code === 'Escape') {
      if (hud.helpOpen) hud.toggleHelp(false);
      else if (hud.phoneOpen) hud.togglePhone();
      else pause.toggle(true);
    } else if (e.code === 'KeyP') {
      if (!hud.helpOpen && !hud.phoneOpen) pause.toggle(true);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  installTouch({ keys, player, isPlaying: () => welcomeEl.classList.contains('hidden') && !settings.open && !hud.phoneOpen && !hud.helpOpen && !pause.open });

  let lockRetry = 0;
  const safePointerLock = () => {
    if (MOBILE || pause.open || race?.panel || document.pointerLockElement || !canvas.requestPointerLock) return;
    try {
      const res = canvas.requestPointerLock();
      if (res && typeof res.catch === 'function') {
        res.catch(() => { /* right after Esc the browser refuses for a second: the retry or the next click takes it */ });
      }
    } catch { /* dragging with the button held turns the camera too */ }
  };
  // Esc with a captured mouse reaches the page only as a lost lock
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && !document.hidden) pause.toggle(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (AUTO_START) return;
    if (document.hidden) pause.toggle(true);
    radio.hold(document.hidden);
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());      // the right button is the guard
  canvas.addEventListener('mousedown', (e) => {
    maybeStartRadio();
    if (e.button === 0 && document.pointerLockElement === canvas) fists?.press();      // the mouse is already caught: a blow (fists.js)
    if (e.button === 2) guardBtn = true;                                                // the right button: the guard
    if (welcomeEl.classList.contains('hidden') && !hud.phoneOpen && !hud.helpOpen) {
      if (!AUTO_START) safePointerLock();
      dragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    }
  });
  window.addEventListener('mouseup', (e) => { dragging = false; if (e.button === 2) guardBtn = false; });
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

  window.addEventListener('resize', () => { look.resize(window.innerWidth, window.innerHeight); });

  const $id = (id) => document.getElementById(id);
  // the start screen: three ways into the city. Nothing waits for the sounds
  let chosen = '', cityReady = () => {};
  const ready = new Promise((r) => { cityReady = r; });
  const toRide = () => { const d = nav.closestDriveNode(150, 50); car.teleport(d.x, d.z, d.yaw, d.y); player.camYaw = d.yaw + Math.PI; player._pivInit = false; };
  const begin = async (what) => {
    if (chosen) return;
    chosen = what;
    wakeSound();
    welcomeEl.classList.add('waiting');   // the buttons go, the line with the time stays
    await ready;
    startGame(true, what === 'work');
    // a drive is a drive: the Camry on the avenue, by the square, and the moped of the courier out of sight
    if (what === 'ride') toRide();
    if (what === 'work') work(false);
    else if (what === 'race') race.menu(TITLE ? '' : params.get('race') || '');
    else hud.showToast(MOBILE ? 'Води левым пальцем: вверх — газ, вбок — руль' : 'W A S D — ехать. Tab — места, гонка и работа', 7);
    if (what === 'work') { loadEl.classList.remove('ready', 'open'); loadText.textContent = tr('Уже чуть-чуть'); await lookAhead(); }   // the first order begins at another place
    melt();
  };
  $id('btn-play').addEventListener('click', () => begin('ride'));
  $id('btn-deliver').addEventListener('click', () => begin('work'));
  $id('btn-start-race').addEventListener('click', () => begin('race'));
  $id('btn-lang').textContent = LANG === 'ru' ? 'English' : 'Русский';
  $id('btn-lang').addEventListener('click', () => setLang(LANG === 'ru' ? 'en' : 'ru'));

  // работа: начать, бросить, начать сюжет заново
  let saved = !FRESH_SAVE && StoryDirector.hasSave();
  const syncWork = () => {
    $id('btn-work').textContent = tr(saved ? 'Продолжить работу' : 'Начать работу');
    $id('btn-deliver').lastChild.textContent = tr(saved ? 'Продолжить с того же места' : 'Первый заказ в двух шагах от тебя');
    $id('btn-new').textContent = tr('Начать заново'); delete $id('btn-new').dataset.sure;
    $id('btn-new').classList.toggle('hidden', !saved);
  };
  syncWork();
  const work = (fresh) => {
    if (hud.phoneOpen) hud.togglePhone();
    hud.setMode(true);
    if (player.driving) { const { x, z } = car.position; player.enterBike(); goTo({ x, z, look: [x + Math.sin(car.yaw) * 40, z + Math.cos(car.yaw) * 40] }); }   // the bag is on the moped
    story.startWork(fresh);
    saved = true;
  };
  $id('btn-work').addEventListener('click', () => work(false));
  $id('btn-new').addEventListener('click', (e) => {
    const nb = e.currentTarget;
    if (nb.dataset.sure) work(true);
    else { nb.dataset.sure = '1'; nb.textContent = tr('Точно? Весь прогресс сгорит'); }
  });
  const quitWork = () => {
    if (hud.phoneOpen) hud.togglePhone();
    mom.stop(); story.stopWork(); hud.setMode(false); syncWork(); free.next = 1;
  };
  $id('btn-quit').addEventListener('click', quitWork);

  $id('btn-tour').addEventListener('click', () => { hud.togglePhone(); free.showCity(!free.tour); $id('btn-tour').textContent = tr(free.tour ? 'Хватит показывать' : 'Покажи город'); });
  for (const p of SIGHTS) {
    const b = document.createElement('button');
    b.textContent = tr(p.label);
    b.addEventListener('click', () => { hud.togglePhone(); goTo(p); free.visited(p.label); });
    $id('places').append(b);
  }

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
      radioTracks: (radio.stations || []).flatMap((s) => (s.tracks || []).map((t) => t.title)),
      bikePos: bike.position.toArray(),
      pos: player.getFocusPosition().toArray(),
      fps: hud.fps,
      frameMs: Number(hud.frameMs.toFixed(1)),
      ...look.perf,
      renderScale: look.renderScale,
      evening: look.evening,
      wetness,
      snow,
      smog,
    }),
    setEvening: (on) => applyEvening(Boolean(on)),
    setGolden: (on) => applyGolden(Boolean(on)),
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
    dbg: { packer, radio, pause, audio, free, goTo, SIGHTS, mom, delivery, story, player, bike, car, dialogue, look, life, crowd, builder, guide, physics, hud, governor, auto: autoQ },
  };

  if (FX_CFG.wet) {
    // ?wet=1: streets after rain. Surfaces get rain-level wetness (puddles reflect the env), look.js stays below its
    // rain threshold (0.45), so no rain streaks and no darkened sky
    applyWetness(0.75);
    look.setWetness(0.4);
  }
  fx = new WheelFx(scene, physics, look, shared);
  if (window.__CHUY__?.dbg) window.__CHUY__.dbg.fx = fx;
  if (!BARE && params.get('far') !== '0') farTraffic = new FarTraffic(scene, shared, data.lanes);
  if (street && params.get('air') !== '0') air = new StreetAir({ scene, physics, shared, life, spots: street.spots });
  let motos = null;
  if (!LITE && params.get('motos') !== '0') new StreetMotos(scene, physics, life.lanes).build(builder.gltfLoader, shared).then(async (m) => { await prime(m.root); motos = m; }).catch((e) => console.warn('motos', e));
  if (!OLD_PEDS && !BARE && params.get('riders') !== '0') new Riders({ crowd, life, signals, physics, loader: builder.gltfLoader });
  if (street && params.get('dogs') !== '0' && !BARE) dogs = new Dogs({ scene, physics, life, spots: street.spots, path: street.path });
  loose.onAlarm = (o) => { if ((o.id * 7) % 3) chaos.sfx.alarm(o.x, o.z); };
  // a hard blow: sparks, splinters of the lamps, a cloud of dust
  car.onDent = (d, v) => {
    if (v > 13) chaos.slow(0.7, 0.3);   // a real crash is seen in slow motion
    blast?.hurt(v); if (player.driving) health?.crash(v);
    fx.sparks(d.x, d.y, d.z, car.vx, car.vz, Math.min(40, Math.round(v * 3)), 2.4);
    if (v > 5) chaos.debris.spray('box', Math.min(26, Math.round(v * 2)), d, { x: car.vx * 0.6, z: car.vz * 0.6 }, 1.8, 2.6, (i) => [0.02 + (i % 3) * 0.012, 0.006, 0.03 + (i % 4) * 0.012, [0xd8dde0, 0x24262a, 0xb03020][i % 3]]);
    for (let i = 0; i < Math.min(5, v); i++) fx.puff('dust', d.x, d.y, d.z, car.vx * 0.3, 0.5, car.vz * 0.3, 1, 0.6);
    wear?.dent(d, v);      // glass, a bumper, a tyre (carWear.js)
  };
  chaos = new Chaos({ scene, physics, player, bike, car, crowd, life, builder, audio, dialogue, delivery });
  wear = new CarWear({ car, chaos, fx, hud });
  // the exhaust cracks on the overrun (carVoice.js): a flame at the pipe
  audio.onPop = (vol) => {
    if (!player.driving || vol < 0.08) return; const s = Math.sin(car.yaw), c = Math.cos(car.yaw), { W, END } = car.size, side = Math.random() < 0.5 ? 1 : -1;
    const x = car.position.x - s * (END + 0.05) + c * side * W * 0.55, z = car.position.z - c * (END + 0.05) - s * side * W * 0.55, y = car.position.y + 0.3;
    for (let i = 0; i < 2; i++) fx.puff('flame', x, y, z, car.vx - s * 2.5, 0.2, car.vz - c * 2.5, 0.7 + vol * 2, 1);
    fx.sparks(x, y, z, car.vx - s * 3, car.vz - c * 3, 2 + Math.round(vol * 8), 0.5);
  };
  // tumble.js: the car goes over on its side or roof
  car.onTumble = (what, a, face) => {
    const p = car.root.position;
    if (what === 'slam') {
      car.soft.slam(face, a);      // the bus: the roof comes down, the body twists
      if (face === 'wheels') { chaos.sfx.punch(p.x, p.z, clamp(a * 0.2, 0.3, 1)); return; }
      chaos.sfx.crack('metal', p.x, p.z, clamp(a * 0.25, 0.4, 1)); player.addShake(Math.min(0.3, a * 0.05));
      fx.sparks(p.x, p.y + 0.15, p.z, car.vx, car.vz, Math.min(30, Math.round(a * 5)), 2);
      for (let i = 0; i < 3; i++) fx.puff('dust', p.x, p.y + 0.2, p.z, car.vx * 0.3, 0.6, car.vz * 0.3, 1.2, 0.6);
      wear?.roll(face, a); blast?.hurt(4 + a); if (player.driving) health?.crash(Math.min(13, 4 + a * 1.5));
    } else if (what === 'scrape') {
      fx.sparks(p.x + (Math.random() - 0.5) * 1.6, p.y + 0.06, p.z + (Math.random() - 0.5) * 1.6, car.vx * 0.6, car.vz * 0.6, 2, 0.8);
      if (Math.random() < 0.12) chaos.sfx.crack('metal', p.x, p.z, 0.22);
    } else if (what === 'done' && player.driving) hud.showToast(a >= 3 ? `Бочка! Оборотов: ${Math.round(a / 3)}` : a ? 'Чуть не перевернулся' : 'На двух колёсах', 2.5);
    else if (what === 'up' && player.driving) hud.showToast('Перевернулся. Машину поставили на колёса', 2.5);
  };
  if (FX_CFG.kit) podezd = new Podezd({ builder, physics, player, camera, sfx: chaos.sfx });
  roads = new RoadCars({ scene, physics, nav, life, carLib });
  ask = new Ask(); const menus = () => hud.phoneOpen || hud.helpOpen || settings.open || garage.open;
  police = new Police({ roads, chaos, player, nav, delivery, dialogue, ask, hud, sfx: chaos.sfx, busy: () => menus() || Boolean(ask.on), scene, physics, shared, loader: builder.gltfLoader });
  police.off = () => Boolean(race?.on || health?.out); if (police.heli) police.heli.prime = prime;
  if (!LITE) setTimeout(() => police.warm(prime), 6000);
  setTimeout(() => cockpit.warm(prime).catch((e) => console.warn('cockpit', e)), 3500);
  theft = new Theft({ scene, physics, life, loose, player, car, bike, crowd, chaos, audio, hud, story, police, blocked: () => menus() || Boolean(race?.on) || Boolean(player.fallen) || physics.indoors });
  hud.theft = theft;
  blast = new Blast({ scene, shared, physics, life, loose, crowd, chaos, player, car, theft, fx, hud, audio, race: () => race }); blast.sky = () => (shared.uNight.value > 0.5 ? 0.35 : 1.15); blast.night = () => shared.uNight.value > 0.5; blast.warm();
  health = new Health({ player, car, bike, chaos, hud, delivery, dialogue, police, blast, canvas, race: () => race, place: (x, z) => standAt(x, z) });
  police.health = health; police.theft = theft; police.dark = () => shared.uNight.value > 0.5;
  wild = new WildJobs({ scene, physics, nav, roads, chaos, player, bike, guide, free, story, delivery, dialogue, ask, hud, audio, blocked: () => menus() || Boolean(race?.panel) || police.stars > 0 });
  race = new Race({ scene, camera, physics, roads, life, player, car, guide, free, story, police, wild, chaos, ask, hud, audio, keys, stopWork: quitWork, freeMouse: () => { if (document.pointerLockElement) document.exitPointerLock(); } });
  workshop = new Workshop({ scene, physics, nav, player, car, ask, hud, delivery, dialogue, police, chaos, race: () => race, story, stands: street?.lots?.places?.tyres || [] });
  workshop.onPaint = (id, k) => { if (theft.mine?.[0] === id) { theft.mine[1] = k; paints[id] = k; try { localStorage.setItem(PAINTS, JSON.stringify(paints)); } catch { /* ignore */ } } };
  taxi = new Taxi({ scene, physics, nav, roads, crowd, player, car, guide, free, delivery, dialogue, hud, audio, chaos, wild, police, race: () => race, story });
  bigMap = new BigMap({ physics, nav, player, car, bike, guide, free, story, police, workshop, hospitals: HOSPITALS, stations: STATIONS, hud, data, streets: streetPts, sights: SIGHTS, exotics: () => exotics, trees: uptown?.d?.trees, race: () => race,
    canOpen: () => welcomeEl.classList.contains('hidden') && !pause.open && !race?.panel && !settings.open && !hud.helpOpen && !health?.out,
    onOpen: () => { if (hud.phoneOpen) hud.togglePhone(); keys.clear(); dragging = false; if (document.pointerLockElement) document.exitPointerLock(); audio.ctx?.suspend(); },
    onClose: () => { audio.ctx?.resume(); if (!AUTO_START && !MOBILE) { safePointerLock(); clearTimeout(lockRetry); lockRetry = setTimeout(() => { if (!hud.phoneOpen && !settings.open && !hud.helpOpen && !pause.open && !bigMap.open) safePointerLock(); }, 1300); } } });
  document.getElementById('mini-frame').addEventListener('click', () => bigMap.toggle(true));
  // one of each dear car at the kerb: by the player's own, by the sights, then over the centre
  const streetBy = (x, z) => { let best = '', bd = 1e12; for (const p of streetPts) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; best = p[2]; } } return best; };
  if (params.get('exotics') !== '0') exotics = new Exotics({ physics, theft, player, hud, street: streetBy,
    anchors: [{ x: data.spawn.car_x, z: data.spawn.car_z, label: '', r: 120 }, ...SIGHTS.map((q, i) => ({ x: q.x, z: q.z, label: q.label === 'Подъезд' ? '' : q.label, r: i < 4 ? 170 : 320, far: i >= 4 }))] });
  busRoute = new BusRoute({ scene, physics, nav, crowd, player, car, guide, free, delivery, hud, audio, chaos, wild, taxi, race: () => race, story, stops: life.busStops });
  cockpit = new Cockpit({ car, player, shared });
  spikes = new Spikes({ scene, police, player, car, roads, physics, hud });
  wild.onStart = () => { if (taxi.on) taxi.stop(); if (busRoute.on) busRoute.stop(); };
  document.getElementById('btn-race').addEventListener('click', () => race.menu());
  if (!BARE && params.get('sky') !== '0') skyLife = new SkyLife({ scene, shared });
  if (street?.lots) {
    balls = new Balls(scene, street.lots.games, physics, (x, z, v) => audio.play3d('bump_1', x, z, v > 7 ? -9 : -15, 1.5 + Math.random() * 0.3));
    smoke = new Smoke({ scene, shared, sources: [...street.lots.smoke, ...(uptown?.chimneys || [])] }); smoke.setSeason(season);
    for (const s of street.lots.lights) s.off = Boolean(s.summer) && season === 'winter';
    builder.lampSpots.push(...street.lots.lights);
    sheep = new Flocks({ scene, physics, life, places: street.lots.sheep });
  }
  // what the street has going on by itself: fights, thieves, 103 and 101, ramps, hidden kalpaks, food
  const calm = () => !race?.on && !wild.job && !taxi.ride && police.stars < 2 && !physics.indoors && !health.out && !player.fallen && !player.led && !dialogue.current;
  player.motion = new HeroMotion(player);
  // On foot a car is a wall that moves: he is pushed out of the traffic and of the patrol cars, of his own car and moped left at the kerb.
  // One that comes at him fast knocks him down.
  const outOf = (res, cx, cz, yaw, hl, hw, r, vx, vz) => {
    const dx = res.x - cx, dz = res.z - cz; if (dx * dx + dz * dz > (hl + r + 0.5) ** 2) return;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), lo = dx * fx + dz * fz, la = dx * fz - dz * fx, L = hl + r, W = hw + r; if (Math.abs(lo) >= L || Math.abs(la) >= W) return;
    const side = W - Math.abs(la) < L - Math.abs(lo), k = side ? Math.sign(la || 1) : Math.sign(lo || 1), nx = side ? fz * k : fx * k, nz = side ? -fx * k : fz * k, pen = side ? W - Math.abs(la) : L - Math.abs(lo);
    res.x += nx * pen; res.z += nz * pen; res.nx = nx; res.nz = nz; res.hit = true; res.impact = Math.max(res.impact || 0, vx * nx + vz * nz);
  };
  player.solid = (x, z, r, y) => {
    // each by its true outline. For other cars the traffic is three circles in a row: a man could stand half inside a door and
    // walk through the middle of a bus between two of them
    const res = { hit: false, x, z, nx: 0, nz: 0, impact: 0 };
    for (const c of life.cars) {
      if (c.lane < 0 || !c.node.visible || Math.abs(c.y - y) > 3.3) continue; const n = c.node.position; if ((x - n.x) ** 2 + (z - n.z) ** 2 > (c.len / 2 + 2) ** 2) continue;
      const was = res.x + res.z; outOf(res, n.x, n.z, c.yaw, c.len / 2, c.width / 2, r, Math.sin(c.yaw) * c.v, Math.cos(c.yaw) * c.v);
      if (res.x + res.z !== was) { if (!(c.touchT > life._now)) { c.wait = Math.max(c.wait, 0.8); c.v *= 0.2; } c.touchT = life._now + 6; }       // the driver stops for him, once per touch
    }
    if (roads && y > -1.2) for (const c of roads.cars) outOf(res, c.x, c.z, c.yaw, c.len / 2, (c.wid || 1.84) / 2, r, Math.sin(c.yaw) * c.v, Math.cos(c.yaw) * c.v);
    if (!player.driving && car.size && Math.abs(car.position.y - y) < 2.5) outOf(res, car.position.x, car.position.z, car.yaw, car.size.len / 2, car.size.wid / 2, r, car.vx, car.vz);
    if (!player.biking && Math.abs(bike.position.y - y) < 2.5) outOf(res, bike.position.x, bike.position.z, bike.yaw, 0.85, 0.3, r, Math.sin(bike.yaw) * bike.speed, Math.cos(bike.yaw) * bike.speed);
    if (res.hit && res.impact > 4.2 && !player.fallen && !player.led && !health.out) { const v = res.impact; health.hurt((v - 3) * 4.5); chaos.fling(res.nx * v * 0.75, 2 + v * 0.14, res.nz * v * 0.75); audio.play3d('bump_1', x, z, -4); }
    return res;
  };
  fists = new Fists({ player, crowd, chaos, blast, health, physics, audio, dialogue, delivery, car, hud, blocked: () => menus() || pause.open || Boolean(theft.act) || Boolean(race?.on) });
  fists.held = () => keys.has('KeyQ') || guardBtn;
  police.patrol = fists.patrol = new Patrol({ police, crowd, taxi, player, physics, nav, health, sfx: chaos.sfx, audio, fx, blast, scene, dialogue, hud, car, bike, fists });
  events = new StreetEvents({ scene, crowd, fists, blast, taxi, chaos, player, physics, hud, delivery, dialogue, audio, police, quiet: calm, off: () => Boolean(race?.on || health.out || physics.indoors) });
  rescue = new Rescue({ scene, loader: builder.gltfLoader, roads, life, nav, crowd, chaos, blast, fx, physics, player, taxi, dialogue, audio, police, night: () => shared.uNight.value > 0.5, prime, off: () => Boolean(race?.on || health.out) });
  snacks = new Snacks({ player, chaos, health, delivery, dialogue, audio, hud, free: () => fists.free && !fists.mad.size });
  treasure = new Treasure({ scene, physics, player, delivery, dialogue, hud, audio, chaos });
  stunts = new Stunts({ scene, physics, player, car, bike, life, chaos, audio, fx, dialogue, hud, race: () => race });
  reactions = new Reactions({ player, car, bike, crowd, chaos, blast, physics, off: () => Boolean(race?.on || health.out || physics.indoors) });
  hud.tip = () => snacks.hint(); hud.canHit = () => fists.near || Boolean(snacks.at); hud.buying = () => Boolean(snacks.at) && !fists.mad.size;
  if (params.get('goals') !== '0') goals = new Goals({ chaos, fists, police, delivery, taxi, stunts, player, car, hud, audio });      // ?goals=0: without the chain of jobs
  Object.assign(window.__CHUY__.dbg, { wear, goals, fists, events, rescue, snacks, treasure, stunts, reactions });
  Object.assign(window.__CHUY__.dbg, { memory, street, balls, smoke, sheep, skyLife, air, dogs, chaos, podezd, police, wild, roads, race, theft, blast, health, workshop, taxi, busRoute, spikes, cockpit, bigMap });
  const city = CITY ? new CityLight(renderer, physics.polys, crowns) : null;
  if (city) { cityUniforms.uCity.value.z = 1; window.__CITYU__ = cityUniforms; Object.assign(window.__CHUY__.dbg, { city, cityU: cityUniforms.uCity.value }); }
  const toMenu = !CAM && !AUTO_START && !BACK && (TITLE || !(PLAY || params.has('race')));
  if (toMenu && !settings.saved.time && params.get('golden') !== '0') applyGolden(true);   // the title is filmed at sunset: the ride begins in the same light
  if (toMenu) { welcomeEl.classList.remove('hidden'); loadEl.classList.add('open'); }   // the city stands: choose what to do, the rest is made ready meanwhile
  if (!CAM && params.get('warm') !== '0') {
    // without this the shaders were built while driving: stalls of 0.2-0.5 s at the first tree, parked car or wire (?warm=0 = before)
    primeAll();
    // the picture that is made ready first is the one the game begins with: behind the Camry, as the title ends, or where the ride was broken off
    if (toMenu || PLAY === 'ride') { player.enterCar(); toRide(); } else if (BACK) { if (BACK.car) player.enterCar(); else player.enterBike(); putBack(); } else if (AUTO_START) { if (FREE_DRIVE) player.enterCar(); else player.enterBike(); }
    if (city) while (city.update(camera.position.x, camera.position.z, look._sunVec, 24)) await new Promise((r) => { setTimeout(r, 0); });
    Object.assign(window.__CHUY__.dbg, { ahead, first: await lookAhead() });
    setTimeout(() => ahead.rest().catch((e) => console.warn('ahead', e)), 0);
  }
  clock.finish();
  if (!CAM && !AUTO_START) loaded();
  window.__EARLY__?.left.clear();
  setTimeout(() => uptown?.loadLate(renderer), 1500);
  if (LITE && !CAM) setTimeout(() => {   // the rest of the people and the other models of the landmarks: builder.js, peds.js
    builder.prime = prime; builder.live = true;
    if (!OLD_PEDS) crowd.loadLate(prime).catch((e) => console.warn('late people', e));
  }, 1000);
  if (CAM || AUTO_START) loadEl.classList.add('hidden');
  else loadEl.classList.add('ready');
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
    if (CAM === 'f') await applyEvening(true);
    if (uptown?.inRect(cs[0][0], cs[0][2])) player.getFocusPosition = () => new THREE.Vector3(cs[0][0], 0, cs[0][2]);   // traffic rings the shot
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
  } else if (BACK) {
    startGame(true, !BACK.car); melt();     // back to the same place, no questions
    comeBack();
    if (params.has('race')) race.menu(params.get('race'));
  } else if (!TITLE && (PLAY || params.has('race'))) {
    begin(params.has('race') ? 'race' : PLAY);   // came by a link to a room or to a mode
  }

  if (params.get('still') !== '0') {
    scene.updateMatrixWorld(true); scene.matrixAutoUpdate = false;      // else the scene tells all its children, every frame, that it has moved
    for (const n of ['ChuyBlock', 'SegmentLayouts', 'EdgeDressing']) holdStill(scene.getObjectByName(n));
    if (LITE && params.get('thrift') !== '0') { window.__CHUY__.dbg.shadows = new ShadowCache(renderer, scene, look.sun, look.sunExtra); look.shadowGrid = GRID; look.shadowEveryFrame = true; }   // ?thrift=0 = all shadows anew every other frame, far cars and people think every frame
  }

  // The physics goes sixty times a second whatever the screen does. What is drawn is put between its last two steps: on a screen
  // of 120 Hz every second frame had no step at all, the camera went on, and the car shook against the picture the more the faster it went.
  const SM = [car, bike, player].map((o) => ({ o, a: new THREE.Vector3(), b: new THREE.Vector3(), v: new THREE.Vector3(), ya: 0, yb: 0, yv: 0, on: false }));
  const turned = (s, y) => { const o = s.o; if (o === player) return; o.yaw = y; o.root.rotation.y = y; if (o === bike && player.biking && !player.fallen && player.avatarYaw) player.avatarYaw.rotation.y = y; };      // the hero turns his figure himself
  const smooth = {
    back() { for (const s of SM) { if (!s.on) continue; s.on = false; if (s.o.position.equals(s.v)) s.o.position.copy(s.b); if (s.o === player || s.o.yaw === s.yv) turned(s, s.yb); } },      // what somebody has moved meanwhile stays where he put it
    keep() { for (const s of SM) { s.a.copy(s.o.position); s.ya = s.o.yaw; } },
    blend(k) {
      for (const s of SM) {
        const o = s.o; s.b.copy(o.position); s.yb = o.yaw; if (!(k < 1) || s.a.distanceToSquared(s.b) > 9) continue;
        o.position.copy(s.v.lerpVectors(s.a, s.b, k)); s.on = true; s.yv = lerpAngle(s.ya, s.yb, k); turned(s, s.yv);
      }
    },
  };
  if (params.get('smooth') !== '0') player.camLate = true;      // ?smooth=0 = as before, for comparison
  let last = performance.now();
  let physAccum = 0;
  let nightTick = 0, pausedMs = 0, pausedDraw = 0;
  const askEl = document.getElementById('ask'), padSees = { keys, player, hud, playing: () => welcomeEl.classList.contains('hidden') && !pause.open, driving: () => player.driving, biking: () => player.biking,
    menu: () => !welcomeEl.classList.contains('hidden') || pause.open || garage.open || hud.phoneOpen || settings.open || hud.helpOpen || Boolean(bigMap?.open) || !askEl.classList.contains('hidden') };
  let padAt = last;
  function frame(now) {
    requestAnimationFrame(frame);
    pollPad(Math.min(0.1, Math.max(0, (now - padAt) / 1000)), padSees); padAt = now;      // a gamepad works in the menus too
    if ((pause.open || bigMap?.open) && !(race?.on && !race.solo)) {   // the city stands still; a few frames a second, so that a new season or evening shows behind the menu
      pausedMs += now - last; last = now;
      if (now - pausedDraw > 120) { pausedDraw = now; const p = player.getFocusPosition(); look.update(0.12, p); builder.updateNightLights(p); look.render(); }
      return;
    }
    if (!welcomeEl.classList.contains('hidden')) { last = now; return; }   // behind the title nobody sees the city: the video card builds the rest of the shaders
    governor.frame(now - last); autoQ?.frame(now - last);
    if (governor.count(now - last) && !fpsEl.hidden) fpsEl.textContent = `${governor.fps} FPS · ${Math.round(look.pixelScale * 100)}%${autoQ?.on ? ` · ${autoQ.label}` : ''}`;
    const dtReal = Math.min(0.1, Math.max(0.001, (now - last) / 1000)), dt = chaos.clock(dtReal);
    last = now;
    shared.uTime.value = (now - pausedMs) * 0.001;

    // Fixed-timestep physics accumulator (stable car/bike/character feel across framerates!)
    physAccum += dt;
    let steps = 0;
    smooth.back();
    while (physAccum >= FIXED_DT && steps < 6) {
      smooth.keep();
      chaos.step(FIXED_DT);
      const K = race?.on ? race.hands() : keys;
      car.update(FIXED_DT, K);
      bike.update(FIXED_DT, K);
      player.update(FIXED_DT, K);
      physAccum -= FIXED_DT;
      steps++;
    }
    if (toDoor && podezd && welcomeEl.classList.contains('hidden')) { podezd.arrive(PLACES.podezd); toDoor = false; }
    podezd?.update(dt);
    player.lookBack = (player.driving || player.biking) && keys.has('KeyQ') && !hud.phoneOpen;
    if (player.camLate) { smooth.blend(Math.min(1, physAccum / FIXED_DT)); player._updateCamera(dt, true); } else if (steps === 0) player._updateCamera(dt);

    cockpit?.update(dt);
    car.rideLights(player.biking ? bike.tilt : null, !player.biking && !player.driving);
    bike.lamps(player.biking && shared.uNight.value > 0.35, bike.ride.brake > 0.1 || bike.ride.rear > 0.1);
    { const v = player.driving ? car : bike; underfoot?.step(v.position.x, v.position.z, player.driving ? car.vx : Math.sin(bike.yaw) * bike.speed, player.driving ? car.vz : Math.cos(bike.yaw) * bike.speed); }
    loose.step(dt, shared.uSnow.value); motos?.update(dt, camera.position);
    signals.update(dt);
    life.update(dt);
    crowd.update(dt);
    chaos.update(dt);
    blast.update(dt);
    fx.ride(dt, player, car, bike);
    farTraffic?.update(life.closed);
    air?.update(dt, camera, player, car, bike);
    updateSights(builder, dt, { P: player.getFocusPosition(), eye: camera.position, night: shared.uNight.value, audio, physics, player, bike, car, ask, camera, season });
    const eye = camera.position; balls?.update(dt, eye); smoke?.update(dt, eye, look.sun, shared.uNight.value); skyLife?.update(dt, eye);
    if (dogs) { const on = player.driving ? car : player.biking ? bike : player; const v = on === player ? 1.2 : Math.abs(on.speed || 0); dogs.update(dt, on.position, v); sheep?.update(dt, on.position, v); }
    if (welcomeEl.classList.contains('hidden')) {
      dialogue.update(dt);
      delivery.update(dt);
      story.update(dt);
      mom.update(dt);
      free.update(dt);
      hud.blips.length = 0;
      theft.update(dt); exotics?.update(dt); health.update(dt, dtReal);
      police.update(dt); workshop.update(dt); taxi.update(dt); busRoute.update(dt); spikes.update(dt);
      wild.update(dt); race.update(dt); rideSave(dt);
      fists.update(dt); wear?.step(dt); goals?.update(dt);
      // cars of the traffic that took a real blow stand steaming from under the bonnet
      if ((steamT += dt) > 0.11 && life?.cars) { steamT = 0; const now = life._now, f = player.getFocusPosition(); for (const c of life.cars) { if (!(c.steam > now) || !c.node.visible) continue; const p = c.node.position; if ((p.x - f.x) ** 2 + (p.z - f.z) ** 2 > 8100) continue; const n = c.len * 0.4; fx.puff(Math.random() < 0.2 ? 'engine' : 'steam', p.x + Math.sin(c.yaw) * n, p.y + 0.95, p.z + Math.cos(c.yaw) * n, 0, 1.1, 0, 2.1, 1.7); } } events.update(dt); rescue.update(dt); snacks.update(dt); treasure.update(dt); stunts.update(dt); reactions.update(dt);
      for (const u of rescue.units) hud.blips.push({ x: u.c.x, z: u.c.z, c: u.kind === 'ambulance' ? '#ffffff' : '#ff7a3a', big: 1 });
      if (!pause.open && !hud.phoneOpen) ask.update(dt);
      for (const c of police.cops) hud.blips.push({ x: c.x, z: c.z, c: '#4b8cff' });
      for (const c of police.blocks) hud.blips.push({ x: c.x, z: c.z, c: '#ff5a4b' });
      if (workshop.near) hud.blips.push({ x: workshop.near.gx, z: workshop.near.gz, c: '#ffc21a', icon: '🔧' });
      if (taxi.ride && !taxi.ride.in) hud.blips.push({ x: taxi.ride.p.x, z: taxi.ride.p.z, c: '#35e06a' });
      for (const s of spikes.list) hud.blips.push({ x: s.x, z: s.z, c: '#ffb020' });
      if (police.heli?.on) hud.blips.push({ x: police.heli.x, z: police.heli.z, c: '#bfe0ff', big: 1 });
      guide.update(dt, shared.uTime.value);
      hud.update(dt);
      watchStuck(dt);
      audio.update(dt);
    }

    const focus = player.getFocusPosition();
    { const v = player.driving ? Math.abs(car.speed) / 34 : player.biking ? Math.abs(bike.speed) / Math.min(34, bike.spec.full * 1.03) : 0; look.rush ||= 0; look.rush += (Math.min(1.2, Math.max(0, (v - 0.35) / 0.65)) - look.rush) * (1 - Math.exp(-3 * dt)); }
    look.update(dt, focus);
    city?.update(camera.position.x, camera.position.z, look._sunVec, 1, season === 'winter' ? 0.2 : 1);
    builder.updateLod(camera.position);   // no-op until the camera moved 3 m
    nightTick -= dt;
    if (nightTick <= 0) {
      nightTick = 0.35;
      builder.updateNightLights(focus);
    }
    look.render();
    if (!LITE && packer.queue?.size && ++packWait > 20) { packWait = 0; packer.step(1); }   // pictures that came during the ride; not in phone mode, there each one is a stutter
    race?.after(renderer.domElement);
  }
  requestAnimationFrame(frame);
  cityReady();
}

boot().catch((err) => {
  console.error(err);
  clock.finish(); loadEl.classList.remove('open'); welcomeEl.classList.add('hidden');
  loadText.textContent = tr(`Ошибка запуска: ${err.message}`);
});
