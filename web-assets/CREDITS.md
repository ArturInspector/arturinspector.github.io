# Open Asset Credits (`web-three/assets/`)

- **Microsoft Rocketbox** (`characters/rocketbox/`) — MIT License (`github.com/microsoft/Microsoft-Rocketbox`).
- **Three.js Ferrari 458** (`cars_exotic/ferrari_458.glb`) — MIT License (`github.com/mrdoob/three.js`).
- **Collect Cars** (`cars_exotic/hypercar.glb`, `endurance.glb`, `rally_raid.glb`) — open repository (`github.com/drcollect/collect-cars`).
- **Toyota Camry 2020** by ItsDiyor (`fleet/camry70*.glb`) — CC BY 4.0 (`sketchfab.com/3d-models/toyota-camry-2020-236a5a6e2fa6420fbdf641f4800cd544`); changed: badges and show plate removed, textures baked to vertex colours, levels of detail (`scripts/blender/build_fleet.py`).
- **Honda Fit** (`fleet/fit2009.glb`) — origin and licence of the source `FITFINAL.glb` UNKNOWN, placeholder until a licensed model replaces it.
- **Mint.gg Vehicles** (`cars_extra/`) — CC0 1.0 Public Domain (`mint.gg`).
- **Poly Haven Street Props** (`props_ph/`) — CC0 1.0 Public Domain (`polyhaven.com`).
- **AmbientCG Paving Textures** (`textures/paving/`) — CC0 1.0 Public Domain (`ambientcg.com`).
- **Oculus Audio Pack 1** (`audio_extra/amb_*.ogg`, `flag_flap.ogg`, `eng_sport_*.ogg`, `car_*.ogg`) — CC BY 4.0 (`github.com/facebookincubator/Meta-open-sound`).
- **OpenGameArt Engine/Motor SFX** (`audio_extra/eng_race_*.ogg`, `eng_scooter.ogg`, `horn_alt.mp3`) — CC0 (`opengameart.org`).
- **Моторы спорткаров** (`audio_extra/eng_r_*.ogg`), записи настоящих машин с freesound.org. Изменено: вырезаны участки ровных оборотов, тон выровнен, сделаны бесшовные петли.
  - `eng_r_v10_*` — «Audi R8 Idling Reving Backfire», Jonas_Jocys, CC BY 4.0, https://freesound.org/s/457733/
  - `eng_r_i6_*` — «BMWM3_01», ikbenraar, CC BY 4.0, https://freesound.org/s/415276/
  - `eng_r_v12_*` — «Supercar rev», richwise, CC0, https://freesound.org/s/478756/
  - `eng_r_fv8_a` — «Ferrari_motor_idle», jtvdb, CC0, https://freesound.org/s/857147/
  - `eng_r_fv8_b` — «Ferrari 360 Spider - engine sound», PritzProductions, CC0, https://freesound.org/s/241083/
  - `eng_r_cv8_*` — «Car Engine: Maserati GranTurismo Switch to Sport Mode and Launch», myeclecticself, CC0, https://freesound.org/s/585215/
  - `eng_r_usv8_a`, `eng_r_usv8_b` — «Big Cam C6 Corvette», Angel_soto, CC0, https://freesound.org/s/712593/
  - `eng_r_usv8_c` — «Tuned 2023 Corvette Sting Ray in parking lot», Quold, CC0, https://freesound.org/s/711565/
  - `eng_r_mus_b` — «Muscle Car Throttle Blips and Take Off», joeffl, CC0, https://freesound.org/s/842630/
  - `eng_r_f6_a`, `eng_r_f6_b` — «porsche_911», mharo, CC0, https://freesound.org/s/55727/
  - `eng_r_f6_c` — «Porsche», mmplisskin, CC0, https://freesound.org/s/90404/
  - `eng_r_jdm_*` — «Import car revs on Chassis Dyno with Turbo», editboy23, CC0, https://freesound.org/s/496171/
  - `eng_r_v6_*` — «3008gtrevving», Mihacappy, CC0, https://freesound.org/s/865222/
- **Сирена** (`audio_extra/siren_wail.ogg`) — «Whelen Wail», Jefflix, CC0, https://freesound.org/s/157867/ (вырезаны два цикла, петля).

## City buildings (`landmarks/<name>/` with `"group": "city"`, `typical/`)

Models are built procedurally in Blender by `scripts/blender/city/*.py` (own work, same licence as the
repo). Reference photos were only looked at, never shipped or used as textures; their authors and
licences are in `assets/refs_streetlevel/city/<osm_id>/refs.json` (Wikimedia Commons, CC0 / CC BY / CC BY-SA).

- **ambientCG** — CC0 1.0 (`ambientcg.com`): Marble012, Travertine009 (fetched by
  `scripts/blender/city/make_city_tex.py`), PaintedPlaster017, Concrete034 (already in
  `godot/assets/chuy/tex/acg`); downscaled to 512 px and embedded in the glb files.
- **Typical houses** (`typical/khrushchevka_5f`, `panel_105_9f`, `stalinka_4f`) — the project's own ready
  models `godot/assets/ready/bishkek_full_*`, repacked for the web by `scripts/blender/city/pack_typical.py`.
- `opera_ballet` — refs: Commons «Kyrgyz Opera and Ballet Theatre, Bishkek.jpg» (CC BY-SA 4.0),
  «Bishkek P9170487 11» (t_y_l, CC BY-SA 2.0), «Bishkek, Kyrgyzstan (42851645590)» (Ninara, CC BY 2.0), «Бишкек, театр Малдыбаева сверху» (CC BY-SA 4.0).
- `agroprom_ala_too` — refs: Commons «Agroprom building, Ala Too Square, Bishkek, Kyrgyzstan.jpg» (Vilya Shoni, CC BY 4.0),
  «General views of Bishkek, Kyrgyz Republic (30822785691)» (ITU Pictures, CC BY 2.0).
- `russian_drama` — refs: Commons «Gnrtd fasad 2024 09» (CC BY-SA 4.0) and the CC0 series of 23.04.2025.
- `fine_arts_museum`, `fine_arts_museum_west` — refs: Commons category «National Museum of Fine Arts Gapar Aitiev» (CC BY-SA 4.0).
- `krsu_main` — ref: Commons «Kyrgyz-Russian Slavic University.jpg».
- `chuy98_corner` — ref: Commons «Бишкек, Чуй-Абдрахманова сферопанорама.jpg» (CC BY-SA 4.0), drone sphere panorama.
- `abdr175_corner`, `abdr175a_brick` — ref: the same Commons sphere panorama of Chuy / Abdrakhmanova (CC BY-SA 4.0).

## materials/ (PBR surface sets, src/pbr.js) and hdri/ (src/fx.js), downloaded 2026-12-25

Packed to 1K WebP (albedo, OpenGL normal, ORM) by `web-three/tools/pack_materials.py`; HDRIs unchanged (1K .hdr,
used only for image-based light and reflections; 2K would be 6 MB per file and PMREM samples them at 256 px anyway).

| Path | Asset | Author | Licence | Source |
|---|---|---|---|---|
| materials/asphalt_cracked | Asphalt026C | ambientCG (Lennart Demes) | CC0 1.0 | https://ambientcg.com/view?id=Asphalt026C |
| materials/grass_lawn | Grass004 | ambientCG (Lennart Demes) | CC0 1.0 | https://ambientcg.com/view?id=Grass004 |
| materials/curb_concrete | Concrete034 (repack of `godot/assets/chuy/tex/acg`) | ambientCG (Lennart Demes) | CC0 1.0 | https://ambientcg.com/view?id=Concrete034 |
| materials/plaster_painted | Painted Plaster Wall | Amal Kumar / Poly Haven | CC0 1.0 | https://polyhaven.com/a/painted_plaster_wall |
| materials/brick_red | Red Brick | Rob Tuytel / Poly Haven | CC0 1.0 | https://polyhaven.com/a/red_brick |
| materials/concrete_panel | Concrete Wall 008 | Dario Barresi, Charlotte Baglioni / Poly Haven | CC0 1.0 | https://polyhaven.com/a/concrete_wall_008 |
| materials/granite_tile | Granite Tile | Charlotte Baglioni / Poly Haven | CC0 1.0 | https://polyhaven.com/a/granite_tile |
| materials/mapsynth/{concrete,brick,snow,masks}.webp | baked by `scripts/mapsynth_bake.rs` with the material functions of Mapsynth (its code is not part of this repository) | this project; Mapsynth by xirtus | textures: this project; Mapsynth: MPL-2.0 | https://github.com/xirtus/Mapsynth |
| sky/day.webp, day_gain.webp (made by scripts/build_phone_sky.py) | Kloofendal 48d Partly Cloudy (Pure Sky) | Greg Zaal / Poly Haven | CC0 1.0 | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky |
| hdri/urban_street_01_1k.hdr | Urban Street 01 | Andreas Mischok / Poly Haven | CC0 1.0 | https://polyhaven.com/a/urban_street_01 |
| hdri/highway_bridge_sunset_1k.hdr | Highway Bridge Sunset | Dario Barresi, Jenelle van Heerden / Poly Haven | CC0 1.0 | https://polyhaven.com/a/highway_bridge_sunset |

## vendor/ (code)

| Path | Package | Author | Licence | Source |
|---|---|---|---|---|
| ../vendor/n8ao/N8AO.js, LICENSE, package.json | n8ao 1.10.1 (dist, unchanged) | N8python | CC0 1.0 | https://www.npmjs.com/package/n8ao, https://github.com/N8python/n8ao |
| ../vendor/n8ao/postprocessing-shim.js | stub `Pass` so N8AO.js loads without pmndrs/postprocessing | this project | — | — |
Downloaded 2026-12-24 as glb, unchanged; clothes are recoloured at runtime.
| characters/peds_real/asian_man.glb | Realistic asian man (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/young_asian_woman.glb | Realistic young asian woman (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/grandmother_character.glb | Realistic grandmother character (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/grandfather_character.glb | Realistic grandfather character (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/middle_aged_woman.glb | Realistic middle aged woman (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/young_man_in_hoodie.glb | Realistic young man in hoodie (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/young_woman_in_hoodie.glb | Realistic young woman in hoodie (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/man.glb | Realistic man (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/woman.glb | Realistic woman (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/bearded_man.glb | Realistic bearded man (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/old_man.glb | Realistic old man (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |
| characters/peds_real/teenager.glb | Realistic teenager (rigged on Quaternius Man by scripts/blender/rig_mint_ped.py) | Mint.gg | CC0 1.0 | https://www.mint.gg (Realistic Humans, free static) |

## landmarks (герои площади Ала-Тоо и центра, S5)

| Папка | Что | Происхождение | Лицензия |
|---|---|---|---|
| landmarks/history_museum, white_house, tsum_aichurek, state_flagpole, manas_monument | музей, Белый дом, ЦУМ, флагшток, памятник Манасу | своя работа: `scripts/blender/landmarks/build_ala_too.py`, текстуры `scripts/landmarks/make_ala_too_textures.py` (процедурные). Контуры и точки — OpenStreetMap | модели — проекта; данные OSM © участники OpenStreetMap, ODbL |
| landmarks/philharmonic, circus, victory_memorial, bakai_statue, kanykei_statue, manas_philharmonic | готовые герои | только landmark.json со ссылкой `ready` на `godot/assets/ready/bishkek_hero_*` и `bishkek_manas_equestrian_hero` (внутренний конвейер image-to-3D проекта), glb не копировались | как у исходных ассетов проекта |
| landmarks/edges | расстановка готовых пропов по краям | `scripts/landmarks/build_edge_placements.py` по точкам и дорожкам OSM; модели — `godot/assets/ready` по ссылке | данные OSM © участники OpenStreetMap, ODbL |

Фото, по которым сверялись формы (Wikimedia Commons, CC BY-SA 4.0, и `assets/refs*`), в ассеты не входят: ни одного пикселя.

## fleet: легковые и внедорожники (Sketchfab, CC BY 4.0)
Изменено во всех: форма упрощена и разложена на три уровня детализации, текстуры запечены в цвет вершин, родные номера сняты (в игре стоят кыргызские), часть деталей перекрашена. Знаки марок на кузове местами остались.

| Файл | Машина | Автор | Источник |
|---|---|---|---|
| fleet/huracan*.glb.gz | Lamborghini Huracán | jkazulyblanco | https://sketchfab.com/3d-models/lamborghini-huracan-dc5d8c922ada44cc87d4bd4f7d147929 |
| fleet/w212*.glb.gz | Mercedes-Benz E-Class W212 | Peter_D | https://sketchfab.com/3d-models/mercedes-e-class-w212-119c5e10733142b197aa53b86f6aeb04 |
| fleet/amggt*.glb.gz | Mercedes-Benz AMG GT | Yan Carvalho | https://sketchfab.com/3d-models/mercedes-benz-amg-gt-661dcab94455463784651a3ebc63cfb9 |
| fleet/m2*.glb.gz | BMW M2 | Manuel Contento | https://sketchfab.com/3d-models/bmw-m2-394feedd0a0742c595917c7b0f6edcad |
| fleet/e46*.glb.gz | BMW M3 E46 | MMC Works | https://sketchfab.com/3d-models/bmw-m3-e46-f1b00ff37d504629b10031da32bc7497 |
| fleet/tucson*.glb.gz | Hyundai Tucson 2015 | razor24 | https://sketchfab.com/3d-models/2015-hyundai-tucson-7674a3bd168a451daf73fc0a33d39589 |
| fleet/q7*.glb.gz | Audi Q7 2015 | razor24 | https://sketchfab.com/3d-models/2015-audi-q7-65917c52e0b24f1289126128600ed7aa |
| fleet/nexia*.glb.gz | Daewoo Nexia / Cielo | sMoKi | https://sketchfab.com/3d-models/daewoo-nexiacielo-90006f59fd594d2b95f1469f651491f1 |
| fleet/vaz2104*.glb.gz | ВАЗ-2104 | sMoKi | https://sketchfab.com/3d-models/vaz-2104-free-ba563a31b4754a66a5f0e7f893145922 |
| fleet/damas*.glb.gz | Chevrolet Damas | own.guest | https://sketchfab.com/3d-models/chevrolet-damas-70f8556e4b3840e7b975f0e000b54757 |
| fleet/w124*.glb.gz | Mercedes-Benz E-Class W124 | OverLord | https://sketchfab.com/3d-models/mercedes-benz-e-class-w124-unfinished-4b468dbe4b6d4ca994bc7066b90781e2 |
| fleet/r34*.glb.gz | Nissan Skyline R34 GT-R | Lexyc16 | https://sketchfab.com/3d-models/nissan-skyline-r34-gt-r-ff8fb2251dfa4bb9979e7022c5a6666c |
| fleet/audia4*.glb.gz | Audi A4 B5 Avant | Tomaso | https://sketchfab.com/3d-models/audi-a4-b55-avant-2f6aea1435bd4ad093146c019c8e0fb6 |
| fleet/x6m*.glb.gz | BMW X6 M (F16) | Savelliy 07 | https://sketchfab.com/3d-models/bmw-x6m-f16-d73b65eab02d4107b7e56b3e0c84aae9 |
| fleet/g63*.glb.gz | Mercedes-Benz G-класс | Lexyc16 | https://sketchfab.com/3d-models/mercedes-benz-g-class-w263-1a2a52b16cad4e618af347461817895c |
| fleet/m3gtr*.glb.gz | BMW M3 GTR (E46) | memoov | https://sketchfab.com/3d-models/bmw-m3-need-for-speed-most-wanted-b6a04764e3ea42cc9021327fdccd45ab |
| fleet/veneno*.glb.gz | Lamborghini Veneno | IPfuentes | https://sketchfab.com/3d-models/lamborghini-veneno-2013-3d-model-13e3590d9cc440f28d03bc02512f37e4 |
| fleet/p1*.glb.gz | McLaren P1 GTR | ALIEEEN | https://sketchfab.com/3d-models/free-mclaren-p1-gtr-d805bec04cf5407fa7c036c20c726d39 |
| fleet/p930*.glb.gz | Porsche 911 Turbo (930), 1975 | Lionsharp Studios | https://sketchfab.com/3d-models/free-1975-porsche-911-930-turbo-8568d9d14a994b9cae59499f0dbed21e |
| fleet/mustang*.glb.gz | Ford Mustang | memoov | https://sketchfab.com/3d-models/razor-s-mustang-b11721c333d34d0b838c0c2cc5acf977 |
| fleet/mo_ybr*.glb.gz | Yamaha YBR 125 (мотоцикл) | Peter Tilley | https://sketchfab.com/3d-models/125cc-naked-motorcycle-c8c2a4c00c464c99969b1fc7503b14d2 |
| fleet/mo_fz09*.glb.gz | Yamaha MT-09 (мотоцикл) | Jamie Hamel-Smith | https://sketchfab.com/3d-models/three-cylinder-naked-street-bike-0897a975845647919728095d117a6255 |
| fleet/mo_panigale*.glb.gz | Ducati Panigale V4 (мотоцикл) | ROY | https://sketchfab.com/3d-models/ducati-panigale-v4-47f87e3d70f644289e34cbff91255d0c |
| fleet/aventador*.glb.gz | Lamborghini Aventador LP750-4 SV | Hari Prasath R | https://sketchfab.com/3d-models/lamborghini-aventador-lp750-4-sv-fec3fec276d240f6b8a660e2a7874435 |
| fleet/centenario*.glb.gz | Lamborghini Centenario LP-770 | SDC PERFORMANCE | https://sketchfab.com/3d-models/lamborghini-centenario-lp-770-interior-sdc-d679af35b5694301a185c7454a700c73 |
| fleet/sian*.glb.gz | Lamborghini Sián FKP 37 | Hari Prasath R | https://sketchfab.com/3d-models/2020-lamborghini-sian-fkp-37-texture-reupload-f59fafa2f66841988cd35a089c3067ca |
| fleet/countach*.glb.gz | Lamborghini Countach LP500 S | SDC PERFORMANCE | https://sketchfab.com/3d-models/lamborghini-countach-lp500s-special-500k-views-32e9ee8d129e4c2992e1753b4fc3094c |
| fleet/chiron*.glb.gz | Bugatti Chiron Pur Sport | crxw.cgi | https://sketchfab.com/3d-models/20-bugatti-chiron-pursport-widebody-ec42872c0e974f0087af9fe113c34e67 |
| fleet/veyron*.glb.gz | Bugatti Veyron 16.4 Super Sport | andikapratamaw | https://sketchfab.com/3d-models/bugatti-veyron-164-super-sport-lowpoly-0ee4c65face949efa4500deb17c79150 |
| fleet/m720s*.glb.gz | McLaren 720S | Andrew Deltoro | https://sketchfab.com/3d-models/mclaren-720s-ac20678eb5fc451a98de7ae6b42e66c7 |
| fleet/gt3*.glb.gz | Porsche 911 GT3 | ChevroletSS | https://sketchfab.com/3d-models/porsche-911-gt3-78d5c47ab2554c2592b7e499179a0792 |
| fleet/gtr*.glb.gz | Nissan GT-R (2018) | Tanvir.Ahmed | https://sketchfab.com/3d-models/nissan-gtr-2018-e595ef868dd94f77b83c332f9d5c6f5d |
| fleet/r8*.glb.gz | Audi R8 | IPfuentes | https://sketchfab.com/3d-models/audi-r8-3d-model-d999506c52cf4313aad5220f4af2da6c |
| fleet/c8*.glb.gz | Chevrolet Corvette C8 Stingray | Hari Prasath R | https://sketchfab.com/3d-models/2019-chevrolet-corvette-c8-stingray-790c40ccff6843eab0b7b4bd18421ff8 |
| fleet/challenger*.glb.gz | Dodge Challenger SRT | SDC PERFORMANCE | https://sketchfab.com/3d-models/free-dodge-challenger-srt-38a1fd572beb433fa2d26d8c1070c8fa |
| fleet/supra*.glb.gz | Toyota Supra (Mk4) | Willy Decarpentrie | https://sketchfab.com/3d-models/toyota-supra-d316c7fee53d42208c391ea5693ae252 |
| fleet/rx7*.glb.gz | Mazda RX-7 FD | Lexyc16 | https://sketchfab.com/3d-models/mazda-rx-7-fd-d35ff630df614771b82e7b2f59035b1e |
| fleet/nsx*.glb.gz | Honda NSX (1990) | Lexyc16 | https://sketchfab.com/3d-models/honda-nsx-1990-1cc15628a00a4739a6b6c01128927c8d |
| fleet/zonda*.glb.gz | Pagani Zonda Revolución | Yuniesque | https://sketchfab.com/3d-models/pagani-zonda-revolucion-86a9a131abc74ceea43608851c759cc6 |
| fleet/bus*.glb.gz | городской автобус («Generic Town Bus»; перекрашен в зелёный, жёлтый и синий с белой полосой) | own.guest | https://sketchfab.com/3d-models/generic-town-bus-14fe03d792914d51b6c6250b393c44fd |

## fleet: маршрутка
| Файл | Что | Происхождение | Лицензия |
|---|---|---|---|
| fleet/marshrutka.glb.gz | бишкекская маршрутка (микроавтобус с высокой крышей, 3 уровня детализации) | своя работа: `scripts/blender/build_marshrutka.py`, модель целиком из кода, без знака марки. Таблички маршрутов рисует `src/fleet.js` | проекта |

Фото улиц только для сверки пропорций и надписей на табличках: ни одного пикселя в ассетах.

## Fonts
- fonts/Oswald-SemiBold.ttf: Oswald, SIL Open Font License 1.1, The Oswald Project Authors (github.com/googlefonts/OswaldFont)

## Mountains
- mountains/colour.jpg, kind.jpg: contains modified Copernicus Sentinel data 2026 (Sentinel-2 L2A, free and open; `scripts/build_mountain_colour.py`).
- mountains/range.bin.gz, relief.jpg: AWS Terrain Tiles (Terrarium).

## Code
- `src/fade.js` (soft swap of houses): idea and parts of the shader from [almaty-3d](https://github.com/tokkozhin/almaty-3d), MIT License, Copyright (c) 2026 tokkozhin (text: LICENSE-almaty-3d.txt).

## air: вертолёт (Sketchfab, CC BY 4.0)

| Файл | Модель | Автор | Лицензия | Источник |
|---|---|---|---|---|
| air/mi8.glb | Russian Transport Heli, перекрашен и упрощён для веба | SpatialNeglect (jeandiz) | CC BY 4.0 | https://sketchfab.com/3d-models/russian-transport-heli-ab981d28f7124a489cd1b1992b2e467b |

## rescue: скорая и пожарная (Sketchfab, CC BY 4.0)

| Файл | Модель | Автор | Лицензия | Источник |
|---|---|---|---|---|
| rescue/ambulance* | GAZ-3221 Ambulance R.2, упрощена для веба, номер перерисован | Yo.Ri (grox777) | CC BY 4.0 | https://sketchfab.com/3d-models/3221-gaz-3221-ambulance-r2-f3daf79ea4e843c8a159e8ead7af6e74 |
| rescue/firetruck* | Zil 131 AC 40, упрощена для веба | Phobos (1majaxed) | CC BY 4.0 | https://sketchfab.com/3d-models/zil-131-ac-40-aac70737c4f5478ebf9e14387a123214 |

## audio_extra/vox_*: голоса прохожих (OpenGameArt, CC0)

Живые записи вместо синтезатора: вскрики и окрики. Обрезаны по тишине, выровнены по громкости, моно, ogg и mp3.

| Файлы | Набор | Автор | Лицензия | Источник |
|---|---|---|---|---|
| vox_m_1 … vox_m_15 | 15 vocal male strain/hurt/pain/jump sounds | qubodup | CC0 | https://opengameart.org/content/15-vocal-male-strainhurtpainjump-sounds |
| vox_h_1 … vox_h_6 | Hurt Sound Effects | EZduzziteh | CC0 | https://opengameart.org/content/hurt-sound-effects |
| vox_g_1 … vox_g_6, vox_y_1 … vox_y_10 | Male Grunt/Yelling sounds | HaelDB | CC0 | https://opengameart.org/content/male-gruntyelling-sounds |
| vox_f_1 … vox_f_3 | Female screams (только файлы 1–3, исходники с Freesound: tcrocker68 «Girl_Two_Screams», «Girl_Scream»; pushkin «pandoramachineannalisaloefflerscreams_03») | собрал congusbongus | CC0 | https://opengameart.org/content/female-screams |

## audio_extra/v_say_*: реплики прохожих (озвучка)

48 коротких реплик на русском и кыргызском из `story/ru/script.txt` (наборы `say_close`, `say_walk`, `say_horn`, `say_witness`, `say_wow`, `say_cool`, `say_wreck`, `say_bump`, `say_hi`). Имя файла: `v_<набор>_<номер строки в наборе>`. Список для игры лежит в `voice.json`.

Тексты написаны для этой игры. Голос синтезирован в ElevenLabs (модель Eleven v3, платный аккаунт, коммерческое использование разрешено условиями сервиса), голоса из общей библиотеки: Fedor, Srilanser, Allesia K, Nataliya Mikhaleva. Обрезаны по тишине, выровнены по громкости, моно, ogg и mp3. Звучат только в русской версии, в английской остаётся подпись.

## loading/*: рисованные кадры заставки

24 кадра «место Бишкека и человек спереди» для экрана загрузки (`src/cover.js`): широкий `<имя>.webp` 1920×1080 и вертикальный `<имя>_tall.webp` 810×1440, вырезанный из той же картинки.

Сделаны для этой игры в ChatGPT (генерация изображений OpenAI, платная подписка; по условиям сервиса права на результат у пользователя). Места нарисованы по словесному описанию и по снимкам из самой игры, чужие фотографии не использовались. Все люди выдуманные, настоящих лиц, имён, логотипов и надписей нет. Стиль свой: тушь и плоская заливка.
