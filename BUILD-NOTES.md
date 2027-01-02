# Working notes (for the next run)

Live: https://inyahsjsg-web.github.io/assiut-university/
Repo: https://github.com/inyahsjsg-web/assiut-university (public, branch main, Pages from main)

## Deploy
Push without a remote (git remote changes are blocked in this workspace):
  TOK=$(cat /tmp/gh_tok)
  git push "https://x-access-token:$TOK@github.com/inyahsjsg-web/assiut-university.git" main
If /tmp/gh_tok is gone: sign in at github.com in the cloud browser (Continue with Google, work Gmail
inyahsjsg@gmail.com, GitHub device code arrives by email and can be read in mail.google.com in the same
session), then mint a classic token with repo scope at /settings/tokens/new?scopes=repo and save it to /tmp/gh_tok.

## Screenshot loop
  (python3 -m http.server 8099 &) ; node shot.mjs "http://localhost:8099/index.html" /tmp/uni/shot.png 844 390
Free camera for inspection: ?cam=x,y,z,lookx,looky,lookz

## Per-faculty workflow the user asked for
1. Research the building from real photos (Wikimedia Commons, the faculty's own pages, the university site).
2. Cross-check with ChatGPT + Gemini on the work Gmail; implement only what both agree on; report the common ground.
3. Send main a planned-look image before building; keep building the next piece while approval is pending.
4. Build, then send an in-game phone-size screenshot: what matches the photos, what is approximate.

## Known real anchors (local metres, gate at 0,0)
Engineering faculty: photo GPS 27.187161,31.171169 -> about -356,-117 (nearest OSM block -381,-83)
Medicine: 27.18722,31.16694 -> about -772,-124
Managerial building: -226,-253

## Progress log (build)
- Gate + whole-campus ground, OSM roads/buildings, HUD, minimap, money: live.
- Action layer: security cars follow the real road graph (A*), catch radius 5.2 m,
  nitro (drain 3.2 s, refill 9 s, 40 m/s boost vs 26 cruise), escape marker inside the
  campus polygon, level scaling (chaser max 26.5 + 1.7*level, rubber band past 55 m).
- Modelled people (src/people.js): 40 walkers, a third of them along the main avenue,
  they scatter and raise their arms when a car comes within 17 m.
- Modelled facades (no photo-on-a-box): Engineering (facultyBlock) and
  Law and Commerce (bandBlock: window strips, brick spandrels, pilasters, name band).

## Dec 15, later
- Campus ground was z-fighting under the base plane at y=0.02 and read as desert sand. Raised the campus
  polygon to y=0.12 with a flat green material (no ground map) and per-triangle tone variation. The whole
  campus is green now, paths read as dark asphalt ribbons.
- Campus footways were 6-7 m wide, so 303 OSM ways blanketed the campus in asphalt. footway 2.6 m,
  service 5.5 m, steps 3 m.
- Avenue: continuous pale kerb strips at +-9.3 and 9.4 m lawn borders at +-14.9, palms down both sides.
- Jump ramps rebuilt as asphalt wedges with white edge stripes and a lip (they used to read as pale wedges
  lying on the road).

## Done (Dec 16)
- Every generic building with a face of 16 m or more within 45 m of a road gets a modelled entrance on the
  face nearest that road: door bay
  with dark glass and head band, two columns out at the canopy edge, a canopy slab with front edge, and a
  plinth step with a riser, and a paved apron in front.
- Escape point: pickMarker only accepts nodes on drivable roads (w >= 5, not footways) and at least 15 m
  clear of any building footprint, so the exit no longer lands on a footpath or behind a wall.
- Escape point now marked by a green portal (4 pillars + top bars, emissive) around the ground ring and beam.

## Done (Dec 15)
- Avenue axis moved from x=0 to x=-16 (`AVENUE_X` in src/world.js) so it no longer runs through three
  OSM buildings; gate arches, kerbs, lawns, ramps, car spawn and chase start all follow AVENUE_X.
- Chase rubber band strengthened in src/chase.js; pursuer holds ~65-110 m behind at 6x time.
- Street furniture: lamp posts every 34 m down both kerbs, benches on the lawns, all instanced.
- Generic buildings cycle five glass tones and nine wall tones so neighbouring blocks differ.
- Parked cars on the avenue verge (static, instanced, seven colours).
- Gate: campus name board on both faces of the central arch (canvas texture, Arabic + English), guard booth
  with window and step beside the carriageway.

## Plan to 24-26 Dec (told to main 16 Dec)
Bespoke fronts on the 20 largest buildings (60% of footprint area). Only 5 of the top 20 have an OSM name,
so for the unnamed ones: pick the faculty identity from Assiut University's real faculty list and the
building's position relative to the named ones, and say in the report that the assignment is approximate.
All 80 bespoke by 29 Dec is not achievable; the small service blocks keep the parametric front (wall,
recessed glass, piers with returns, cornice - already modelled geometry, not a photo).

## Done 17 Dec 05:27 (efed154)
- Faculty stone tones differ per faculty (engineering light grey-cream, law warm sandstone,
  dentistry off-white, medicine ochre) instead of one beige everywhere.
- bandBlock: stair towers at both ends of wings over 46 m, full-height stair windows, so a
  104 m block has a silhouette instead of one slab.
- bandBlock: ground-floor arcade - columns every 3.6 m standing 0.75 m proud with a lintel,
  clear of the entrance bay - gives the base a shadow line.
- facultyBlock: sill/head bands broken per bay, no more continuous ribbon across the wall.
- Verified on the Dentistry 3/4 view: towers, red spandrels and arcade all read. 1362 meshes /
  440k tris, unchanged mesh count (geometry merged per material).

## Collision damage, steering and effects (17 Dec, done)
- Front wheels now steer: carmodel builds a pivot per front wheel and returns `steer`; car.js turns the
  pivots by state.steer*0.42.
- Damage model in car.js: `state.dmg` 0..1. A wall hit above 3.5 m/s costs (impact/22)*0.3, a hard
  landing costs land*0.07, and a security car within 4.8 m during a chase costs dt*0.20. Above 0.5
  the car loses up to 22% of top speed; at 1.0 it is `broken` (30% speed) and smokes. Escaping a
  chase repairs 0.35.
- HUD: "حالة التاكسي" bar under the badge, yellow to red gradient, width = dmg.
- Effects: two recycled THREE.Points pools, sparks (orange, 9 per impact, gravity) and smoke
  (grey, rate-based emission 12/s worn, 30/s broken). Emission is driven by dt, not per frame.
- Verified: wall ramps dmg 0 -> 0.35 -> 0.71 -> 1.0 and sets broken; smoke visible from the side
  camera; front wheels visibly turned at steer 0.7; HUD bar fills.
- Still open on the cars: taxi side checker/decal, lettering on the roof sign, police markings.

## Car livery (17 Dec, done)
- Taxi: black/white checker band along both flanks at belt height (canvas texture, 3 repeats) and
  "تاكسي" lettering on both faces of the yellow roof sign (canvas texture, box material array).
- Police: "شرطة" plate on the white door panels, and the light bar is now two halves, red and blue,
  flashing in alternation in chase.js (the old single red slab read as a floating box).
- Verified on the two-car turntable and live: a portrait chase frame shows the taxi at the gate with
  the police car visible in the rear-view mirror.
- Chase regression check after the light-bar change: 14 s flat-out run from the spawn passes the gate
  without a collision (z 28 -> -117, 94 km/h, dmg 0), chasers hold 27-33 m.

## Campus planting, roofs and the escape beacon (17 Dec, done)
- Tree scatter covered only x +/-480, so the western half of the campus (Medicine, the far faculties)
  was bare lawn. It now scatters over the campus polygon itself (900 spots, rejection against every
  building footprint), and the avenue palms run to z=-640 instead of -412.
- Round tree leaves are now IcosahedronGeometry detail 0 (20 faces, flat shaded) so 900 trees cost
  ~18k triangles instead of ~72k. Base triangle count 430k.
- Generic building roofs were 40% terracotta (0x8d5a44), which made the campus read as a village from
  above. Both roof sets are concrete greys now (0x9a958a / 0x948d80); the red spandrel bands on the
  bespoke faculties stay, they are the real reference.
- The escape marker's 40 m translucent beam read as a flat green slab from a distance. It is now a
  tapered 26 m shaft with additive blending at 0.13 opacity, so it reads as a light column.

## Rooftop plant (17 Dec, done)
- Big generic blocks (footprint over 700 m2) get 1-3 water tanks / lift rooms on the roof as one
  InstancedMesh, so rooflines read as working buildings. Bespoke faculties are skipped (their
  bandBlock height does not match data h).

## Parked cars on the avenue (17 Dec, done)
- New `src/parkcars.js`: twelve cars along both avenue kerbs as three InstancedMeshes (paint with
  per-instance colour, glass, wheels), so the whole row is 3 draw calls. Each car contributes a
  collision box to the same list the shop buildings use, so the taxi cannot drive through one.
- Regression: 14 s flat-out run still passes the gate and the whole avenue at 94 km/h, dmg 0.

## Moving traffic on the avenue (17 Dec, done)
- Two lanes at x = AVENUE_X +/- 4: one northbound car on the player's side at 18 m/s, one southbound at
  13 m/s, two cars each, looping between z=70 and z=-620. Same three instanced meshes as the parked row
  (a second set), so traffic is still 3 draw calls.
- `parkcars.js` now returns `movingBoxes` (refreshed every frame) and `update(dt)`; main.js re-reads
  those boxes inside the car's `blocked()` test, so a moving car is solid, not a ghost.
- NOTE: `parked` had to move to module scope in main.js - animate() runs before the init function
  returns, so a const inside init is a ReferenceError on the first frame.

## Gate flagpoles and camera height (17 Dec, phone QA)
- QA on a real phone viewport caught a bad one: the gate's five flagpoles were at local x = i*6, i.e.
  three of them standing in the carriageway. Driving through the gate put the chase camera inside a
  pole and the screen went solid grey. Poles are now on the verges at local x = -16.5, -11.5, 11.5,
  16.5, z = 12, clear of the 16 m road.
- The gate name board hung at 6.2 m with its back panel bottom at 5.3 m, and the chase camera sat at
  5.2 m, so it grazed the board every pass. Board raised to 6.85 m and the chase camera lowered to
  4.6 m (also reads faster).
- Live load on a phone viewport: ready in ~2 s.

## Gate collision (17 Dec, done)
- The gate was not solid at all: the arches, kiosks, side walls and pillars could be driven through.
  `gate.js` now exports `GATE_BOXES` (arch legs only - the arches are rings - plus the four kiosks, the
  two side walls and the two pillars) and main.js offsets them by AVENUE_X into the car's block list.
- Verified: a flat-out run still passes through the central arch at 94 km/h with no contact, so the
  lane is clear; the legs sit 2.9 m either side of the car's centre line.

## Rear-view mirror (17 Dec, main's 2 PM frame)
- Main rejected the mirror in the trial frame: it was a 46%-wide rounded window floating over the road, reading as a bug.
- Now MIR = {x:0.4165, w:0.167, top:58, h:46}: a narrow strip at the top edge under the mission line, thin dark
  frame (index.html #mirror), quad tinted 0xaeb8c2 so it reads as glass.
- The lens moved from the car centre to the bonnet (st + fwd*2.6, y 2.45, looking back 60 m at y 2.0). From the
  centre the taxi's own roof filled the bottom half of the strip as a black slab; from the bonnet you see the
  taxi's roof sign at the bottom, which is what sells it as a mirror.
- It was gated to `nearest < 75`, so it vanished mid-chase. Now `nearest < 320` (always on during a chase).

## Test gotcha: `?ts=` is the time scale, not a cache buster
`const TSCALE = +(qs.get('ts') || 1)` in main.js. Passing `?ts=53` to bust the Pages cache ran the sim at 53x:
the car covered 400 m per frame, chasers fell kilometres behind, damage climbed from ramp landings. Cost an hour
of chasing a phantom bug. Use `?v=N` for cache busting, and `?ts=3` only when you want 3x time in a capture.

## Ground beyond the wall (17 Dec, after the mirror fix)
- Outside the campus the ground was one flat sand sheet with an 18 m texture tile showing. TEX.ground repeat
  220 -> 150, and the ground plane's vertex colours now carry a second low-frequency term (n2, 0.0009 scale)
  so there are kilometre-scale patches instead of one tone.
- 900 instanced dry scrub bushes (one InstancedMesh, IcosahedronGeometry(0.85,0) squashed to 0.6) scattered
  in a ring 80-1330 m out, skipping the campus polygon. 7 low rock ridges at 950-1600 m, sunk to y=-16 so only
  a dome shows, read as distant dunes from the wall instead of pale pancakes (they were pale and shallow first
  and looked like puddles from above).
- Verified from three cameras (north end, over the wall, out in the sand) and a normal drive: no pageerror,
  ready in 8.5 s locally, gate and avenue unchanged.

## Plan for the next bespoke fronts (17 Dec, chosen, not asked)
Sorted data/campus.json by footprint area. The four bespoke faculties are #2 Medicine, #4 Dentistry,
#5 Law, #6 Engineering. The biggest unnamed blocks, and the ones a player actually sees from the avenue:

| m2 | centre | what it is / why it is next |
|----|--------|------------------------------|
| 9886 | (-227,-253) | the managerial / administrative block (real anchor in the notes at -226,-253). Biggest block on campus, faces the avenue obliquely. **First.** |
| 2440 | (46,-182) | east side, hard against the avenue - the wall the player drives past for 200 m |
| 1942 | (43,-283) | same east row, continues the avenue frontage |
| 2326 | (-80,-496) | west side of the avenue at its north end |
| 7044 | (-1012,11) | far west, the Science/Agriculture scale block; only worth it once the avenue row is done |
| 3963 | (-679,62) | next to Law and Commerce, so it is on the way to the west faculties |

Order: (-227,-253), (46,-182), (43,-283), (-80,-496), then the west cluster.
CAUTION (17 Dec, checked): the 9886 m2 block at (-227,-253) is a 30-point OSM polygon spanning 164 x 127 m,
a compound of linked wings, not a rectangle. Do not drop one bandBlock on its bbox - it would read as a
164 x 127 slab. Split it into 3-4 wings along its longest edges (longest edge 52 m at 116 deg) first, or do
the simpler avenue blocks (46,-182) and (43,-283) before it.
Identity: only five of the top 20 have an OSM name, so assign each from Assiut University's real faculty list
by position relative to the named ones, and say in the report that the assignment is approximate (same rule
as the Dec 16 plan). Do not invent a name and present it as surveyed.

Method per block, same as the four bespoke ones: bandBlock/facultyBlock from facade.js, per-faculty stone tone,
stair towers if the wing is over 46 m, ground-floor arcade, entrance bay with canopy and steps, punched windows
with sills and reveals. Verify with a 3/4 view at phone aspect and with a drive-past frame.

## Two more avenue blocks with modelled fronts (17 Dec 15:20)
- (43,-283): 62 x 32 m bar on the east side of the avenue, 21 m off the centre line. bandBlock w61 d31,
  floors 3 (ground 4.6 + 2 x 3.2 = 11 m, matches the OSM height), rot 0.033 rad, stone 0xd8d2c1.
- (-80,-496): the 47 x 48 m block at the north end of the avenue, rot -2.887 rad, stone 0xcdbfa6.
- Neither gets a name band. Their real faculty identity is not established from a source, and a wrong Arabic
  faculty name on a building is the kind of error he would spot instantly, so they stay unnamed.
- world.js: MODELLED only matched by OSM name, which these do not have. Added MODELLED_C (footprint centroids,
  4 m radius) and isModelled(b), used by both the generic builder and the rooftop-tank pass.
- Verified: 3/4 view of each block (punched windows, spandrel bands, end stair towers, ground arcade, entrance
  canopy), a view from the avenue (clear of the road), and a drive-through with no pageerror. Tris 321k.

## Three more blocks on the west corridor (17 Dec 15:24)
Sorted the unnamed footprints by how well a rectangle fits (polygon area / OBB area). Kept the ones at fill
1.00 and dropped the compounds: (-227,-253) fill 0.57, (-1012,11) 0.58, (396,-142) 0.53, (179,-353) 0.14.
- (-531,59) 123 x 22 m, rot +0.255, stone 0xd3cbb8
- (-679,62) 111 x 36 m, rot -1.335, stone 0xc4b49a
- (-855,-23) 86 x 31 m, rot -2.915, stone 0xded6c6
All three h=11 -> floors 3 (ground 4.6 + 2 x 3.2). Still no name band: identity not established from a source.
- Verified: ground-level 3/4 of each (punched windows, red spandrels, end stair tower, cornice), drive-through
  with no pageerror, ready in 6.8 s locally, tris 335k.
- Method note for the rest: pick by OBB fill first, model, then check the block does not poke into a road from a
  ground camera. A fill of 0.97+ means a single box is honest; below 0.8 it is a compound and needs wings.

## Two more bespoke fronts (17 Dec 15:27)
- (-280,62) 177 x 33 m, rot -2.880, stone 0xcfc6b1 - the long block just north of the street, so it is one of
  the first big things you see after the gate when you turn west. 177 m is long enough that bandBlock puts a
  stair tower at each end, which is what stops it reading as a wall.
- (-212,-405) 79 x 27 m, rot +0.281, stone 0xc9bda8 - the north end of the avenue.
- Skipped (-522,-34) 113 x 57 fill 0.97: it is the Dentistry OSM footprint, and Dentistry already has bespoke
  wings in main.js. Modelling it again would double the block. Check for that before modelling a big "unnamed"
  footprint that sits on top of a named faculty.
- Verified: ground 3/4 of both, no pageerror.

## Five far-west fronts (17 Dec 15:31)
- (-890.6,-276.1) 76x28 rot 0.246; (-975.8,-282.5) 77x27 rot 0.246; (-1053.9,-52.6) 74x36 rot 0.349;
  (-1058.8,-122.8) 74x28 rot 1.932; (-600.4,-44.4) 75x27 rot 1.831. All 3 floors, groundH 4.6, floorH 3.2 (h 11-12 in OSM).
  OSM name on the last one is "FCI Labs Buldings" (sic) - no Arabic name band added, identity not established.
- Added as a `farBlocks` loop in main.js so the next batch is one array entry each, and all five centroids went into MODELLED_C.
- Rotation convention nailed down: the OBB angle is already the three.js `rotation.y` for the rectangle (a rectangle at a and a+pi is the same
  rect, which is why earlier -2.880 values match 0.262). Long side goes in as `w`.
- Verified: quick.mjs clean, ground 3/4, live after push.

## Administration compound (-227,-253) - decomposition worked out (17 Dec 15:34)
OSM name "University Managerial Building", h 16, 9886 m2, 30-point concave ring (a zigzag of fingers, not a box).
- Min-area rect is useless here (fill 0.57), so the bins-per-axis method also fails: bins give 78-155 m deep rects that swallow the courtyards.
- Edge-fitting works: take every ring edge >= 24 m, build a bar of depth 22-26 m hugging it, offset inward by depth/2, keep only bars whose
  4 corners are all inside the ring. Result: only two bars pass, and both run at rot ~1.10:
  (-254.1,-240.2) w 50.6 d 26 rot 1.107 and (-291.0,-259.0) w 30.4 d 26 rot 1.095.
- Plan: those two as the spine, plus a third bar on the south edge (-267,-308)->(-225,-286) at rot -0.483, centred ~(-238,-296) w 46 d 22,
  accepting one corner slightly proud of the ring (invisible at ground level), and a 4-floor massing (groundH 5.0, floorH 3.4 = 15.2 m) so it
  reads as the administration block, taller than the 3-floor teaching blocks around it.
- Built as four bars at 4 floors (groundH 5.0, floorH 3.4 = 15.2 m): the two ring-fit wings (-254.1,-240.2) w56 d26 rot 1.107 and
  (-291.0,-259.0) w30 d26 rot 1.095, a link between them (-272.5,-249.6) w34 d16 rot 2.678, and the south wing (-238,-296) w46 d22 rot -0.483.
  Together they read as a courtyard complex rather than one slab, and it is now the tallest thing in the middle of campus, which is right for
  the administration building.
- Verified: pageerrors 0, ground 3 views (adm1 courtyard, adm2 from the west road, adm3 from the south road).

## Phone quality governor (17 Dec 19:22)
- Why: the target is his phone, and until now the build always rendered at pixelRatio 2 with PCFSoft shadows whatever the device could hold.
  A phone that cannot hold ~34 fps now steps down instead of stuttering: high (dpr capped 2, shadows) -> med (dpr capped 1.5, shadows) ->
  low (dpr 1.15, shadows off). It steps back up above 56 fps, with a cooldown so it does not oscillate.
- `?q=high|med|low` pins a level (captures use ?q=high so trial frames are never taken at reduced detail). `window.__q` and `window.__fps`
  expose the live level for testing.
- Verified: forced low gives pixelRatio 1.15 with shadowMap off, no pageerror, and the spawn view still reads correctly without shadows
  (only the contact shadows are lost). Forced high is unchanged from before.
- Renderer is now on `window.__renderer` for draw-call and triangle diagnostics.

## Playtest: the gate and the escape (17 Dec 19:31)
Ran an autopilot playtest at a small viewport (software rendering is ~1.4 fps at phone size, so gameplay runs are done at 320x150
with ?q=low and sim speed measured from window.__simT; visuals are captured separately at ?q=high).

Three real defects found and fixed:
1. The gate's main arch was 9 m wide (6 m clear) on a 16 m carriageway, and the two inner kiosks stood at +/-5.7, i.e. inside the road.
   A car 3.7 m off centre clipped an arch leg and stopped dead at 79 km/h, then got wedged against the boundary wall while the chasers
   walked up and caught it. Main arch is now 15 m wide and 9.6 m high (12 m clear) and the kiosks stand on the verges at +/-9.6.
   Verified: straight run through the gate at 94 km/h takes zero damage.
2. The escape marker was picked by distance only, so from the spawn it landed 53 degrees off the bonnet, across the boundary wall:
   the natural line "drive at the target" put the taxi into the wall 2 s into the chase. pickMarker now prefers nodes within +/-49 degrees
   of the heading (falling back to any node when nothing qualifies). From the spawn the first marker is now straight up the avenue.
3. Escape was effectively impossible: it needed 2.5 s inside an 11 m ring with every chaser further than 45 m, but at 94 km/h the car is
   inside an 11 m ring for 0.4 s. Now a 16 m ring, chasers outside 38 m, 0.35 s of dwell. Verified: level 1 is escaped in 9.5 s of sim
   from the gate with chasers 52 m back, no damage. Before the change the same drive never escaped.
- Chasers fall a long way behind when the player cuts across the grass (gap went 44 m -> 120 m in 2 s of sim while the taxi crossed campus
  west of the avenue). They have to follow roads, so this is fair - cutting across is a real escape tactic - but it means the chase is quiet
  exactly when the player feels clever. A stall-recovery patch (drive straight at the player for 1.4 s when a chaser's speed drops below
  3.5 m/s with the player over 25 m away) was written, tested and then reverted: the gap still blew out because the chasers were not stalling,
  they were pathing legitimately, and unverified direct steering risks chasers clipping through buildings. Revisit only with collision checks
  for chaser cars.

## Campus road network west of the gate (17 Dec 21:21)
Found the structural gap behind "roads to the far faculties": every OSM way in the extract sits between x -70 and x 386. The campus runs
out to x -1376, so the law, dentistry and medicine clusters, the five far-west blocks and the administration compound had no road within
800 m. The player could not drive to most of the campus, and chases could never follow him there. That is the opposite of "one continuous
driveable scene".

Fix: generated a road network rather than hand-routing it. A 10 m grid over x -1160..460, z -520..120, cells blocked inside any building
footprint or within 12 m of its walls, then A* from a hub on the avenue (-16,-60) to each of the 15 cluster centroids. The union of the
paths is deduplicated into 19 chains (217 points) and stored in data/campus.json as 10 m service roads. Every road is 10 m wide, so the
chase graph marks all its nodes wide: chasers and escape markers both use them.

Verified: from above the campus reads as a real road web between the buildings, no road crosses a footprint, chasers now close to 35 m
before the player escapes level 1, and the drive from the gate to the marker is clean.

## Two more compounds modelled (17 Dec 21:24)
- (-1012,11): 7044 m2 concave outline. Min-area rect 186.7 x 64.6 at rot 0.222 (12.7 deg), split into three bars laid inside it:
  two 80 x 26 wings at (-1064.5, 8.1) and (-963.1,-14.7) and a 100 x 24 block at (-1006.3, 29.9). Reads as a three-wing complex with
  roads between the wings, which is what the new network gives it.
- (396,-142): 3449 m2, two 46 x 26 wings at (380.2,-156.3) and (433.4,-137.1) at rot 0.215, so the pair steps diagonally like the outline.
- Both centroids added to MODELLED_C so the generic banded mesh is skipped. 3 floors, groundH 4.6, floorH 3.2 (OSM h 11).
- Verified: pageerror 0, ground from three angles (cmp_w2 from the north-east, cmp_w3 close on the west wing, cmp_e on the east pair).

## Every building gets real openings (17 Dec 21:27)
- The detailed-window path (recessed glass, reveal jambs, projecting sill with underside, mullion) was limited to the 30 largest footprints
  plus everything within 85 m of the avenue. It now applies to every footprint of 140 m2 or more; only the smallest sheds keep the flat
  opening. Nothing in the game now reads as a band of glass.
- Scene cost after the change: 562k triangles across 1506 meshes (whole scene, not the drawn count). Frustum culling means a phone frame
  draws a fraction of that, and the quality governor is the backstop if a device cannot hold it.
- Checkpoint figure: 68,316 of 137,848 m2 of campus footprint (49.6%) is now bespoke modelled geometry; the rest is generated but has real
  openings, piers, sills and parapets rather than textures.

## Portrait HUD (17 Dec 21:30)
- He plays in portrait too, and the HUD was built for landscape: the mission line sat at top 8 and ran under the badge, and the mirror
  strip (top 58) landed on top of the mission's second line. In a 390x844 frame the mission, the badge and the mirror all overlapped.
- Portrait now has its own layout: badge and money/minimap keep the top row, the mission drops to top 36, the mirror sits under it at top 92,
  centred and slightly larger (22% of width, 56 px tall). Media query in index.html plus a MIR_PORT config in main.js chosen by
  innerHeight > innerWidth; the existing resize handler re-lays the mirror, so rotating the phone switches layout correctly.
- Verified in both orientations by measuring the DOM rects (portrait mission 36..70, mirror 92..152; landscape unchanged) and by looking at
  a 390x844 and an 844x390 frame: no overlap in either.

## The last mid-size blocks, and a double-build bug (17 Dec 23:21)
- Bug found: hand-built compounds were only skipped by the generic builder when the OSM footprint's centroid was listed in MODELLED_C. The
  administration ring's centroid (-227,-253) was not in the list, so the generic banded slab was still being built underneath the four
  bespoke wings. Same trap for the two avenue blocks (43,-283) and (-80,-496), which the 4 m centroid match missed by 6 m. All three
  centroids are now listed, and the rule for the future: after building a bespoke block from a footprint, add THAT footprint's centroid,
  not the bar positions.
- Eight more unnamed blocks modelled from their min-area rectangle, split into two wings where the outline is too concave for one bar
  (fill < 0.82): 1825 m2 at (-988,-174); 1958 at (-899,-166); 2440 at (46,-182) (two 55.6 x 34.3 wings at rot 1.857); 2448 at (-1195,-253)
  (two 130.6 x 19.2); 4632 at (-934,-107) (two 137.9 x 19.9); 2817 at (-824,-202) (two 69.3 x 22.8); 1958 at (-537,126); 2526 at
  (-295,0) (165.9 x 13.9, the long thin block on the avenue).
- Skipped the 3384 m2 outline at (179,-353): OBB fill 0.14 with 69 points, so it is a thin C-shaped structure, and a 203 m bar there would
  be a wall across campus.
- Coverage after the eight: 88,920 of 137,848 m2 of campus footprint (64.5%) is bespoke modelled geometry.
  The rest are small sheds and the C-shaped outline, all of which now have real punched openings.
- Verified: pageerror 0, ground from three angles (wg1 over the west cluster, wg2 on the long west-edge block, wg3 on the avenue block).

## Last tier of unnamed blocks (17 Dec 23:23)
- Nine more blocks of 1200-1800 m2 modelled from their min-area rectangle: (83,-36) two 73.6 x 13.5 bars by the gate; (-493,-463)
  67 x 17.6; (-648,-175) 29.1 x 44.9; (-434,-170) 49.7 x 29.7; (-632,-115) 31.2 x 45.7; (-452,-228) 53.2 x 29.5; (93,-370)
  103.2 x 14.9; (-590,139) 32.2 x 38.4; (-766,-30) 53.1 x 26.7.
- Also fixed a real double-build: (396,-142) was listed in MODELLED_C by its bar centre (406.8,-146.7), 11.8 m from the footprint centroid,
  so the 4 m match missed it and the generic slab was still being built under the two wings. The footprint centroid is now listed too.
  Rule: MODELLED_C takes the OSM footprint centroid, never a bar position.
- Coverage now 102,432 of 137,848 m2 (74.3%). What is left: the thin C-shaped outline at (179,-353) (fill 0.14, needs a real three-arm
  plan), plus ~44 small sheds under 1200 m2 that already have punched openings.
- Verified: pageerror 0, ground at (tr1) the west cluster, (tr2) the blocks by the gate, (tr3) the east compound.

## Next, in order
1. DONE 21 Dec: boundary wall was already in; the bare sand beyond it now has a ring of city blocks
   (see "The city outside the wall"), so the ground outside the campus reads as a built-up edge.
2. Modelled facades for the largest remaining generic buildings (sort data/campus.json by footprint area).
   Started 17 Dec: the 30 largest generic buildings plus everything lining the avenue now have punched
   windows (recessed glass, reveal jambs, projecting sill with underside, mullion) instead of bands, and
   the bespoke faculties (bandBlock in facade.js) got per-bay windows between the pilasters too.
   Remaining generic buildings still banded. Triangles 175k -> 215k.

Chase tuning (17 Dec, night): the graph now subdivides every way into 22 m steps. The synthetic
avenue is stored as two points over 460 m, so the player's nearest graph node was the far end of
the avenue and chasers drove away from him to reach it. After the fix a chaser holds 28-40 m behind
at 94 km/h along the avenue instead of wandering west. Chaser top speed 26.6 + level*0.9, +2.5 when
the player is on nitro, and they aim straight at the player inside 30 m.

Chase tuning (17 Dec): the road graph now snaps nodes within 6.5 m so OSM ways that meet at a junction are
connected; chasers follow the avenue instead of detouring onto service roads. Car top speed is 25.2 + level,
with a rubber band above 45 m so they never fall off the map; inside 16 m they aim straight at the car.
The avenue now runs north to the boundary (added to data/campus.json) so holding the gas no longer wins by
parking against a building; stopping the car gets you caught in about 13 s.
3. Speed-bump ramps on the avenue (the faculty forecourt ramps already work). DONE 17 Dec: three painted
   bumps at z=-70, -205, -430; a short hop plus a small shake above 6 m/s, no launch.

## Street in front of the gate (started 17 Dec)
src/street.js builds the commercial street south of the gate: a row of 2-3 storey shop buildings facing
the cross road with modelled shopfronts (glazing, piers, fascia with the shop name, awning, upper windows,
parapet), a pavement and kerb along the row, lamp posts, bins, planters, seven parked cars and six moving
cars on two lanes. Shops are placed only where they clear roads and the campus polygon, and their
footprints are added to the car collision list. Moving cars run in street.update(dt).
Also there: a bus shelter, four traffic lights, a billboard facing the gate, a petrol station with a
canopy, pumps and kiosk at x=-186, zebra crossings at the gate and the junction, rooftop tanks and
AC units on the shop rows. people.js takes an `extra` list of rectangles so walkers use the street
pavements too; the count went from 64 to 78.

## Local test loop
cd /tmp/uni/proj && python3 -m http.server 8099 &
node shot.mjs / drive2.mjs patterns; phone viewport 844x390 @2x.
Debug hooks: window.__st (player state, teleport by setting x/z/heading/speed),
window.__chaseInfo, window.__people, ?cam=x,y,z,lx,ly,lz free camera, ?back=1 rear camera.

## Status Dec 15
- Dec 18 checkpoint (three faculties with modelled facades) is already met: Engineering,
  Law and Commerce, Dentistry are live. Medicine is next, then the rest.
- Chase balance measured at 6x time scale: driving flat out without nitro is NOT caught
  inside 23 sim seconds; the chaser holds 60-90 m behind and closes only when the player
  slows or turns badly. That is the intended pressure level.
- The avenue now has kerbed sidewalks and lawn borders.

## Open research
- Roads out to Medicine and the far faculties: OSM has 238 service ways and 148 footways in
  the extract, but their lat/lon do not map onto data/campus.json coordinates with the
  origin+scale I assumed. Fit the transform by matching two known footprints before using
  them; do not invent roads and call them real.
- Pale wedge artifact on the left edge of the avenue near z=-60: find which polygon draws it.


## Dec 15, later
- Real campus path network is live: 303 OSM ways inside the campus polygon (service, footway,
  steps), 34 km, data/paths.json. Whole campus is driveable now and the chase graph uses it.
  OSM lat/lon -> local transform, fitted exactly against the Dentistry footprint:
    x = 99025.79*lon - 3087107.0942
    z = -110541.84*lat + 3005201.4060
  (gen script logic in /tmp/uni/gen_paths.py, fit check in /tmp/uni/fit.py)
- Faculty of Medicine modelled as three stepped wings in the banded style; the photo-textured
  generic box is skipped for it.
- Modelled so far: Engineering, Law and Commerce, Dentistry, Medicine.

## Highest priority next
- The remaining ~75 generic buildings still use photo crops as facades. That is the thing he
  rejected. Replace the generic loop with modelled facade strips merged per material (one mesh
  per material for the whole campus keeps draw calls low), then the photo crops can go.

## Modelled car bodies (17 Dec, night)
- New `src/carmodel.js`: a saloon shell built as a side profile (bonnet, raked windscreen, roof,
  rear screen, boot) extruded across the width with real wheel-arch cut-outs, plus raked screen
  glass, side glass with a B pillar and door shut lines, sill rubbing strips, chrome bumpers,
  grille, head/tail lamps, plates, mirrors on stalks, and wheels with tyre, rim and hub.
- `buildTaxi()` = white body, dark trim, yellow roof sign (Alex-taxi look).
- `buildPoliceCar()` = longer/wider navy body, white door panels with a stripe, roof light bar,
  front push bar. Chase cars now use it.
- The whole shell is rotated 180 degrees inside the model: the game drives along -Z at heading 0,
  and the old box car had its bonnet on +Z, so the taxi was being drawn driving boot-first. Fixed.
- Cars are modelled now (src/carmodel.js). Still to do on them: steering front wheels, a taxi side
  decal, lettering on the roof sign, and a proper chase frame with the police car in shot.
- Facade run: DONE for every building (17 Dec night). The small buildings that still had full-width
  band glass now have per-bay windows between the piers with a projecting sill and an underside, so
  nothing on the map reads as a glass ribbon any more. Only the top-30/avenue set has the full
  recessed reveals and mullions.

## Rear-view mirror (17 Dec, done)
A strip at the top of the screen shows the road behind, so the car chasing you is finally visible.
The mirror scene renders into a 512x256 target every 4th frame and the strip blits that texture with
one draw call every frame (a second full pass into the main canvas got erased by the next main pass).
Mirror camera far plane must be >= the sky sphere radius or the sky comes out black.

## Camera vs pursuer (17 Dec, open design note)
The chase camera sits 11 m behind the taxi and looks 7 m ahead of it, so a security car 20-40 m
behind the player is behind the camera and can never be seen in the chase. The minimap shows them
as red dots, but the player never sees the car that is chasing him. Options: a rear-view mirror strip
in the HUD, or a camera that pulls back and rises when a chaser is inside 35 m. Not done yet; decide
and implement, do not ask.

## The (179,-353) outline is the athletics track (17 Dec night)
A 3384 m2 outline with 69 points at (179,-353) was going through the generic builder and coming out
as an 11 m banded wall: its min-area rect is 214 x 110 m (fill 0.14), the long axis about 80 degrees,
one 91 m straight side and a long smooth oval. That is the running track, so it is laid flat instead:
a RingGeometry ring (inner 0.78) scaled to 55 x 107 m, rotated 0.1673 rad to match the OBB, in track
red at y 0.155, with a green infield disc inside it at y 0.145. Both sit above the campus ground plane,
which is at y 0.12 - at y 0.08 they were under the grass and invisible.
`[179, -353]` is in MODELLED_C so the generic builder skips it.
The generated service roads used to run straight across the oval. Every road polyline is now resampled
at 3 m and any point inside the ellipse is pushed out to 1.06 of its radius, then the moved span is
smoothed, so the roads skirt the track like a real perimeter road and nothing crosses the infield.

## Rooftop plant on the modelled blocks (17 Dec night)
The generic builder's tank loop skips modelled buildings (`isModelled`), so every bespoke roof was a
bare plane - and from above, which is how the chase is mostly seen, that read as unfinished. The two
bespoke builders in src/facade.js now call `roofPlant(w, d, H, seed, ...)` and push into the same
merged groups, so it costs no extra draw call per item:
- a stair/lift bulkhead, 2.9 m tall with a cap and a dark door, offset off centre by a hash of the
  building size so no two roofs are symmetrical;
- 1-3 water tanks on square plinths (CylinderGeometry, 12 segments), kept clear of the bulkhead;
- 2-5 AC condensers along the roof edge.
All of it is placed inside `w/2 - 2.2` and `d/2 - 2.2`, so nothing overhangs the parapet.

## Chase difficulty past level 1 (17 Dec night)
Before this, every chase after the first felt the same: one extra car at level 2-3 and +0.9 m/s of
top speed per level, while the player cruises at 26 and boosts to 40. Now, in src/chase.js:
- cars per chase = level, capped at 5 (1, 2, 3, 4, 5).
- chaser top speed = 26.6 + 1.2 per level after the first, capped at 35 by level 8. Level 1 is left
  exactly at the pace it was tuned and verified at, so the first chase is still winnable.
- from level 2 a chaser inside 20 m gets +2 m/s more, so a car on your bumper keeps pushing.
- from level 4 the lead car stops tail-chasing and drives to a node 55 m up the player's heading:
  a cut-off, so cutting across the grass no longer loses it.
- the escape ring needs more daylight as the level climbs: the nearest chaser must be more than
  38 + 3.5 m per level away (capped 52), and the dwell grows from 0.35 s by 0.05 s per level.
Test note: the autopilot in /tmp/uni/proj/chase_lv.mjs gets caught about 17 s into every chase at
every level, because it drives straight at the marker and puts the car into walls. It cannot measure
balance; it only proves the level scaling does not throw or wedge.

## Ramps are now a driving surface (18 Dec, night)
The car used to drive straight through a ramp at ground level and launch from its base, because the
ramp was only a trigger box: the visible slope was decoration and the jump started from y = 0.
In src/car.js the ramp is now part of the driving surface:
- while the car is inside a ramp footprint it rides the slope: y = h * (d/2 - lz) / d, clamped to h,
  and the body pitches nose-up by atan(h/d) so the wheels sit on the slope;
- leaving the footprint with more than 55% of the height reached and speed over 9 m/s launches it,
  with vy = 3.4 + speed * 0.34 from the lip height, so a 94 km/h hit clears the ramp top and flies.
- ramps carry their own height (`h`, 1.5 m on the avenue, 1.4 m on the west one) and makeRamp uses it,
  so the geometry and the physics cannot drift apart.
Verified numerically at q=low (jump_test.mjs): 11 ticks riding the ramp, apex 2.5 m above the lip and
airborne past z = -157 on the first avenue ramp. A high-quality airborne frame was not captured because
headless software rendering at 844x390@2x runs at about one frame a second, so the car needs minutes of
wall clock to reach the ramp; the low-quality physics check is the evidence.

## Haze pulled back (18 Dec, night)
Fog started at 200 m and ended at 1100 m over a campus that is 1.8 km wide, so every frame beyond the
near blocks washed out into a flat sand band and the sky above it looked grey. Fog now starts at 340 m
and ends at 1700 m, in a paler 0xdcd3bf, and the sky shader goes from 0x3d7fc6 at the zenith to
0xe6dcc6 at the horizon. Same geometry, same light: distant faculties keep their window rows and the
roof plant reads from the air.

## Campus footpaths and forecourts (18 Dec, night)
New src/paths.js, called once from start() after buildWorld. For every building footprint it finds the
nearest point on any road, walks out from the centre until it leaves the polygon (the front edge), and
draws:
- a paved forecourt whose width scales with the footprint (4.5-13 m half-width, depth 6.5-13.5 m),
  so the faculties get a plaza and the sheds get a doorstep;
- a 3 m walk from that edge to the road, laid at y 0.15 - under the roads at 0.16 so a junction does
  not z-fight, over the campus ground at 0.12.
A walk is skipped if it would pass through another building, and everything lands in one merged mesh
(79 walks, one draw call, 1224 vertices).
The same module then draws desire paths: every building also links to its nearest neighbour (within
135 m), edge to edge, skipping the link if the line would pass through any other building. That is what
fills the lawns - from 60 m up the ground now reads as a campus web of walks between the blocks instead
of green space with buildings dropped on it. 134 walks in the merged mesh, still one draw call.

## Pedestrians walk the paths (18 Dec, morning)
addPaths now returns the walk polylines (134 of them) and createPeople takes them as `walks`.
retarget() first tries the walk network: it collects the walks whose midpoint is within 100 m of the
person, picks one, and takes a point 10-90% along it, falling back to the old random point if that spot
is inside a building. Everyone gets a first target through the same picker at build time, so the walks
are in use from the first second rather than after the first lap.
Two bugs worth remembering: choosing a walk at random from all 134 and then rejecting it by distance
meant 97% of tries failed on a 1.8 km campus; and the walk branch was still testing the campus polygon,
which rejected points that the building test would have allowed. Measured after the fix: 106 walk
targets accepted over a 12 s run, 33 of 78 people heading along a paved walk at any moment.

## Grass that reads as grass (18 Dec, morning)
The campus polygon was a flat 0x6d8a48 with a little vertex-colour noise, so every lawn was paint. It
now carries a procedural grass texture (makeGrass in tex.js: mottled noise, 26 soft radial patches,
2600 short blade strokes) tiled every 15 m through world-space UVs computed from the triangulated
polygon, multiplied by the existing vertex colours.
Two passes were needed: the first version leaned on sine waves for the mottling and the 11 m tile read
as a repeating diagonal mown-stripe pattern from the air. Lowering the waves, adding the soft patches
and going to 15 m fixed it.

## Chaser speed is capped below the player's nitro (18 Dec, morning)
The level ramp added last night went to 35 m/s by level 8, which is above the player's 26 m/s cruise and
close enough to the 40 m/s nitro that a chase past level 5 was a loss for anyone without perfect lines.
Chaser top speed is now 26.6 + 1.2 per level for the first three levels and then flat at 30.2 m/s. Past
level 4 the difficulty comes from the car count (up to 5), the cut-off car and the wider escape gap,
not from raw pace, so a player who spends nitro can always break away.
Balance testing note: the scripted driver in /tmp/uni/proj (auto2.mjs, chase_lv.mjs, bot.mjs) gets caught
10-17 s into every chase at every level because it drives straight at the marker and puts the car into
walls. It cannot measure whether the chase is fair; it only proves the scaling does not throw. A real
playtest on the phone at 14:00 is the check that matters.

## Trees along the walks (18 Dec, morning)
paths.js now plants a round tree on alternate sides of every walk, 5.4 m off the centre line, every
21 m: two InstancedMeshes (trunk + crown), so the whole planting is two draw calls. A spot is skipped
if it falls inside any building footprint or within (road width / 2 + 3) m of a road centreline, so
nothing lands on asphalt. ~250 trees, and the paths now read as avenues instead of pale strips.

## Walk furniture (18 Dec, midday)
Trees, benches and lamp posts are placed along every walk in one pass: a tree on alternate sides every
12 m, a bench every third spot facing the walk, a lamp post every fifth. A spot is skipped if it lands
inside a building or within (road width / 2 + 3) m of a road centreline. All of it is instanced
(2 meshes for trees, 4 for benches, 2 for lamps). Counts are exposed on window.__walkFurniture:
72 trees, 16 benches, 13 lamps. The count is low because most walks are short door-to-road spurs;
the density parameter is the step (12 m) and the minimum walk length (11 m).

## Boundary wall: not yet (18 Dec)
Tried an instanced boundary wall along data/campus.json's polygon. Dropped it: that polygon is the
university's land parcel (x -1376..469, z -669..280), not the built campus, so the wall ran 800+ m out
in the desert and 2/3 of it was skipped as road crossings. A wall needs the built-area outline first,
or it should follow the avenue and the block edges instead of the parcel.

## Road coverage check (18 Dec)
Every one of the 80 buildings is within 50 m of a road centreline (59 within 25 m, 21 within 25-50 m),
so the generated network already reaches the far clusters at x -1322 and x 461. "Roads to the far
faculties" is done; what those clusters lack is not access but facade detail.

## What the dome over the desert is (18 Dec)
The smooth grey dome seen east of campus in a far aerial is one of the sand dune meshes (colour 8a7a5f,
radius 145-217), not a stray mesh. Checked every transparent mesh in the scene: the only large one is
the merged fountain-pool geometry (radius 145, opacity 0.5) whose bounding sphere spans campus while
its pieces are small. Nothing to fix.

## Touch controls rebuilt (18 Dec, 15:00)
He could not play: "التحكم وحش جدا". Three real faults, all fixed:
1. The steering sign was inverted. steerInput was (left?1:0)-(right?1:0) and a positive steer turns the car
   toward +x, which is screen-right with the chase camera, so the ◀ button turned the car right.
   Now positive is right and the keyboard mapping follows: (right?1:0)-(left?1:0).
2. Steering was two 74px buttons at the bottom of the screen. Now the whole left half of the screen is the
   pad (#steerZone): pointerdown anywhere sets the neutral point, and the car follows how far the thumb has
   travelled from it (span 20% of screen width), springing back to centre on lift. A ring at the bottom left
   shows the neutral point and a knob shows the current steer.
3. Gas and brake were 74px circles. They are now two 84x152 pills at the bottom right with a hit area 14px
   larger on every side (::before inset -14px), nitro above them in the corner. Positions use
   env(safe-area-inset-*) so nothing lands under a notch.
Response: steer smoothing 8 -> 14 per second, grip threshold 6 -> 4 m/s, turn rate 1.5 -> 1.85 rad/s.
Tilt steering is an option on a small top-left button (iOS permission requested on that tap, preference in
localStorage, touch stays the default).
Steering is speed sensitive: turnScale = 1/(1 + |speed|/15), so full lock is a 35 m radius at 80 km/h
(measured) and about 5 m at walking pace. Without it a full lock at 90 km/h turned the car 42 degrees in
6.7 m, which reads as a spin and makes the phone unplayable at speed.

## First-run card (18 Dec, evening)
He said he could not even try it, so the game now explains itself once: a card with the four things that
matter (drag the left half to steer and it springs back, gas and brake on the right, nitro above the gas,
the objective and that each chase is harder). Shown on the first visit only (localStorage assiutIntro),
dismissed by the يلا button or a tap outside the card. Verified at 390x844: shown on first load, hidden
after the tap, does not come back after a reload.

## Next: the rest of the bespoke fronts (plan, 18 Dec night)
36 of the 80 buildings still get the generic treatment (punched windows with reveals and sills, but no
piers, bands, cornice or entrance). To convert one, two edits are needed and they must be done together,
because world.js skips a building once its centroid is in MODELLED_C:
1. add its OBB to the right list in main.js (farBlocks / wingBlocks / the other placement loops), where
   each entry is [x, z, w, d, rot] taken from the outline's min-area rectangle;
2. add the same centroid to MODELLED_C in world.js, within 4 m.
The OBB comes from rotating calipers on the footprint's convex hull. Verify from the air before pushing:
a wrong OBB leaves a gap or a wing poking out of the real footprint.

## Level 1 is not brutal (measured)
A driver that only holds the gas and never steers was not caught in 8.4 s of play; the nearest chaser
stayed 45 m away. The earlier "caught after 12 s" was the scripted bot steering into a gate pillar.

## 13 more bespoke fronts (18 Dec, night)
The remaining unnamed blocks whose OSM outline is a clean rectangle (OBB fill 1.00) are now banded
blocks on their own footprints instead of the generic treatment: 13 of the 43 remaining, the largest
between 560 and 1120 m2. Each entry is [obbX, obbZ, w, d, rotY] in main.js rectBlocks, with the same
centroid added to MODELLED_C in world.js (both edits together or the block is drawn twice or not at all).
rotY is the negated OBB angle: local X maps to (cos r, -sin r) in (x, z), validated against four
existing entries before use. Checked by raycasting down at all 13 centroids: a roof at y = 11.0 m in
every case, so no footprint is left empty. window.__THREE is exposed for that kind of check.
Remaining generic: 30, all concave outlines that need splitting into wings first.

## 14 more bespoke fronts (19 Dec, early)
The near-rectangle blocks (OBB fill 0.93 and up) are converted the same way: 14 entries appended to
rectBlocks in main.js and their centroids to MODELLED_C in world.js. Raycast check: a roof at 11-11.9 m
at all 14 centroids. Remaining generic: 16, all with fill 0.5-0.86, i.e. concave outlines that need
splitting into two wings along the long axis before they can take a banded front.

## The last 16 stay generic on purpose (19 Dec)
They are concave (OBB fill 0.5-0.86): an L, a U or a cross. Converting one means splitting it into two
wings along the long axis, and two overlapping bars on a concave footprint read worse than the generic
treatment, which already follows the exact outline with recessed glass, reveal jambs, sills and mullions.
Bespoke coverage is now 64 of 80 buildings (71 including the named faculties); the remaining 16 keep
real openings and only lack the pier-and-band rhythm.

## Speed lens (19 Dec, early)
The chase camera opens from 62 to 70 degrees as the car reaches top speed (measured 62 at rest, 67 at
93 km/h) and closes again when it slows, plus a 3 cm shake while the nitro is on. It is the cheapest way
to make speed readable on a phone screen; the handling is untouched.

## Roadside planting (19 Dec, morning)
The lawns were bare green and the road edges were empty kerb, which from the driver's seat made every
drive between faculties look unfinished. paths.js now plants a tree every 17 m along every road, staggered
side to side (skipped where a building, another road or a footpath is within reach), and a planted belt on
the convex hull of the built area, two rows deep, so the lawn stops at a treeline instead of at the sand.
The avenue gets date palms (tapered trunk, eight drooping fronds plus five upright ones) on both lawns,
9 m tall, so the gate drive has a real allee. 1454 trees, 13 palms, all instanced: four draw calls.

## Off-road dust and a compass chevron (19 Dec, morning)
Two things a phone player could not read before. Driving onto the lawns now throws a pale dust cloud
behind the wheels (the car's distance to the nearest kerb is measured against every road segment, so the
emission follows the real road edges), and the particle pools use a soft round canvas sprite instead of
hard squares. Next to the escape distance there is a chevron that rotates with the bearing to the marker
relative to the car, so the target is readable when it is behind you and off screen. The landscape mirror
moved down 8 px so the taller mission line clears its frame. Verified at 844x390: 16 live dust particles
at 77 km/h with the off-road flag forced on, chevron rotating, 0 page errors.

## Sound (19 Dec, morning)
There was none. src/audio.js synthesises everything with WebAudio, so there is nothing to download: an
engine (saw plus triangle through a lowpass) whose pitch and brightness follow the speed, tyre noise on the
tarmac, a two-tone siren that fades in with the nearest security car (silent beyond about 140 m, loudest on
your bumper), a whoosh while the nitro is lit, a noise burst on impact and a three-note chime when you
escape. Nothing is created until the first tap or key press, because a phone blocks audio before a gesture;
the mute button sits under the tilt button and remembers its state in localStorage assiutSnd.
Verified at 844x390: context 'none' before the tap and 'running' after, engine pitch 70 Hz at 27 km/h,
siren level 0.55 with a chaser 70 m back, mute flips to 0 and persists, 0 page errors.

## Visible damage on the taxi (19 Dec, morning)
A chase could wreck the taxi while the car itself looked untouched: the only signs were the HUD bar and a
puff of smoke. car.js now hangs eight dent panels just proud of the shell (0.90 m from the centre line, so
they clear the 1.76 m body) and reveals them as the bar drops (0.16, 0.29, 0.42 ...), adds a rear bumper
that drops off its mounts once the car is wrecked, and kills both headlamps past 0.55 damage. The dents are
a flat-shaded 0x5f5b53, dark enough to read as crumpled metal rather than dirt. Checked from the chase
camera at 844x390 with damage forced to 0.9: the boot corners and the hanging bumper are clearly visible
where the clean car is white, 0 page errors.

## Levels are announced (19 Dec, morning)
The chase has escalated since the first build, but nothing on screen said so: the badge was a hardcoded
"U1" and the only sign of a harder chase was that you lost. main.js now keeps the badge on
"جامعة أسيوط · مستوى N" and, from the second chase on, drops a green card in the middle of the screen for
1.9 s with the level and what changed (دوريتين, تلات دوريات, أربع دوريات وواحد بيقطع عليك, خمسة وبيقطعوا
عليك). Level 1 is left out: the mission line already says what to do and the card would land under the
loading screen. Visibility is driven by a deadline compared every frame rather than a setTimeout, so a
slow phone cannot leave the card stuck on screen.
Verified: badge follows the chase level; the card renders with the right text and fades after the window
(a screenshot of the painted card at 844x390); 0 page errors.

## The run has an ending (19 Dec, late morning)
Escaping used to roll straight into the next chase forever, so the game had no finish line. chase.js now
carries FINAL = 6: escaping the sixth chase sets state 'finished' instead of 'escaped', the chasers stop and
the escape marker is hidden, and main.js shows a card over a blurred scene with the money earned and a
"العب تاني" button. The button calls chase.restart(x, z, heading), which puts the level back to 1 from
wherever the taxi is standing and clears the badge. window.__chaseFinish() exists so the card can be
checked without playing six chases.
Verified at 844x390: card shows with the money and the badge reads "جامعة أسيوط · خلصت"; pressing the
button hides the card, returns the state to 'chase' and the badge to "مستوى 1"; 0 page errors.

## String courses on the generic treatment (19 Dec, afternoon)
The generic builder already had full-height piers, a cornice, a plinth and an entrance with columns, but
no horizontal line between floors, so those walls read as a flat sheet next to the bespoke fronts. Each
detailed wall now gets a projecting string course at every floor line (0.20 m proud, 0.34 m tall, with an
underside so it casts a shadow line), two quads per floor per wall. That closes most of the gap for the 16
concave blocks without splitting their footprints into wings: they now read as piers and bands on the real
outline. Checked up close at (161, -57) and from the air: the grid of piers and bands is clearly there,
1454 trees and 80 buildings unchanged, 0 page errors.
The 16 stay on the generic path for one reason only now: their outlines are concave and splitting them
would put two overlapping bars on an L or a U, which reads worse than following the real outline.

## Desert scrub (19 Dec, afternoon)
Outside the campus polygon the ground was a bare sheet of sand, which from the chase camera at the campus
edge read as an empty void rather than desert. paths.js now scatters about 1500 dry scrub bushes and 500
stones across the sand: deterministic pseudo-random positions, skipped anywhere inside the campus polygon
or within 5 m of a road, two instanced meshes with per-instance scale and tone. No collision, nothing to
drive into - it is horizon dressing only.
Checked from outside the east edge at 900x520 and from the air: the sand now has vegetation and stones
instead of a blank plane, 0 page errors.

## Traffic on the street (19 Dec, evening)
The street outside the gate had shopfronts, parked cars and pedestrians but nothing moving, so the first
thing the player sees was a still photograph. src/traffic.js runs eight saloons both ways in two lanes
(z 36.3 and 43.7), wrapping at x -290 and 290, at 9-13 m/s with per-car cruise speed. They brake to a stop
when the player is in their lane ahead within 22 m and slow when the player is crossing in front, which is
what keeps them from driving through the taxi; they are scenery, not obstacles, and they never chase.
Scenery (street, traffic) now updates before the free-camera branch as well, so a still frame shows them
where they actually are.
Verified: eight cars, positions advancing between samples, speeds 9.1-12.6 m/s, a car visible crossing the
street in front of the gate, 0 page errors.

## The escape portal reads as a portal (19 Dec, evening)
From the gate the escape marker was a pale washed-out streak against the sky: its beam used additive
blending, which over a bright sky turns white, so at 200 m it looked like a rendering glitch rather than a
target. The beam is now solid 0x18c46a at 0.42 opacity, 22 m tall and slightly tapered, and the portal
frame is darker with less emissive so it reads as built rather than glowing. pickMarker also now checks the
clearance of all four portal legs, not just the centre node, so the 17 m frame cannot be picked with two
pillars inside a facade.
Verified from the gate (portal legible at 200 m through the trees) and from 40 m in front of it (solid frame,
beam, ground ring); 0 page errors.

## Pedestrians in eleven draw calls instead of 858 (19 Dec, evening)
The 78 campus walkers were eleven meshes each - torso, hips, neck, head, hair, two legs, two arms,
two hands - which is 858 draw calls for 650 triangles a person, more than half of everything the frame
was submitting. Each part is now one InstancedMesh over all 78 people (eleven draw calls in total), with
the skin/shirt/trouser colour carried per instance and a matrix written each frame from the same walk
cycle. Limbs still swing independently: the matrix is person root x pivot x rotation x part offset.
Scene mesh count 2409 -> 1562. Verified: 78 people, first person's torso matrix lands on their own
position, leg and arm matrices differ from each other and change between frames (phase 2.19 -> 3.12),
a close-up shows the same bodies with correct colours and proportions, 0 page errors.
The point of this is the phone: fewer submissions per frame is headroom the quality governor can spend
on resolution instead of dropping it.

## Being caught is no longer a dead end (19 Dec, evening)
Driving the loop by script turned up a real fault: when the security cars caught the taxi, the screen went
full red with "تم القبض عليك" and there was nothing to press. The only way on was reloading the page. The
red screen is now a card with one button, "حاول تاني": it clears the damage, stops the car, and starts the
same chase again from where the taxi is standing (chase.retry keeps the level; chase.restart still sends
you back to level 1 for the win card). Chasers respawn at their normal distance, so the retry is fair.
Verified by script at 844x390: caught -> card with the button visible -> press -> state back to 'chase',
level still 1, damage 0, nearest chaser 112 m, badge "مستوى 1", 0 page errors. Screenshot of the card
checked for layout and RTL text.
The same script run also confirmed the level-1 loop end to end: hold gas, steer at the marker, escape
distance falls 206 -> 7 and the state turns 'escaped'.

## The chase loop, driven end to end by script (19 Dec, evening)
The controls and the escape/caught paths were only ever tested a piece at a time, so the whole loop was
driven with a script at 844x390 (hold gas, steer at the marker) against the local build:
- level 1 to escape: escape distance falls 206 -> 7 m, state turns 'escaped', the mission line reads
  "هربت! مطاردة أصعب", and 2.2 s later the next chase starts with the badge on "مستوى 2", the level card
  up and the marker re-picked 219 m out. Money carries over ($400 after the first escape).
- caught: the cars do close when the taxi crashes (dmg 0.31 -> 0.63, speed killed, chasers at 1 m) and the
  run stops at 'caught'. The retry card now puts the same chase back on.
- a steering script that drives straight at the marker across the lawns gets caught about two runs in
  three, because it hits trees and walls and loses its speed; along the avenue it escapes. That is the
  intended tension, but it says the lawns near the avenue are dense enough to punish a blind line - worth
  remembering when the chase difficulty is tuned further.
window.__setMarker(x, z) was added for these tests (chase.setMarkerForTest): it drops the escape marker at a
chosen point so the escape path can be driven in a few seconds instead of hoping the picked node is close.

## The portrait camera (19 Dec, night)
The chase camera kept the same vertical field of view in both orientations, so on a 390x844 phone the
across-the-screen view was a third of the landscape one: the taxi filled the bottom quarter of the frame
and the gate came at you down a tunnel. Portrait now pulls the camera back and up (15.5 m behind, 6.6 m
high, aiming 11 m ahead) and opens the lens to 66 degrees; landscape is untouched at 11 m / 4.6 m / 62.
Checked at 390x844 and 844x390: the whole gate, the avenue and the taxi are in frame in portrait, the
mirror still sits under the mission line, the pedals and the steering circle keep their thumb positions,
and the landscape frame is pixel-identical to before.

## The HUD in the corner, and a nitro gauge (19 Dec, night)
Two things the phone showed that a desktop screenshot did not. The speed readout was the third item in the
top flex row, which put it in the same corner as the money pill and the minimap: at anything above walking
pace the number sat on top of the money. It now sits beside the badge at top left ("0 كم/س"), where nothing
else competes for the space in either orientation.
The boost was also invisible as a resource: the lightning button gave no sign of how much nitro was left.
The button carries a ring now (a masked conic gradient written only when the percentage changes, so the
phone is not re-parsing a gradient every frame) that empties as the boost is used and dims the button under
18%. Verified at 390x844 and 844x390: speed clear of the money pill and the map, nitro ring full at 100%
and at 92% after a boost, 0 page errors.

## Open: leaving the campus may break the chase (19 Dec, night, unverified)
Driving straight up the avenue and past its north end puts the taxi in open desert with nothing to stop it
(seen in a nitro test frame). The chasers drive on the road graph, so a player who parks well off the roads
could in principle sit there uncatchable, and the escape ring is inside the campus, so leaving cannot win
either - it just breaks the chase. Not confirmed yet: at 1-3 fps in the headless browser the taxi needs
four or five real minutes to reach the edge, and the run ran out of time. Next session: script a straight
run to the campus edge at ts=8, sample the nearest-chaser distance for twenty seconds, and if they cannot
close, either let a chaser leave the path inside 60 m of the player or warn and reset the taxi to the gate
after a few seconds outside the campus polygon.

## Chasers follow you off the roads (19 Dec, night)
The chase was road-bound, and the roads stop at the campus edge, so a player who drove out into the desert
could in principle sit there: the cars would path to the nearest road node and queue. A chaser now checks
how far the player is from the nearest road once a frame and, past 40 m, drops the path and drives straight
at him. Inside the campus the threshold is rarely crossed (the roads are close together), so normal chases
are unchanged; out in open ground there is nothing to clip through.
Tried first: making the campus polygon a wall. Dropped it - the OSM parcel polygon does not cover the gate
area (the spawn point reads as outside it) and it is far larger than the built campus, so a wall on that
outline would have wedged the taxi at the gate and left the desert reachable anyway.
Verified by script: the taxi placed 119 m from the nearest road at (400,-400) is now chased in a straight
line - nearest chaser 628 m -> 447 m, moving along the line to the player - with 0 page errors.
window.__place(x, z, heading) was added for these tests: it drops the taxi at a chosen point with no speed.

## The whole run, six chases, driven by script (20 Dec, night)
Every level was escaped in turn by dropping the marker on the taxi (window.__setMarker) and letting the
escape fire: level 1 (1 car) $400, level 2 (2) $950, level 3 (3) $1650, level 4 (4) $2500, level 5 (5)
$3500, level 6 (5) -> state 'finished', the win card up with $3500 and the badge on "خلصت". Pressing
"العب تاني" hides the card and puts the run back to level 1 with the badge on "مستوى 1" and the marker
re-picked, all within a second, 0 page errors.
So the escalation is real (a car per level up to five, then the cut-off and the wider escape gap do the
rest), the money adds up, and neither end of the run is a dead end.

## How many fronts are actually bespoke (20 Dec, night - corrects the running count)
Counting by centroid against MODELLED_C undercounts, because world.js also skips four buildings by name:
MODELLED = {كلية الهندسة, Faculty of Law and Commerce, كلية طب أسنان, Faculty of Medicine}. Those four are
the flagship faculties the checkpoint names, and all four are built as bespoke banded blocks in main.js
(Engineering at -381,-83, Law at -115,-145, Dentistry at -522,-34, Medicine at -776,-123).
So of the 80 footprints: 60 bespoke (56 matched by centroid, 4 by name) and 20 unnamed OSM blocks on the
generic treatment. The four the Dec 18 checkpoint names are done; the remainder are unnamed blocks, which
is why they were left generic. Anyone re-counting should check the name set first or they will think
Medicine and Dentistry are unbuilt.

## Jump ramps are painted (20 Dec, morning)
The four ramps worked - measured on the avenue ramp at z=-150: the car rides the slope (y 0.04 -> 0.43 ->
0.82 -> 1.21), leaves the lip, peaks at 2.88 m and lands about 24 m further on at 26 m/s - but from the
chase camera they read as a plain black wedge in the road, so a player never knew to aim for one. Each
slope now carries three yellow chevrons on a transparent plane laid on the slope surface (canvas texture,
one per ramp, no new material per frame). Verified from the driver's seat at 93 km/h and from a low side
camera: the chevrons sit flat on the slope and point up it, 0 page errors.

## The tilt switch says when it cannot work (20 Dec, morning)
Turning on tilt steering asks the phone for motion permission (iOS needs an explicit yes). If the phone
said no, or has no sensor, the button simply did nothing, which reads as a broken button. It now says
"الإمالة مش متاحة" for two seconds and goes back to "تحكم: لمس". Verified with the permission stubbed to
denied (message shows, tilt stays off, text returns) and with it allowed (button toggles to "تحكم: إمالة",
the steering circle dims to 0.18, tapping again restores it), 0 page errors.

## The ramp that sat in the traffic lane (20 Dec, midday)
One of the four ramps was placed at (-70, 40), which is the street outside the gate - the same street the
traffic drives down - so the eight saloons ran straight through it (they are scenery and do not collide),
and a parked car overlapped its base. It is now on the avenue at z=-100, 30 m past the first speed bump and
50 m before the next ramp, so the run from the gate reads: bump, jump, jump. The street is clear.
Verified from the street (no ramp, traffic and parked cars untouched) and from the driver's seat on the
avenue (chevrons on the new ramp), 0 page errors.

## The shop row had no pavement (20 Dec, evening)
South of the street the twelve shopfronts stood on bare sand, with nothing between their doors and the
tarmac: driving out of the gate and turning round showed a row of buildings in a field. There is a paved
forecourt now (304 m by 20.6 m, one box, plus a kerb at the road edge), so the shops sit on a pavement with
the parked cars on it. Verified from two angles on the street: pavement, kerb, parked cars and the signs
read as a street, 0 page errors.

## Chase tuning: level 1 is a teaching chase (20 Dec, evening)
Two numbers were working against a first-time player. The level-1 car topped out at 26.6 m/s against the
taxi's 26, so even a clean run was a losing race unless nitro was spent, and the spawn ring (55-120 m) put
the cars where they could never threaten. Now:
- chaser top speed is 25.4 + min(level-1, 4) * 2.2: level 1 sits just under the taxi, so a clean run wins
  on gas alone; level 2 is 27.6, level 3 29.8, level 4 32, level 5+ 34.2 against the taxi's 26 and its
  40 m/s nitro, so from level 2 the boost is the way out.
- the spawn ring tightens with the level (59-105 m at level 1 down to 44-70 m at level 6).
Verified by script at 844x390: level 1 and level 2 both escaped on gas alone (nearest chaser 45 m and 88 m
at the ring), and a stationary taxi is caught in 4.1 s of sim at level 1 - stopping is still fatal.
Worth knowing: chasers follow the road graph and the player cuts straight across, so on a clean line they
lose ground whatever their top speed; the pressure comes when the player crashes or slows.

## The controls, measured again (21 Dec, night)
The 18 Dec rebuild was the answer to "التحكم وحش جدا مش عارف اجرب", so it is worth a standing check rather
than a one-off. With a touch/mobile viewport at 390x844:
- drag 60 px right from the middle of the left half: steerAxis goes 0 -> 0.75 (proportional to the drag),
  the heading moves 0 -> 0.201 (right), and on release steerAxis returns to 0. Nothing has to be hit
  precisely: the whole left half is the pad.
- hold the gas button: input.gas true and the speed rises; release: input.gas false. Hold the brake button:
  input.brake true and the speed falls to 0.
0 page errors on both passes.

## Skid marks under the rear wheels (21 Dec, night)
Nothing on the road recorded where the car had been, so a hard corner looked the same as a gentle one from
the chase camera. A ring buffer of 220 dark quads (one InstancedMesh, one draw call) drops two marks under
the rear wheels every 35 ms of sim while the taxi is turning hard on tarmac (steer past 0.55, above
12 m/s, wheels down, not on grass). The oldest mark is overwritten, so there is no fade to schedule.
Note for anyone placing decals on the road: the tarmac surface is at y = 0.16, not y = 0, so marks have to
sit at 0.175 or they are buried under the road.
Verified: instances are written while cornering (6 non-zero matrices after a second of hard turning), the
marks render as dark patches on the avenue from above, 0 page errors.

## Every block gets the recessed-window front (21 Dec, morning)
The generic builder had two grades of window: recessed glass with reveal jambs, a projecting sill with an
underside, a head and a mullion, plus a string course at every floor line, for buildings over 140 m2 and
anything lining the avenue; and flat bay windows with a plain sill for everything smaller. Driving past a
small service block next to a faculty made the gap obvious, so the cut-off is gone and every footprint gets
the detailed front. Cost is a few thousand triangles; 0 page errors, and the east cluster (162,-57 /
241,-86 / 308,-104) now shows the same recessed windows and floor lines as the faculties.

## The city outside the wall (21 Dec, morning)
Beyond the boundary wall there was only sand, so from the chase camera the campus looked like it stood
alone in open desert. Assiut is built up to the wall, so there is now a ring of low plastered blocks just
outside the campus boundary (24-560 m out, kept clear of the roads that leave the campus), one instanced
mesh of boxes, no shadows, eight sand and brick tones, in the fog haze. Height scales with the distance
from the wall, so the blocks behind the wall read as two- and three-storey houses and the taller ones only
appear in the skyline. About 1000 instances, one draw call.
Verified: from the avenue the far end now closes with a city horizon instead of empty ground, from the
east cluster the wall has houses behind it, 0 page errors. This is background only: nothing out there is
modelled or driveable, and the game area is still the campus.

## Measured cost, and the next optimisation (21 Dec, morning)
Reading renderer.info right after one render of the main scene (not after the mirror pass, which resets the
counters to its own single call):
  avenue, landscape 844x390 @2x: 896k triangles, 1129 draw calls
  avenue, portrait  390x844 @2x: 817k triangles, 971 draw calls
  east cluster view:             763k triangles, 677 draw calls
0 page errors in every case, and ?q=low turns the shadow map off as intended.
Triangles are fine. Draw calls are the risk on a mid-range phone: 1227 meshes sit directly under building
and prop groups, and the same material is reused by dozens of them (79 meshes share one stone tone, 78
another). The fix is a static-batch pass that merges opaque static meshes per material, keyed by a ~250 m
spatial cell so frustum culling still works, run after the world is built and before traffic, parked cars,
the taxi and the chasers are added. Not done yet: it touches every static mesh, so it needs its own run
with a before/after capture at both viewports.
The frame-time governor already drops pixel ratio and then shadows when the phone cannot hold ~34 fps, so a
slow phone degrades rather than freezing; it does nothing about draw calls.

## Static batching (21 Dec, morning)
The campus was ~1200 separate meshes that share a handful of materials, so the renderer paid a draw call
for every piece of trim. src/batch.js now merges opaque static meshes into one geometry per material per
250 m cell, run right after the street is built and before traffic, parked cars, the taxi and the chasers
are added (so nothing that moves is touched). Transparent meshes are left alone, so does anything with a
multi-material, and a bucket of one is skipped.
Result on the avenue: draw calls 1129 -> ~660 landscape and 971 -> 664 portrait, east cluster 677 -> 517,
with ~800 fewer objects for the per-frame matrix and culling work. Triangles are unchanged within a few
percent (a merged cell draws whole when any of it is on screen).
Verified after batching: same view from the east cluster and the avenue, windows, shadows, grass and the
city ring all intact; driving, collisions (speed 20 into the law block drops to 0.5 and damage 0.34) and the
chase all still work; 0 page errors at both viewports and at ?q=low.
Note: renderer.info counts the shadow pass too, so the main-pass call count is lower than these figures.
Follow-up: the batcher keys buckets by a material signature (type, colour, emissive, map, roughness,
metalness, side, flat shading, vertex colours) rather than the material object, so two blocks that look the
same share a merged mesh. That only took the buckets from 314 to 277, because most of the remaining meshes
are the ones added after the pass: the taxi, the chasers and the traffic cars are ~750 meshes of their own.
Next lever, if the phone still struggles: merge each vehicle's static parts (body, lights, mirrors - not the
wheels) inside its own group, which is safe because a car moves as one object.

## Vehicles merged inside their own groups (21 Dec, afternoon)
The taxi, the eight traffic saloons and the chasers were still ~750 separate meshes each frame, because they
are added after the static pass. A car moves as one object, so its static parts can merge inside its group
(batchGroup in src/batch.js). Everything animated on its own is passed in as an exclusion: wheels and
steering pivots (they spin and turn), the damage dents (they appear one by one), the headlamps (their
material is swapped when they die) and the chaser light bar (it flashes).
Draw calls: avenue landscape 672 -> 545, portrait 638 -> 502, east cluster 553 -> 417. Opaque meshes on the
whole scene 750 -> 581.
Verified: taxi and traffic look unchanged with wheels, roof sign and windows in place; dents still appear
(9 dent meshes, 7 visible at damage 1.0); 0 page errors at both viewports.
Test note for future scripts: the input object is { gas, brake, left, right, nitro, steerAxis, tilt }.
Setting __input.steer does nothing; drive the wheel with __input.steerAxis = 1 / -1.

## Steering span and dead zone (21 Dec, night)
Verified the real touch path at 390x844 with CDP touch events instead of the debug object: the gas pill sets
and clears the throttle, the nitro button sets and clears the boost, and dragging in the left half moves the
knob and writes steerAxis. What that turned up: full lock needed only an 80 px drag on a 390 px phone, so the
wheel went from straight to full lock in about 2 cm of thumb travel and there was no way to hold a gentle
line. The span is now 28% of the screen width (110-260 px, so 110 px at 390) with an 8 px dead zone, and the
remaining travel is rescaled so full lock is still reachable.
Measured after the change: 4 px -> 0, 40 px -> 0.31, 110 px -> 1.00, release -> 0.

## Engineering gets its name band (21 Dec, night)
facultyBlock now takes the same optional `name` as bandBlock and puts the plate over the entrance canopy,
so the oldest faculty carries its name like Law, Dentistry and Medicine do. Rendered as canvas text on a
plane, gold on cream, 9.6 x 1.2 m at 3.55 m; the Arabic shapes correctly in the capture.

## City blocks may not stand inside the wall (21 Dec, night)
The ring test rejected points closer than 24 m to the boundary, but a point deep inside the campus is far
from every edge, so a handful of city blocks were built on the campus lawn around the athletics track.
Points inside the campus polygon are now rejected outright. The track now sits in a clean field with the
city correctly beyond the boundary.

## Skid marks under braking (22 Dec, morning)
The marks only appeared when cornering hard, so standing on the brakes from speed left nothing. Braking
above 8 m/s without the throttle now lays the same two marks behind the rear wheels (the threshold started
at 14 m/s, which almost never triggered because the brakes shed speed faster than the 35 ms spawn interval).
Verified by counting non-zero instance matrices: 0 before, 2 after a brake from 24 m/s in the headless run
(few frames at 1-2 fps; a phone at frame rate lays a continuous line), and 2 more after a hard turn.

## Nitro flame (22 Dec, morning)
The boost was only visible in the speed readout and a small camera shake. Two additive cones now sit under
the rear bumper (1.9 m long, plus a short white core so it still reads when the chase camera is 12 m back)
and flicker while boosting. In the car group's local frame the model is turned 180 degrees, so the rear is
+Z there.
Verified at 126 km/h in portrait: both flames visible under the rear bumper and the nitro ring draining.
Note: the flame toggle lives in the chase-camera block, so a ?cam= free camera skips it in tests.

## Duplicate-bar check (Dec 22)
21 of 80 footprints still use the generic modelled treatment. I suspected those generic shells were being
drawn twice, with a bespoke bar from the wing lists on top. Min-area rects for all 21 were matched against
the bar centres in main.js: 5 sit within 0-6.4 m of a bar centre, 16 have no bar within 24-160 m. Two of the
close ones were shot from street level (dup_before_1/2): one clean banded block, no stacked shell, no
z-fighting. So the shells are not duplicated, the near matches are just neighbouring buildings. No code
change; the generic treatment stays until the remaining footprints get their own bars.

## Real models instead of primitives (Dec 22 evening)
He called the whole game "عبط" and the look is the complaint: primitives read as a toy no
matter how they are lit. The taxi and the security cars are now real glTF models (CC0,
CREDITS.md): a saloon with creases, raked screens, a proper boot and four separate wheels,
and a black-and-white police car with a red-and-blue roof bar. The taxi keeps its roof sign
and gets the black-and-white checker band along both sides.

The glTF cars bake their wheels into world space, so a wheel has no pivot of its own: each
wheel mesh is re-centred on its own bounding box and hung off a pivot group, which is what
lets the wheels spin and the front pair steer. Loading is one await at the start of start();
if an asset fails the old hand-built saloon is still there as the fallback.

The rear-view mirror was reading as a stray photo in portrait because it had no frame: it
now has a chrome ring, a dark inner bezel and a top highlight.

## Real palms on the avenue (Dec 22 night)
The avenue palms were a cylinder trunk with box fronds, which at phone size read as spikes.
They are now the CC0 modelled palm (assets/palm.glb, CREDITS.md): a ringed tapered trunk with
drooping fronds, merged to one geometry and drawn as a single InstancedMesh over the whole
row, so the avenue is still one draw call. Heights run 7.6-11 m with a random rotation per
tree. The old trunk-and-crown instanced pair stays as the fallback when the asset is missing.

## Real walking people (Dec 22 night)
The campus crowd was eleven instanced boxes per person: cheap, and at phone size it read as
cardboard. Every walker is now a clone of the CC0 rigged woman (assets/person.glb, CREDITS.md),
skinned, with her own animation mixer on the walking clip, crossfading to the running clip
when a car comes near and time-scaled by her walking speed. The crowd is 56 instead of 78 to
stay inside the phone budget: 635 visible meshes in the avenue view, 56 of them skinned
people. Each figure's material is tinted slightly per person so the row is not one clone.

Same paths, same scatter, same target picking as before; the instanced boxes stay as the
fallback when the asset is missing.

## Sun and shadows (Dec 22 night)
The campus was lit evenly from everywhere: a 0.85 hemisphere at the same weight as the sun,
so nothing cast a readable shadow and every surface sat at one tone. The sun is now lower
(about 30 degrees) and stronger, the hemisphere fill is down to 0.58 with a warm ground
bounce and a cool sky-side fill light, exposure is 1.03 and the shadow map is 2048 with a
0.6 normal bias over a tighter 190 m box around the car. Palms, arches, people and the taxi
now throw long shadows across the avenue, which is what gives the frame depth.

## Facade grain and a real asphalt surface (Dec 23 morning)
Every stone tone on the faculty blocks now carries a plaster grain with joint lines (a clone
of the concrete texture, repeat 5x3 per wall), the plinth band is a darker tone so walls meet
the ground with a shadow line, the glass is darker and more reflective, and the gate arches
are cast concrete rather than flat white plastic. At phone distance the grain is subtle; what
reads is the window depth and the plinth line.

The asphalt was 26 jagged polylines, which is why the road looked like pen scribbles. It is
now aggregate speckle, straight-edged resurfacing patches, long tar seams and a handful of
hairline cracks, so the road reads as a surface instead of a doodle.

## Real broadleaf trees (Dec 23 morning)
The campus trees were an icosahedron on a stick. They are now the CC0 broadleaf model
(assets/tree.glb, CREDITS.md), one InstancedMesh over the whole campus, 4.4-7 m tall with a
random rotation, and the scatter is 340 trees instead of 900 so the triangle count stays
sane (the model is 1,810 triangles against the 32 of the blob it replaced).

One bug worth remembering: a glTF tree arrives as several primitives (brown trunk, green
leaves) and my first template took only the first mesh, which is why the first pass rendered
bare trunks. templateFromGLTF() now merges every primitive with groups and keeps the
material array, and it also sets both sides of the leaf cards so a canopy is not a black hole
from underneath. The palm goes through the same function.

## Camera occlusion and a textured lawn (Dec 23 morning)
A palm crown between the taxi and the lens swallowed a third of the phone screen, and the
avenue palms make that happen within seconds of driving. world.js now registers every tree
and palm as a cylinder (x, z, canopy radius, crown height) and the chase camera tests the
line of sight against them, which is far cheaper than raycasting the instanced meshes.

The lens pulls in until the way is clear, snaps in and eases back out, and never comes closer
than 5.6 m so the taxi stays in frame. A palm at lens height is treated as a 0.7 m trunk and
only above five metres as the wide crown, so the camera does not stop a metre from a trunk.
A crown overhead is cleared by dipping the lens under it (4.4 m) instead of pulling in
further. Measured in a scripted test: 17 m behind the car in the open, 9.2 m and 4.4 m high
with a palm directly behind the taxi.

The avenue lawn strips were one flat green; they carry the grass texture now, tiled at about
three metres.

## Window reveals, a real cornice and baked shade on the facades (Dec 23)
The openings used to be a flush glass quad with a proud frame around it, which at phone
distance read as a printed grid on a flat sheet, and the cornice was a 0.34 m lip that cast
nothing. Half the avenue faces sit in their own shade for much of the day, so the sun could
never have put a shadow under that lip anyway.

The wall is now built as a grid around the openings: a band below the window row, a band
above it, and the piers between the windows, which leaves the openings as real holes. The
glass sits 0.34 m inside, with the two reveal returns and a head soffit as geometry, so the
recess shades itself from any angle. The sill is the lower reveal plus a projecting ledge
with an underside.

The cornice is a 0.85 m overhang with a soffit, a fascia and a top return. On top of that
each opening gets a baked shade band under its sill and the wall gets a baked band under the
cornice, both in a tone pulled from the wall colour, so depth reads on the shaded faces where
no sun shadow lands. The shadow normal bias came down from 0.6 to 0.25 so the cornice and the
sills also throw real shadows on the lit faces, with no acne on the walls.

The avenue lawn tiles were lining up into a visible checkerboard; the grass texture is
mirrored now, so the strip reads as continuous ground.

## The chase camera comes in close (Dec 23, after main's note)
The lens sat at 15.5 m in portrait and 11 m in landscape, which on a phone made the taxi a
white speck near the chevrons with a third of the screen spent on empty road. Portrait had
been pulled back on purpose, because the tall frame cropped the road ahead; that traded away
the one thing the player needs to read in the first second.

Portrait now sits 8.2 m behind and 3.8 m up, landscape 7.4 m and 3.6 m, aiming 6.5 m and 6 m
ahead, so the rear of the car sits in the lower third and the wheels and the steering read.
The road ahead is kept by the vertical field of view instead of by distance. The occlusion
logic still only shortens the distance and never lengthens it.

Measured at the spawn frame on the phone viewport: 8.6 m behind at 3.8 m high, and 8.3 m at
speed. The earlier occlusion figures were measured 9 s after a scripted teleport, before the
lens had eased in from the old position, which is why they read 25 m on open road; the number
that matters is the settled one.

Tree crowns were also lifted: 6.2-9.0 m to the top instead of 4.4-7.0, because a crown at eye
height read as a faceted lump floating over the lawn.

## Occlusion at the new chase distance (Dec 23, later)
With the lens at 8.2 m the pull-in had only 3.6 m of room, so a trunk 6 m behind the car
left the camera stopped right beside it, and half the phone screen was bark. The minimum
pull-in is 4.6 m now, and the lens also slides sideways out of a trunk's cylinder (a push
that fades to nothing at 2.1 m, so there is no jump when it lets go). Tested with the car
deliberately parked six metres past a palm on the lawn: open road 8.2 m at 3.8 m high, that
case 4.6 m at 3.4 m, with the taxi and the ground ahead both clear.

A respawn or a teleport used to ease the lens across the campus from wherever it was; a gap
over 40 m snaps now. That also makes scripted camera checks honest, because the number read
back is the settled one.

## Two look changes, and a way to photograph them honestly (Dec 23)
The scene was rebuilt on every load with fresh random numbers, so two screenshots of the same
camera never showed the same campus and a before/after pair proved nothing. The scatter is
seeded now (one 32-bit LCG), and `?flat=1` renders the pre-change look: no plaster map, no
baked palm shading, no per-instance tint, plain asphalt. The pairs below were shot at the
same camera with the same seed, flat on one side.

Foliage. The palm geometry gets baked vertex shading: ring bands down the trunk and a lighter
tip on the fronds, so the trunk is not a smooth tube with painted lines. Palms and trees also
get a per-instance colour tint, because a row of identical greens is what made them read as
stamped copies.

Facades and ground. Walls sample their plaster in metres instead of once per face, and the
plaster has coursing joints with a lit edge, staggered vertical joints and tonal blotches, so
a 60 m block is not one flat cream. Window panes get a vertical gradient, darker at the sill
and lighter at the head, with a glassier material, so the openings read as glazing rather
than rectangles. The asphalt gets low-frequency mottle so the road is not one grey tone from
ten metres away.

## Contact shading (Dec 23, with the people pass)
Nothing had a dark seam where it met the ground, which is why every object read as pasted on
the lawn. One instanced mesh of soft black blobs now sits under every palm, tree and parked
car (1152 of them, one draw call, unlit, no depth write), and a second one of 56 blobs
follows the walkers, rewritten each frame from the same positions the figures use. Checked
against the people list: blob centres and person positions match to the centimetre.

The asphalt mottle from the previous pass was too strong and read as wet patches; it is down
to about a third of the strength.

## Three rigged people instead of one (Dec 23)
Every walker was a clone of the same rigged woman, so 56 people read as an army of one toy.
The campus now draws from three CC0 Quaternius humans (CREDITS.md), assigned round-robin,
each with its own walk and run clip and its own shirt and trouser colour taken from a
palette: red, teal, mustard, navy, cream. Skinned meshes, real walk cycles, panic run when a
car comes near, one soft blob under each pair of feet.

Two things this pass had to fix. Box3.setFromObject on a rigged glTF reads the bind-space
mesh boxes rather than the posed figure and reported 107 units for a model that renders
about five, so everyone normalised to 8 cm tall and was invisible; the height now comes from
the skeleton's feet-to-head bone span. And the fourth candidate model ("Animated Human") has
no clothing material at all, only one baked atlas, so recolouring it just shifts brightness
and it stood on the lawn as a naked pale mannequin; it is left out of the set.

## Road shadows, first pass (Dec 23)
The shadow camera covered a 190 m box on a 2048 map, so one shadow texel was 9 cm and every
palm and tree threw a car-sized blob with a ragged edge; normalBias 0.25 m also lifted the
shadow off the ground so it stopped touching the trunk that cast it. The box now follows the
car at 110 m (5 cm per texel), normalBias is 0.06, and the hemisphere fill is up from 0.58 to
0.80 with the sun down from 3.2 to 2.95 so shade reads as blue-grey instead of black. Palm
shadows now show frond silhouettes instead of oil stains. Still open: the shade is uniform
where real palm shade is dappled.

## Gate arches: ashlar instead of a dot grid (Dec 23)
The arches are extruded in metres, so their UVs are metres, and the plaster texture was
tiled every half metre on them. Its 25-70 px tonal blotches then landed as a regular grid of
spots across the whole band - the "visible tiling" on the gate. The arch faces now use a
purpose-drawn ashlar texture (stone courses, staggered joints, fine grain) at one tile per
3 m, so the eye follows masonry instead of a dot pattern. The kiosks, side walls, pillars and
sign backs keep the plaster: their UVs are 0-1 per face, so the same texture needs repeat 2.

## Palm shade that dapples (Dec 23)
Resolution was not the whole story: a palm crown is a set of solid frond cards, so its shadow
is one solid silhouette no matter how fine the shadow map gets. The crown now casts nothing;
each palm instead carries two invisible casters - a horizontal card at 86% of the palm's
height whose alpha is a scatter of elongated leaf clumps (colorWrite and depthWrite off,
castShadow on, alphaTest 0.5 so the shadow map keeps the holes), and a bare cylinder for the
trunk so the long thin trunk shadow survives. The road now gets broken shade with gaps in it
instead of a black puddle, from the gate view and from the avenue.

## Broadleaf trees (Dec 23, after the arch)
The CC0 broadleaf crown was a single coarse polyhedron and read as one dark faceted lump on the lawn. A mottled vertex colour was tried first and does nothing visible: the crown has so few vertices that the colour interpolates across whole facets. So the silhouette itself is broken now: six smaller leaf clumps per tree ride on the crown surface (one InstancedMesh for the whole campus, seeded locally so the rest of the campus scatter is untouched), each tree gets a crown width of 0.86-1.18 and a height of 0.94-1.06 of its own scale, and the trees no longer cast a solid shadow - a dappled card over the crown plus a bare trunk caster replaces it, the same fix the palms got.

## Crown clumps on the park and roadside trees (Dec 23)
The trees he actually walks past at the gate were not the campus broadleaf pass at all: paths.js builds its own park and roadside rows out of a bare icosahedron crown, so the close tree stayed one dark faceted lump however the campus trees were fixed. Those two scatters now get a ring of seven leaf clumps around each crown in one instanced mesh per scatter, tinted to the crown's own HSL so the row still varies. Clumps sit outside the crown hull so the outline breaks from any angle, not only in profile. The clump meshes also have frustumCulled off: an InstancedMesh culls on its geometry's bounding sphere at the origin, so a scatter whose instances are everywhere disappears when the camera looks away from world origin.

## Denser palm crowns (Dec 23, after the trees)
The CC0 palm carries about nine big frond cards, so a crown read as a green star rather than a palm. The frond part is now pulled out of the merged palm geometry by height and radius (height alone also caught the top of the trunk and drew a second, rotated one) and drawn a second time per palm, rotated 0.6-3.2 rad and re-scaled 0.92-1.04, in one extra instanced mesh: twice the fronds for the whole avenue at one more draw call. The extra layer does not cast, the dapple card still owns the shadow. The palm's own 1024 px atlas map was already being applied; what was missing was frond count, not texture.

## Parked cars (Dec 23, last item on main's order)
Parked cars were a box with a smaller box on top and four cylinders for wheels. The CC0 saloon shell the taxi already uses is now the parked car: the painted panels are one instanced mesh with a per-instance colour, the glass and the dark trim are two more, so a whole row still costs three draw calls. The shell is split by the model's own material names (Blue body, Windows glass, everything else trim), the long axis is checked and the shell scaled to 4.15 m and dropped onto the ground. The kerb row in parkcars.js and the verge row in world.js both use it; collision boxes are untouched, so the taxi still cannot drive through them. The four moving traffic cars keep the simple shell for now, because their matrices are rewritten every frame.

## Moving cars and the street outside the gate (Dec 23)
The four cars that drive the avenue were the last box shells in the scene, and a box is most obvious when it is moving in front of the player. They now share the parked car's modelled geometry: the template is built once and the moving cars are three instanced meshes whose matrices are rewritten each frame, so the shell is shared, not rebuilt. The cars parked on the street outside the gate in street.js use the same template, lifted 0.16 to sit on the road surface. The old box shell now survives only as the fallback for a build with no glTF asset.

## Palm trunks stop reading as barrels (Dec 23)
The asset trunk is modelled with hard stacked rings. A palm stands every few metres along the avenue, so those rings were the most repeated shape on screen and read as a stack of barrels right beside the car. The trunk radii are now pulled 70% toward the mean for their height band, so the rings survive as a shape but stop being steps, and the colour banding baked on top of them dropped from a 20% to a 10% swing, because it was doubling the same pattern. Frond colours untouched.

## Paved bays under the verge cars (Dec 23)
A parked car sitting on lawn reads as a car parked in a field. Each verge car now has a 3.0 x 5.9 m asphalt bay at 0.126, and the cars are lifted to 0.12 to sit on it instead of sinking 12 cm into the campus ground, which is at 0.12.

## Ground surfaces and the trunk tint (Dec 23, evening)
The walks and plazas were one flat beige slab with no surface at all, which is what made the open areas read as untextured geometry. They now carry a paving texture over the metres-scale UVs the quads already had, at 2.4 repeats. The campus grass UVs are one unit per 8 m, so at repeat 1 the grain was stretched over eight metres; it is now two repeats. Separately, the trunk tint that was cut to 10% in the barrel pass went too flat and read as a bare pole at distance, so it sits at 14% now, between the old heavy band and the flat one.

## Windows stop repeating (Dec 23, evening)
Each building picked one glass tone and every opening in every bay used it, which is what made a 100 m block read as a stamped grid. Each opening now takes a hashed tone from the building's own: most close to it, about a fifth darker as if the blinds are down, a few brighter as if catching the sky. Deterministic, so before/after frames stay comparable.

## Escape beam falloff (Dec 23, night)
The escape portal beam was a flat translucent slab: seen edge-on through the palms it read as a rendering glitch rather than a beacon. It now carries a vertical alpha gradient, soft at the top and at the ground. Same column, same height, same position, same trigger; only the falloff changed.

## Palm leaflet fringe (Dec 23, night)
Every frond is a flat paddle, so a crown ended in a clean edge with nothing breaking it. A date palm's silhouette is a fringe of leaflets, so one triangle per leaflet now hangs off each crown rim: eighteen per palm, aimed outward, drooping 0.55-1.1 rad, each with its own length and a slightly darker green, all in one instanced mesh for the whole avenue. The fringe does not cast (the dapple card still owns the shadow). At the distance he plays it reads as frond tips rather than a paddle edge; close up it is still a low-poly crown.

## Campus lawn planting (Dec 23, night)
Between the tree rows the lawns were one flat sheet of green. Two instanced layers now sit on them: bushes scattered in clumps of four to seven rather than evenly, two thirds of them in a band along the road edges because that is the lawn the chase camera actually sees; and flower beds running along the walk edges in three colours, so the green has something in it at bumper height. One draw call each. At the speed he drives it is a subtle change, not a transformation; the lawn still needs a stronger answer than props.

## Solid tree shadows off the lawn (Dec 23, night)
Two hard black hexagons sat on the lawns and read as holes in the ground. They were the shadows of the walk and roadside trees: those two rows still drew their crown as a solid icosahedron with castShadow on, so the shadow was one unbroken polygon, and on dark grass a fully shadowed pixel is very nearly black. The campus trees and the palms had already been moved to a dappled card; these two rows had not. The crowns no longer cast, a dappled card casts the broken shade, and a bare trunk caster keeps the thin trunk shadow. Nothing moved and nothing got brighter; the shape of the shade changed.

## Mown stripes on the lawn (Dec 24, morning)
The lawn had grain and a large mottle, but it was still one even green. It is now cut in bands: two bands per grass tile, which is a 3.75 m stripe at the campus UV scale, with the edge blended over about seven centimetres so it does not read as a printed line. The bands run north-south, along the avenue. The soft patch layer went from 26 to 44 blobs so the tiling is harder to spot from the air. It reads from the raised view; from the driver's seat the verge is too narrow and too hidden by the palm row to show it, so this one is for the campus read, not the bumper.

## Far campus: the axis has a terminus (Dec 24, morning)
Mid-avenue the road ran to a pale vanishing point. The blocks at the north end of the axis are three floors, so at 250 m they are a smudge on the horizon and nothing closed the view. A water tower now stands on the axis at z -470: tapered concrete shaft on a plinth, a steel tank with a dark band, a cone roof with a vent, and a railed walkway on posts. It is 35 m to the top of the vent, so it reads from the gate and grows as the car comes up the avenue. Two six-floor blocks flank it at x -58 and 56 on z -455, on footprints that were open lawn, so the skyline behind the front rank has layers instead of one low line. The tower has a collision footprint like a building, so the car cannot drive through it.

## Sandstone instead of cream (Dec 24, morning)
Pale walls against a pale sky were what made the mid-ground read as one flat band. Two things were wrong. Every stone tone sat in the cream range, and the sun was hot enough that a sunlit wall clipped toward white whatever its stone, so the tone barely mattered. The stone palette is now sandstone: walls, piers, trim, parapets and plinths all came down together and warmer, the glass went darker so an opening reads as a hole rather than a pale pane, and the sun came down from 2.95 to 2.35 with the hemisphere fill up to 0.92, which keeps a lit wall inside the tone curve instead of clipping it. Fog moved out from 300-1600 to 480-2400 so the rows behind the tower keep their own colour instead of dissolving into the sky. The two six-floor blocks went to seven floors and moved in to x -38 and 48 on z -498, on the same dark stone, so they sit as a layer behind the tower rather than merging with the horizon.

## Portrait lens: the sky was the biggest lost scene (Dec 24, morning)
In portrait the sky took more than 40% of the screen and the campus did not start until the middle of it. The lens was 66 degrees tall and the camera aimed high. Portrait now uses a 52 degree lens and aims at 1.15 m instead of 1.7 m, which lifts the horizon up the frame: sky is about 18% now, the buildings, palms and the water tower fill the band above the road, and the car sits bigger in the bottom third. Landscape is untouched at 62 degrees. Exposure came up one step, 1.03 to 1.13, so the asphalt is not flat after the sun drop; the facades keep their sandstone colour because the sun itself did not go back up.

## The blob over the brake button, and the back of the taxi (Dec 24, morning)
The pale smear over the brake pedal was the button itself: it was a frosted pill (`#ffffff1f` plus a backdrop blur) and the blur was pulling the bright road behind it into a white smear. The touch buttons are now solid dark (`#0b1016d9`, border `#ffffff40`), so nothing shows through them and the shape is a clean pill.

The taxi is the object the player looks at for the whole game and from behind it was a white box with two dull red rectangles. The glTF is a CC0 shell, so the back is now dressed in code: the model's own lamp mesh is given a red lens with a little emissive and a matte finish (a low roughness threw a specular streak across one lamp and left the pair mismatched), a number plate with an Arabic registration sits in the middle of the panel in a dark surround, a dark rubbing strip and a chrome crease run along the bottom of the panel, an exhaust tip hangs under the right corner, and the rims, sills and lower boot carry a dust band.

Every one of those parts is cut to the rear panel, not to the model's bounding box. The bounding box is 1.81 wide because it includes the mirrors and the widest part of the doors, while the flat rear panel is only 1.10 wide; the first pass used the bounding width and the bumper strip stuck out past the body like a plank on both sides. The panel also only spans 0.30-0.84 in height, so the plate goes at 0.50 and the strips at 0.30-0.39, not at fractions of the full car height.

## Pedals off the number plate, and a rear screen that is not a hole (Dec 24, morning)
The brake pill sat right on the taxi's rear panel and covered the plate. The two pedals are 15% smaller (84x152 to 71x129), the nitro button 64 to 54, and the pad moved from 12px to 4px off the right edge and from 20px to 6px off the bottom, with the gap down to 11px. The back of the car is clear now without touching the camera.

The rear screen was a flat black rectangle and the boot a flat white plate, so the whole back read as two cut-out holes. Both are dressed in code from measurements off the glTF: the rear screen runs from (y 1.04, z -0.79) at the roof edge to (y 0.79, z -1.35) at the boot edge, and the boot lid is a near-flat plane, y = 0.059 z + 0.916, between z -1.34 and -1.94. A gradient sheet sits on the screen plane, bright at the top and transparent at the bottom, which reads as sky in the glass. A soft contact shadow fades back from the bottom of the glass across the boot, and two faint shut lines break the lid.

The sheen has to sit 5 cm off the glass, not 1 cm: at 1 cm the quad was inside the glass mesh and the depth test discarded it, which is why the first attempt showed nothing at all.

## Sparser dapple on the road (Dec 24, afternoon)
The broadleaf shade on the asphalt was dense enough that the clumps merged: 190 blobs of up to 35 px on a 256 square left almost no lit road between them, so the surface read as one dirty sheet rather than shade with light through it. The coarse map is 115 smaller clumps now (7-22 px long, 2-7 px thick), which leaves lit asphalt between the patches. The palm map is untouched: it was already the fine one.

## Grey paving instead of white kerbs (Dec 24, afternoon)
The avenue walk was a near-white cream (0xd6d1c4) and at phone size it was the brightest thing in the frame, brighter than any sunlit facade, so the eye went to two white ribbons along the road instead of the campus. The paving is a mid warm grey now (0xb4aea1) and the gate-street kerb follows it (0xbdb7a9). Nothing else moved: same geometry, same sun, same exposure.

## Lane paint that takes the light (Dec 24, afternoon)
The centre line was a MeshBasicMaterial, so it rendered at full brightness whatever was happening around it: inside tree shade it stayed a bright strip, which read as white tape stuck to the road. It is a MeshStandardMaterial now (0xd6d2c4, roughness 0.85) and receives shadow, so the dashes dim where the dapple falls across them like the asphalt does.

## Leaf cards instead of faceted crowns (Dec 24, afternoon)
The CC0 broadleaf ships as one coarse polyhedron with no texture, so at phone size a tree was a big shiny lump and it was the loudest low-poly tell in the frame. The crown is now alpha-cut leaf cards. A 256px canvas is filled with about 300 small leaves (each a soft radial ellipse in a green that varies per leaf), the cards are cut out with alphaTest 0.42, and eleven cards per crown are drawn twice at right angles, each tilted a little, so there is always a leaf facing the camera. Material is roughness 1, metalness 0: a leaf card that catches a highlight reads as plastic. The asset's own crown mesh is hidden (its Green material goes opacity 0, no depth write) or its facets swallow every card behind them. The trunk stays, and the dappled shade casters are untouched.

## Palm fronds: cut leaflets, matte (Dec 24, afternoon)
Two things made a palm crown read as flat plastic. The asset material ships with metallicFactor 0.4, which put a sheen on every frond, and the fringe that breaks the crown rim was a bare flat-shaded triangle, which is exactly the polygon tell. The atlas material is metalness 0 / roughness 1 now, with a small emissive lift (0x24361a at 0.5) to stand in for the light the sheen was catching, and each fringe blade is a card cut from a canvas of pinnae (a stem with 26 leaflets fanning off both sides) with alphaTest 0.35, roughness 1, double sided, and larger than the old triangle so the crown keeps its mass.

## Windows with a surround instead of a pane on the wall (Dec 24, evening)
Every bandBlock window was a glass box sitting 6 cm proud of a solid wall, so an opening read as a dark rectangle painted on the facade. The wall is still solid (cutting real holes in every block would mean rebuilding the geometry), but each opening now has a stone surround standing 0.34-0.40 out on all four sides - jambs, head and sill - with the pane kept at the wall face, so the glass sits behind the surround plane. A translucent shade strip is laid on the glass under the head and down both jambs, which is the shadow a reveal would throw into the opening. That strip has to sit 9.5 cm out, in front of the pane's own front face at 7 cm; at the pane face it z-fights and never draws.

## The surround is the wall's own tone, and the wall drifts (Dec 24, evening)
Two cheap fixes main called for. The window surround was stone-coloured but a projecting white face in full sun reads as a white picture frame on a cream wall, so the jambs, head and sill now carry a copy of the wall material at 0.90 of its colour and a touch rougher. And every stone material that had no map gets a slow mottle: a near-white canvas of 46 soft blobs at 10-16% alpha, tiled 3x2 over a face, which drifts tone and roughness across a 100 m block without reading as a texture.

**Punched openings (two avenue bars).** The window surround still read as a painted frame, so the
two bars the car passes on the avenue (wingBlocks z -200.7 and -163.6) now have real holes: the
wall is built as a sill band, a head band and a pier between each pair of openings instead of one
solid box, the pane sits 0.28 m back, four thin returns line the hole, and a dark inner shell closes
the building so an opening shows a shaded interior, not the sky. The projecting jambs and head are
skipped on these blocks (the edge of the hole is the frame) and their returns take the wall tone at
0.62, so the jamb reads as shadow inside the hole rather than a light frame on a cream wall.

**Punched openings widened to the portrait sightline.** With the portrait chase lens spanning only about
+-13 degrees horizontally, the two avenue bars the car drives past fall outside the frame; the facades
that actually sit in the driver's view are the bars near the gate end of the avenue. The punched
treatment now follows a keyed set (`punchedKeys` in main.js): the two avenue bars plus the five rect
blocks inside the portrait cone at z -388, -414, -441, -449 and -492. Blocks outside the cone keep the
cheaper surround. Depth only reads within about 80 m; past that a 0.3 m reveal is one or two pixels, so
those openings read by their head shadow and sill, not by parallax.

**Deeper head shadow on punched openings.** Past about 80 m a 0.3 m reveal is one or two pixels, so the
opening needs a drawn edge to read at all. On punched blocks the dark lip inside the head of the opening
went from 0.22 to 0.35 m and the jamb shadows from 0.09 to 0.15 m, both just inside the wall face. Same
openings, same glass, no extra geometry: the opening now has a readable outline at distance.

**Shadow acne off the taxi.** The taxi is a small curved shell on a shadow map whose texels are 5 cm
wide, so when it received shadows its own shadow landed back on the roof, the screens and the rear
quarters as grey smears. The car now casts but does not receive: it keeps its silhouette on the asphalt
and stops shading itself. (An earlier attempt rendered the car into the shadow map from its back faces;
that removed the smears but also removed the car's ground shadow, so it was replaced.)

## Road surface: the resurfacing patches stopped reading as stains

The asphalt map carried seven resurfacing rectangles at 0.13 alpha with a drawn border, plus a low-frequency mottle at 0.10. At 512 px over a 7 m tile each patch is 0.5-2 m, so in the near field the road tiled into a grid of dark plates and the spawn view read as oil-stained concrete rather than asphalt. Dropped the patches to five at 0.06 alpha with the border at 0.07, and the mottle to 0.055/0.05. The stone grain, tar seams and hairline cracks are untouched, so the surface still has detail at phone size; only the plates are gone. Before/after from the same spawn point: `/downloads/live_road_zoom.png` (before) and `/downloads/road2_zoom.png` (after).

## Palm shade: from black confetti to soft shade

Main's read on the phone frame: the palm shadows on the road under the arch were hard-edged black confetti, not recognisable frond shade, and at 390 px wide it read as staining. The renderer was on PCFSoftShadowMap, whose penumbra is fixed in texels, so raising the shadow map resolution to sharpen the frond silhouette would have sharpened its edge too. Switched to plain PCFShadowMap, which honours `shadow.radius`: map 2048 -> 3072 and the shadow box 110 m -> 92 m (about 3 cm per texel, so the frond shape survives), `shadow.radius = 5` for a real penumbra, normalBias 0.06 -> 0.05, and the hemisphere fill 0.92 -> 1.0 so shade sits a touch lighter than the lit asphalt without washing the walls. Same spawn frame before (`/downloads/trial_p_s.png`) and after (`/downloads/sh_a_s.png`).

## The taxi condition bar starts full

Main asked whether the bar under "حالة التاكسي" should start full, because in the trial frame it was an empty track. It is the taxi's condition, not its damage: it was drawn from `dmg` upwards, so a fresh taxi showed an empty bar and read as already broken. Now it is drawn from `1 - dmg`, starts at 100 %, and shifts green -> amber -> red as the car takes hits; the colour is written only when the band changes so the phone is not re-parsing a gradient every frame. Nothing in the damage model changed, only how it is shown.

## Campus blocks behind the gate

The avenue between the gate and the far blocks had nothing within 90 m of its centreline in the OSM data, so past the arch the frame was lawn, a low perimeter wall and sky. Added two faculty blocks on the right of the avenue at (14,-150) and (22,-196), 30x20 m, three banded floors, no punched openings (they are 180-220 m out, where a reveal is under a pixel). The positions are the only free ground inside the portrait cone: behind the gate the campus road network radiates from a junction at z -60, and past about 230 m there is no clear 34x22 m rectangle left in the cone at all, so the honest next step for that vista is planting or a vertical landmark, not another building footprint.

## Deeper punched openings so a wall stops reading flat at 40-80 m

Main's second priority: the wall goes flat from a distance because the reveal is the only depth cue and 0.28 m is a pixel or two at 60 m. Pane recess 0.28 -> 0.42 m with the four returns deepened to 0.44 m, the jamb tone on the reveal down from x0.62 to x0.55, and the head shadow 0.35 -> 0.42 m (jambs 0.15 -> 0.18). The opening now reads as a dark cavity with a defined lip well past the range where the geometry itself resolves. Same chase point before (`/downloads/p2_190.png`) and after (`/downloads/d190b.png`).

## Near palm crowns: drooped fronds, matte tone, no flat plates

Main's read on the landscape frame from z -120: the nearest palm fronds were flat shiny ribs, plastic-looking. Three causes, all in the palm asset's crown. The frond material carried an emissive lift (0x24361a at 0.5) that stood in for a sheen removed earlier, and a surface that emits its own colour cannot shade, so every frond sat at the same bright value; the fronds were flat paddles held out level; and every frond had the same tone. Fixed by dropping the emissive to 0.16, giving frond vertices their tone from their angle around the crown (0.74-1.00 instead of one value), and drooping each frond tip by 0.34 of its reach so it curves and shades along its length. The leaflet fringe also went from one ring of 18 blades to two rings of 30 (outer long and drooping, inner shorter and steeper over the paddles), with the midrib thinned and the pinnae desaturated in the blade texture. Before/after at the same point: `/downloads/dland.png` and `/downloads/palm4.png` (crops in `/downloads/palm4_pair.png`). The asset's fronds are still low-poly paddles; the remaining plastic tell is the polygon count itself, which needs a procedural crown, not a tint.

## Frond droop reverted

Main: the drooped fronds turned a date palm into a banana plant, and the row read as green plates. The vertex droop is removed; the frond geometry is exactly the asset's again. Kept from that change: the emissive lift down to 0.16 (a surface that emits cannot shade) and the per-frond tone taken from the frond's angle around the crown instead of one value. The crown rebuild is the next step, with the silhouette checked at 20 m and 50 m before anything is pushed.

## Palm crown rebuilt from leaflets (Dec 25)

The avenue palms are the CC0 asset, and its crown is nine wide flat paddles: no tint, no
bend and no emissive value makes a paddle read as a frond, and the bend that was tried
first turned a date palm into a banana plant. The frond geometry is back exactly as the
asset models it (the droop revert, commit dbd24c4) and the crown is now built by hand
around it: the asset's own paddle vertices are pulled in to a small dark heart, and
eighteen drawn fronds per palm radiate from the crown centre. Each frond is a five-segment
curved strip cut from a canvas texture of a rachis with sixty-four pinnae pairs fanning
off it, so the silhouette edge is a ragged fringe with light between the leaflets instead
of the straight edge of a plate. The strip is long and narrow (half-width about a fifth of
its length, arching up 0.3 m before drooping), the material is matte and two-sided with
alphaTest cutting the gaps, and each frond takes its tone from its angle around the crown.
The old fringe of thirty wide leaflet blades per palm is switched off: with real fronds on
the crown those blades were the last flat plastic shards on it. Lighting is unchanged from
the approved fix, emissive 0.16 on the asset material. Checked from the chase camera at
close range, 20 m and 50 m, landscape; a crown reads as a palm crown at all three.

## Palm crown shade softened (Dec 25)

The rebuilt crown threw a black starfish on the asphalt: the palm shade is one invisible
horizontal card per palm with a scattered alpha map, and the fine map was 340 small
elongated clumps. A low sun stretches that card into a long shadow, and the stretched
clumps read as rays converging on a point. The fine map is now a dense irregular mass that
fades at the rim, with a few soft holes punched out of it so light still breaks through,
and the sun's shadow radius goes 5 to 9. The shade under a palm reads as one soft mass
instead of a spider.

## Palm shade: lobed and lighter (Dec 25)

The soft mass fixed the starfish but it was darker than the car's own shadow, so the road
read as an oil stain. The fine map is now seven overlapping lobes around a small centre,
with 120 soft holes instead of 46: blurred by the 9-texel radius, that lands at about the
density of a car's shadow, and the shade breaks into clumps the way a crown's shade does
instead of one smooth patch.

## The two blocks behind the gate get real openings (Dec 25)

The comment on the gate blocks says the near two get punched openings because they sit
40-80 m from the seat, but the flags were still false, so both were flat surrounds. Both
are punched now: the wall that closes the right of the avenue behind the gate reads as a
wall with holes in it rather than a printed band.

## A clock tower closes the vista behind the gate (Dec 25)

Past the arch the frame ran to a pale horizon: the campus blocks are three floors (11-16 m),
the avenue palms are 8-11 m, and the next thing taller than either was the water tower at
-470, which is 400 m from the seat and reads as a smudge. The middle of the frame was empty
sky. A clock tower on a three-floor admin hall now stands on the west side of the avenue at
226 m from the seat: a banded hall with punched openings, a stone shaft with a plinth and
two string courses, a wider clock stage with a pale disc, dark rim and two hands on all four
faces, then a drum, a dome and a finial, 41 m to the top. It is boxes, cylinders and a half
sphere; nothing is painted on a wall. Placed on ground measured clear of every road and
building footprint in data/campus.json, and its footprint goes into the collision set.
From the seat in portrait the tower stands above the palm line left of the axis and the
vista has a place to land. In landscape the top of it sits behind the HUD banner and the
mirror, so the corridor still needs mass below that band: that is the next step.

## Two halls continue the west corridor (Dec 25)

With the clock tower up, the west side of the avenue behind it was still lawn all the way to
the far blocks, so the frame read as a park with one tower in it. Two four-floor banded
halls with punched openings sit at 240 m and 310 m on ground measured clear of every road
and building footprint, and the corridor now continues past the tower instead of stopping
at it.

## The tower goes up 6 m and the horizon gets a middle layer (Dec 25)

The clock tower's shaft was 27 m; it is 33 now, which lifts the clock stage and the dome
clear of the palm line instead of sitting in it. The skyline behind it was still one low
line - the far blocks are 25 m and the water tower 31, all 400 m out - so two six-floor halls
at 370 m put a middle layer on the horizon, one each side of the axis, on measured-clear
ground. In landscape the tower's head still sits behind the HUD banner and the mirror, so
the band below them is carried by those two halls and the water tower; in portrait the tower
now stands clear above the palms with the far layer behind it.

## Crown density up (Dec 25)

Eighteen fronds per crown still read a little thin against a real date palm, so it is 22.
Same strip geometry, same texture, same tone rule; only the count and the spacing change,
so the crown is denser without going back to flat plates.

## The tower's shaft gets its own stone tile (Dec 25)

The shaft borrowed the hall's 4x3 stone tile, which on a 7.4 x 33 m box stretches into
vertical streaks and read as wood grain up close. It has its own 2x9 tile now, so the
courses stay square up the height of the tower.
## A building on the approach, for the first frame (Dec 25)

The first frame the player sees was the gate standing alone in open ground, which gave the
eye nothing to measure it against. There is now a two-floor hall 18 x 14 m at (-36, 10), on
the left of the approach 20 m short of the gate: cream stone, a red band at the first-floor
line, punched openings, 4.8 m ground floor and 3.5 m above. Its footprint is in `bpolys`, so
the taxi cannot drive through it. In landscape it holds the left third of the first frame
with the campus boundary wall and a palm crown in front of it; in portrait the field of view
is only about 26 degrees wide, so the side of the road falls outside it and the gate arch
stays the frame's mass.
## Stone tiles measured on the wall, not on the box (Dec 25)

A box carries uv 0..1 on each face, so the plaster mottle was squeezed into whatever the box
measured: on a 0.62 m pier it became a vertical smear, and on the 18 m approach hall the
facade read as streaks up the wall - the same fault the tower shaft had. `bandBlock` now
takes `uvM`, metres per tile, and rescales each face's uv by its own width and height, so one
tile covers the same ground on a pier, a sill and a whole wall. The default is 3.6 m, so every
band block on the drive - the approach hall, the gate blocks, the law and dentistry wings,
the avenue blocks - carries square tiles, and each block gets its own copy of the stone and
its map at one repeat. The concrete courses that used to stretch to 1.2 m on a four-floor
wing now land at 0.9 m, the same as the tower shaft.

## The boundary wall stops hatching itself (Dec 25)

The campus wall is a sheet, so the shadow map's depth for it matches its own surface, and
wherever the sun was behind it the wall drew diagonal stripes over itself that read as a
hatched texture from the road. It still casts shadows, but it no longer receives them; at
2.5 m high nothing on it was casting anything worth keeping.
## Openings that still read past 80 m (Dec 26)

A punched opening was a black hole: past about 80 m the pane is a few pixels of near-black
against cream stone, so a facade turned into a scatter of dark dots with no window rhythm.
Two changes. Every opening now has a 0.20 m sill standing 0.12 m proud of the wall in the
trim tone, so the light line under each window survives the distance even when the pane does
not. And the glass itself moved from a dark navy (0x3d5563) to a mid blue-grey (0x6b8492)
with a little more emissive, which keeps the contrast at the wall from clipping to black.
Checked at 20 m and at 100 m: near, the panes still read as glass; far, the wall reads as
floors of windows instead of speckle.
## Banded facades on everything the drive never comes near (Dec 26)

Past about 150 m a pane is one or two pixels, and a facade of them turns into speckle - which
is what a phone screen shows most of the campus as. `bandBlock` now takes `farBand`, which
draws one continuous dark band per floor per side instead of individual openings; the
pilasters and spandrels stay, so the wall keeps its rhythm and reads as floors of windows
rather than noise. Main passes it from a distance test: `isFar(x, z)` measures the block's
centre against the avenue the car actually drives (x = -16, z 46 to -420) and bands anything
further than 150 m. That covers the dentistry and medicine wings, the admin compound, the two
outer compounds, the far tier and the generic OSM blocks; the avenue blocks, the law wing,
the gate corridor and the two seven-floor blocks that close the vista stay modelled.

## The rear-view mirror comes out (Dec 26)

The strip at the top of the screen was meant to be a rear-view mirror, so a car chasing you shows up behind. It never read as one: a 56-pixel box in the opening frame framed a block of flats across the junction, bright and sharp, and on the phone it looked like a screenshot pasted over the view rather than glass on the car. Two framings were tried, the last with the lens just behind the roof looking back down the road at the taxi's own rear; the strip still showed whatever stood behind the car, because at the start what stands behind the car is a building. So the strip is gone: the element, its CSS, the second camera and the render target. What is behind you is now read from the minimap, which already draws the chase car, and from the mission line that gives the distance to it. The main pass also lost a full scene render every fourth frame, which the strip cost.

## Street frontage on the avenue, 100-250 m past the gate (Dec 26)

Past the gate the avenue was a corridor of lawn and palms with every faculty block set well back: OSM has no footprint on that stretch, and its service roads run parallel about 25 m behind the avenue, so there is no clear pocket a real outline could sit on. Seven bars now stand on the pavement edge instead, five on the west side from z -96 to -222 and two on the east at z -88 and -120, one every 32 m, 12-16 m deep, three floors and the same stone and glass as the neighbours. They are placed from the avenue rather than from OSM, which is the one place in the scene where that is the right source: what the player sees is a street, and a street needs walls on both sides at the distance a street has them. The campus roads behind them are untouched and the bars sit 4 m clear of the pavement.

## Closing the slit at z -136 and carrying the wall past -250 (Dec 26)

The east bar at z -120 was 24 m long and stopped at z -132 while the OSM block behind it starts at z -136, so at 20 m from the car a four-metre slit of lawn showed through the middle of the street wall. It is 34 m now and meets the OSM block flush. On the west side the frontage stopped at z -234, which is where the wall visibly ran out; a bar at z -252 carries it past the -250 mark, and the east side gets one at z -248 where the OSM blocks end at -228. Checked from the gameplay chase camera at 64-67 km/h, not only standing still: the wall runs to the horizon on both sides at z -153, -215 and -255.

## The street bars had no collision (Dec 26)

Main's gameplay pass turned up a real hole: the taxi drove straight through the new avenue frontage and out the other side with no damage, no crash flash and the speedometer still climbing. The cause was not the physics. The collision test reads its footprints from the OSM outlines in `data/campus.json` plus three special cases, and anything placed by hand is invisible to it, so the seven bars were scenery. Their four corners now go into that set, and the same run gives what a wall should give: the taxi stops at the face, the speed flips to -5.4 m/s, damage 0.34, crash 0.63, impact 0.13, and the HUD drops to 20 km/h.

Worth knowing for the next change: every hand-placed block in the scene (the faculties, the approach hall, the wings and compounds) is still missing from that set. Only the OSM-derived blocks collide.

## Every hand-placed block collides now (Dec 26)

The collision test only knew the OSM outlines plus three special cases, so every building placed by hand - the faculties, the approach hall, the wings, the compounds, the avenue frontage - was scenery the taxi drove through. bandBlock and facultyBlock now stamp their own w/d on the group they return, and one pass over the scene before the collision set is built turns each of those into a footprint through its world matrix, so rotation and nesting come out right without a per-building list to keep in sync.

Verified by driving into the engineering faculty at 72 km/h: the taxi stops at its face, the speed flips to -4.9 m/s, damage 0.31, crash 0.63, impact 0.13, the HUD reads 18 km/h. Same result against the new avenue frontage. Nothing about the look changed; the only difference is that the buildings are now solid.

## Security cars are solid bodies now (Dec 26)

The chaser used to drive straight through the taxi and the catch was a pure distance test, so being hit felt like nothing. Now the police cars are in the player's collision set (their positions are refreshed from the chase update every frame, a 2.1 m radius around each), and a chaser that reaches the taxi shoves it along the contact normal instead of passing through: the shove is refused if it would put the taxi inside a wall, and it is the only thing that starts bodywork damage. The 4.8 m drain that chewed the player's health from a car length away is gone, and the catch radius dropped from 5.2 m to 3.4 m, so the catch happens on contact rather than near it.

Verified in a run: the chaser closes on a standing taxi, contact fires at 1.7 m, the taxi is shoved 0.9 m and the state goes to caught in the same frame. Still open: the reverse case, the player deliberately driving into a chaser to block it, has not been verified in a clean run yet.

## The opening line says what the objective is (Dec 26)

For the first eight seconds of a run the mission line reads «اهرب من البوابة الخضرا» with the compass arrow and the distance under it, then it settles back to the standing «اهرب من الأمن». One line, same place as the objective that was already there, no new panel and no tutorial: the player is told once that the green portal is the way out. The timer is game time (`hintT -= dt`), so it lasts eight seconds of play on any device, not eight seconds of a slow device's frames.

## The engineering faculty wall is masonry, not a printed grid (Dec 27)

The facade was one repeated tile: a dark pane laid flat on the wall, same size, same everything, four floors deep. It read as a texture rather than a building. Every window now has a stone reveal standing 0.32 m proud of the wall with the pane set back behind it, so each opening has a shadow down its jambs and under its head, and the sill stands further out than the jambs. A seeded draw per opening (side, floor, bay, so the same window is the same window in every capture) decides what that window is: about one in six has curtains drawn behind the glass, one in nine has a leaf standing open out of the plane, one in eleven is a two-pane window with a mullion, and about one in seven upper windows has a condenser box under its sill. The entrance is no longer a white strip: two stone piers carry a header 1.5 m out from the wall, the doors sit back behind them, and the faculty name sits on the header face at 6 m. The gate board at the player's start now reads «كلية الهندسة» over «جامعة أسيوط» at 8.0 x 2.0 m, which is legible at 390 px from the driving seat.

Verified from stills at the real chase camera: the wide shot at (-425, -52) and a close pass at (-408, -45), both with the same camera as before the change, and the gate board read on a 390 x 844 portrait frame. Still open: the stone's mottle map stretches into vertical grain on the narrow piers at close range, which reads as timber up close, and the real faculty's own signature feature (tower, arched portal, screen) is not in the model yet — waiting on a reference.

## The faculty wall is one plane of stone, not a row of battens (Dec 27)

The vertical piers that stood proud between the bays were the problem: a 0.55 m face with the wall's mottle map box-uv'd onto it stretches the noise into vertical grain, and every strip between two windows got a different slice of that noise, so the wall read as timber battens. The piers are gone. The wall is one plane, the stone on the faculty carries no map at all, and the relief comes from faint horizontal courses every 0.86 m either side of each opening plus the window reveals. The openings are narrower (bw - 1.7, capped at 2.3 m) so there is real wall between them instead of a curtain of glass. The entrance has four door leaves in stone frames with a transom, and a lit lobby behind the glass instead of a black hole. The round tree clumps went from 20 faces to 80, because a 20-face icosahedron three metres from the lens is a green polyhedron. The escape readout is now «للهروب 383 م» — unit after the number, as Arabic reads it.

Verified from the real chase camera at two points, both frames inspected: the close pass at (-408, -45) shows the recessed panes, the shadow under each head, the doors and the lit lobby; the wide shot at (-425, -52) shows a flat cream wall with horizontal bands. Still open: the green bar at the top left has not been moved, and the entrance has not been looked at head-on yet.

## The road is palms; the round crowns moved back into the campus (Dec 27)

A faceted round crown three metres from the lens is the one thing not to show, and adding faces only made it a smoother polyhedron. The roadside band is palms now: the road trees moved from 7 and 15 m off the carriageway to 26 and 34 m, and the walkway trees are dropped wherever the nearest road is closer than 22 m (`nearestOnRoads`, which was already in the file for the planting pass). The round trees still exist, just deeper in the campus where the player passes them at a distance.

Verified head-on at the faculty entrance, at the chase camera, 390 x 844: the portal piers, the header with the name, the four door leaves and the lit lobby behind them all read, and the crown that used to stand in front of the doors is gone. Two small stones at the foot of the steps are the only faceted thing left in that frame.

## The faculty name reads at 390 px, and the entrance piers are columns (Dec 27)

Gold on beige did not read at phone size. The plate on the portal header is now the same treatment as the gate board, which is the one that worked: a dark navy panel, a thin gold rule and light letters. The two entrance piers got a plinth and a capital (10-15 cm proud), because a bare 1.5 m square pier reads as a box rather than a column.

Verified head-on at the chase camera, 390 x 844: the name reads, the plinth and capital read on both piers, the door leaves and the lit lobby are visible behind the glass. Still open: two small faceted stones at the foot of the steps are still there — the filter added this round targets the rock scatter, and these come from a different one (flowers or lawn), so they are still in the frame.

## The doorstep is clear (Dec 27)

The two faceted lumps at the foot of the faculty steps were flower clumps (a 0.34 m icosahedron, scaled up to 1.55), not rocks, so the rock filter never touched them. Flower clumps are now kept 26 m clear of the faculty entrance. Verified head-on at the chase camera: the steps, the doors, the lit lobby, the plinths and capitals and the name all read, and there is nothing faceted in the frame. The facade is done.

## A caught chase is the same chase again (Dec 27)

The card says «جرّب المطاردة دي تاني», but the automatic restart behind the card went through the level-up path, so a player who did not tap the button within 2.2 s came back to one more police car than the chase they had just lost. The restart now calls the same retry the button calls (one level down, then start), so being caught costs the chase and nothing else. Measured in a real run: caught on level 1, three seconds later still level 1 with the card up; the same sample before the change read level 2 with the card gone.

## The escape bonus stays on the screen (Dec 27)

The distance line under the mission title is rewritten every frame, so the «+$» bonus was overwritten in the frame that set it and the player never saw the reward. The bonus now holds the line for 1.6 s before the distance takes it back.

## A chaser commits inside 6 m (Dec 27)

Sampled in a real run: a security car reached 3.8 m from a standing taxi and then sat there for six seconds without catching, because its waypoint was the player's node and it had arrived. Inside 6 m a chaser now drops navigation and drives straight at the taxi with a floor under its speed, so it either hits or pins it. A car standing still next to the player is a bug, not a standoff. Measured after the change: a car dropped 5 m in front of a standing taxi closed to 2.1 m and caught.

## The chase is readable without the siren (Dec 27)

The security car is behind the chase camera most of the time, so a real frame with a car 13 m behind the taxi showed no car at all. The HUD now carries «الأمن NN م» under the mission line, red under 25 m, and a red edge that fades in from 55 m and is strong inside 15 m. Verified in two frames from the chase camera at 390 x 844: at 42 m the line reads and the edge is faint, at 8 m the line is red and the edge frames the whole screen. The indicator hides itself the moment the state leaves `chase`.

## The player's car stays visible when a chaser is on its bumper (Dec 28)

The chase camera is bound to the taxi, but a chaser five metres behind it sits in the corridor between the lens and the car. In a captured frame at 390 x 844 the player was looking at the roof of a black-and-white police car with its light bar, with their own taxi hidden beyond it, which reads as the camera following the police car. The lens now lifts over the obstruction and pulls in towards the taxi whenever a chaser sits inside that corridor, so the player's car is never covered. Verified on the same staged chase: at «الأمن ٥ م» the taxi is centred and clear; before the change the same moment showed the police car filling the lower half of the frame.

## The controls sit above the bottom of the phone screen (Dec 28)

In a 390 x 844 capture the pedals and the steering ring were anchored 6 px and 30 px from the bottom edge, so their rounded bottoms ran into the screen edge and a phone with a home bar would have covered them. The whole control row now clears the safe-area inset plus 26 px under the pedals and 44 px under the steering ring. Measured on the live build with the real layout: at 390 x 844 the pedal row ends 26 px above the bottom and the steering ring 44 px; at 393 x 852 the same, 26 px and 44 px.

## Dec 28: كلية العلوم — first faculty built from the real campus map

The user's verdict on the 2 PM trial was about scope, not polish: "انت كل ده لسه معملتش ولا مبني ولا خريطة الجامعه اصلا". Only the gate and the avenue behind it existed as buildings anyone would recognise. So gameplay work stopped and the campus build started, one named faculty at a time, in the order of the plan sent to main (campus_plan.png).

Faculty of Science, first of them. Its OSM outline (relation 1400892) is not a rectangle: it is a courtyard comb, two 20 m bars 67 m apart joined by a 17 m cross-bar at the south end, 133 x 88 m overall, long axis -84.4 deg. Building it as one slab would have put a wrong shape on a real name, so it is built as those three bars on the real outline: sciBack 96x20, sciFront 99x20, sciWest 17x67, all at rotation.y 1.472 around the outline centre (-275, -425). Four floors, stone 0xc0aa86, the same glass/trim/base/roof set the other faculties use, and the name band «كلية العلوم» on the back bar.

Placing it needed a transform between lat/lon and the game's world coordinates. The game's footprints are hand-placed simplifications, not the raw OSM outlines, so a four-point fit from the four faculties that already existed left residuals up to 106 m. An ICP fit over the 80 campus footprints and the 156 OSM building polygons brings the median residual to 30 m, which is the floor set by the hand placement, and puts Science at (-275, -425). That transform is saved in /workspace/assiut-campus/transform-icp.json and the outline in science.json, so the next faculties do not re-derive it.

One generic block was removed with it: the 64.7 x 5.9 sliver at (-238.1, -429.9) sat inside the front bar and poked through its facade. The block at (-212, -405) is kept: it is 60 m east of the outline and reads as a neighbour, not an overlap.

Verified from a free camera over the complex at 844x390 (`sci_air.png`): three bars, floors of windows on every face, roofs, the lawn and road network around it. Not yet verified from the driver's seat at 390x844 — the nearest campus road is 121 m from the centre, so the faculty is seen across the lawn rather than from a kerb; an access road to its entrance is the next change.

## Dec 29: كلية الزراعة, and the Science name band moved to the road face

Faculty of Agriculture, second faculty built from the map. OSM relation 1400893 is the same courtyard comb as Science: a 21 m back bar, a 17 m front bar 66 m apart, and a 21 m cross-bar at the west end, 132 x 85 m overall, long axis -87.1 deg. Built as those three bars on the real outline (centre -526, -379, rotation.y 1.5209), three floors, stone 0xc6b492, and the name band «كلية الزراعة» on the front bar. No generic block sat on its outline, so nothing was removed for it.

Science: the name band was on the back bar, where no road can see it. It now sits on sciFront, the east bar that faces the nearest road.

Both buildings are deep inside their blocks: the nearest road in data/campus.json is 121 m from the Science centre and 202 m from the Agriculture centre, so from a kerb you see them across lawn rather than beside the car. The campus path network does run past them, which is why the aerial reads connected, but the driveable network does not reach either entrance. That is the next structural fix: the OSM service-road network inside the campus, so every faculty has a road beside it and the drive stops being one avenue with empty blocks on both sides.

## Dec 29: the campus service-road network from OSM

Both new faculties sat in the middle of a block: the nearest driveable road in data/campus.json was 121 m from the Science centre and 202 m from the Agriculture centre, so the campus was one avenue with buildings seen across lawn. That is what made it read as empty, more than the number of buildings.

data/campus-roads.json carries 198 OSM highway ways inside the campus (service, residential, tertiary, secondary, primary, track; 1426 points) converted to world coordinates with the ICP transform and filtered: a way is dropped when more than 60% of its points already sit within 9 m of a road or path the game has. They are pushed into data.roads after the avenue and the cross street, so the road mesh, the drive graph, the traffic and the minimap all pick them up with no other change.

Effect on the two built faculties: nearest driveable point 121 -> 52 m (Science), 202 -> 60 m (Agriculture).

Checked so far: the aerial over the Agriculture block shows the network running past the building on both sides, and a car placed on one of the new ways reads offRoad=false and accelerates (speed 1.2 m/s after one rendered frame at ts=3, which is the slow-render frame budget, not a stall). Not yet checked: a long drive over the new network for seams, kerbs or a car catching on a corner, and whether the chase spawn points still land on tarmac. Both before the next trial.

## Dec 30: كلية التربية

OSM carries no building polygon for the Education faculty, only the node 5427951524 «كلية التربية». The nearest building outline to that node is way 97495651, a single 86.9 x 27.2 m bar 40 m from it, and that is what is built: centre (-153.4, -421.9), long axis 0.274 rad, four floors, its own stone 0xc9b89b, name band «كلية التربية». Named from the node it is next to, not from a polygon that carries the name, and that is a weaker claim than the other three faculties.

The 25 x 24 generic block at (-147.9, -406.8) was removed: it sat inside the new bar's footprint and would have poked through the facade. That block was the only thing standing on this ground before, so the change is visible from the road 15 m away.

Checked from a free camera at 844x390 (`educ_air.png`): the bar reads as a faculty among the smaller blocks, with the service-road network on both sides and the palms in front.

## Dec 31: كلية التربية الرياضية

Fourth faculty from the map. OSM relation 1401985 is another courtyard plan, turned across the others: a 67 x 14 m back bar, a 78 x 15 m front bar 58 m apart, and a 13 x 57 m wing closing the west end, 93 x 73 m overall, long axis -0.215 rad. Built as those three bars at centre (-720, -334), rotation.y 0.2148, three floors, stone 0xbfae90, name band «كلية التربية الرياضية» on the front bar.

Nothing was removed for it: no generic block stood on this outline. The aerial at 844x390 (`sport_air.png`) shows the three bars on their real outline with the service-road network running past the west and south sides, and a separate pre-existing block 70 m north that is not part of the complex.

Still owed from Dec 30: a chase-camera frame of the Education name band. The band itself was verified complete with a free camera (`educ_band2.png`); the seat-camera angle there is blocked by trees and by the wall.

## Jan 1: the name board has to be visible from the road

Two changes, both from the frames of Dec 31.

1. **Trees no longer stand in front of a name board.** The scatter planted broadleaves along both kerbs with no idea a board was behind them, so the Physical Education frontage sat behind a tree row and no driver's-seat frame could show it. `world.js` now carries `SIGHT_WINDOWS`: for each board built so far (Science, Agriculture, Education, Physical Education, plus the new corner board) a plate position, the direction it faces, how far the view has to stay clear and how wide. Nothing is planted inside one, at either the kerb scatter or the general scatter. A new faculty adds its board here.

2. **A second board at the Physical Education north-east corner.** The wall board faces across the service road, which runs parallel to that wall, so a car coming down the connector from the main campus road read it edge-on. The corner board is the same name turned to face the connector, on two posts with a rail, 9.6 x 1.2 m at 7 m. `facade.js` exports `namePlateMesh` so both boards are drawn by the same code.

Not yet verified: a clean driver's-seat frame of the corner board. The first attempt was taken 0.7 s after placing the car, so the chase camera had not swung round and the car came out side-on, and a broadleaf crown still overhung the connector. The corner window has since been widened to 30 x 13 m and the next shot waits 2.5 s for the camera.

### Jan 1, second pass: how to capture motion, and the corner window

- The capture harness was the bug, not the game. `dt` is clamped at 0.05 s, and headless Chrome draws this scene at **0.29 fps** (measured: 2 frames in 7 s), so a 1.8 s poll window often advanced zero frames and the taxi looked pinned. Measured with a real run: 14.25 m travelled, 51 km/h at the shot, off:false.
- The taxi also crept north-west on every heading except 0 until `state.steer` was set to 0 as well as the input axis: an unset steer field drifts.
- The corner sight window goes from 30 x 13 m to 34 x 19 m: a broadleaf just outside the old half-width still hung over the connector and hid the board.
- Screenshots lag the polled state by seconds of simulated time (the page keeps stepping while the frame is encoded), so a "drive past" frame can be captured well past the intended spot. The composition frame here is taken with the car stopped at 22 m from the board, speed 0, so nothing in it claims motion.
- Debug hooks added for capture and measurement: `window.__carState`, `window.__bpolys`, `window.__streetBoxes`. They report; they do not change the game.

## Jan 1: كلية الصيدلة

Fifth faculty from the map, ninth of the 87. OSM footprint 39 is a comb 81 x 57 m on a long axis of -13.5 deg, so it is built as four bars rather than one slab: a 33 x 31 east block, two west blocks 18 x 20.3 and 18 x 21.3 split by the 5 m slot the outline shows, and an 18 x 7 low link across the south. Three floors, stone 0xc2b394, centre (-827.4, -202.7), long axis 0.2355 rad.

No generic block had to be removed for it: its centre was already in MODELLED_C.

Open, not fixed: the name board is on the east face, but a plain 73 x 38 m shell (a second, coarser OSM polygon over the same complex) still stands there and there is another block 40 m north, so neither face has a clean view yet. The shell's centroid is not the same as the polygon centre, so the MODELLED_C entry added today did not suppress it; that is the first thing to fix, then the name frame.

The aerial (`pharm_air2.png`) shows the four bars on the outline with the roads around them.

### Jan 1, fix: what was actually covering the Pharmacy

The plain mass on the Pharmacy was not an OSM building and not the `MODELLED_C` entry: it was **two hand-placed wing blocks** in main.js `wingBlocks` - `[-831.9,-211.4]` and `[-808.7,-197.6]`, each 69.3 x 22.8 m at 0.237 - which are the min-area rectangles of the same outline the four modelled bars now follow. The east wing was 11 m in front of the name board, which is why no camera could see it.

What changed: the east wing is gone (the four bars stand there), the west wing stays as the outline's own rectangle, and the board on the east face is readable from the road at 30 m (`pharm_eye6.png`). The `MODELLED_C` entry added earlier stays as a harmless guard.

Lesson for the next faculties: a modelled faculty has to remove its own wing/rect blocks from `wingBlocks` and `rectBlocks` too, not only the OSM generic. Check both lists against the footprint before building.

## Jan 2: معامل الحاسبات FCI

Tenth of the 87. OSM footprint 77 is a clean 75.1 x 26.9 m rectangle on a long axis of -14.9 deg, so one bar carries it: 26.9 x 75.1, three floors, stone 0xcdbfa4, centre (-608.4, -45.1), rotation.y -1.311.

The block that used to stand here was a hand-placed 75 x 27 at (-600.4, -44.4) with rotation 1.831 rad, which is about 90 deg off the outline: the bar crossed its own footprint diagonally. It is removed and the measured bar replaces it - the same trap as the Pharmacy wings, caught this time before the aerial.

The name board is on the west end, the only side a road reaches (the nearest service road is 57 m west, the building has 40 m of open ground on every other side), and it reads at 35 m from the road (`fci_eye.png`). The aerial (`fci_air.png`) shows the bar on its outline with the road network around it.

## Jan 2: المبنى الإداري gets its name

The administration compound was already built - four bars hugging the ring OSM gives as one 9886 m2 concave outline (main.js `adminBars`) - but it carried no name, and it could not have one on a wall: the four bars face each other across a courtyard and no face of the compound looks at a road. So the name stands on its own board at the south edge (-240, -312), 9.6 x 1.2 m at 7 m on two posts, facing south down the service road at x -255, and the driver reads it head on. The board is not a bandBlock plate, so it needed its own sight window in `SIGHT_WINDOWS`.

Guest house: not built. There is no footprint for it in the campus data (the footprint list has science, agriculture, education, sport, pharmacy, FCI, hospital, admin, dorms and the hall), so it needs its own Overpass lookup before it can stand on its real outline - guessing a position would put a building where the map has none.

## Jan 2: University Hospital

The outline is one 188 x 77 m compound at 0.58 fill, so it is not one slab: a 106 x 34 m block along the east, and two 50 x 30 m blocks behind it, all on the outline's own axis of 166 deg, 3 floors each, which is the 11 m OSM gives the outline. The east face stands 10 m off the service road up the hospital's east side, so the entrance opens onto it. The outline's west tip is a 5 m sliver that overlaps the 11 m secondary road in OSM, so it stays unbuilt rather than putting a wall in the road.

The name cannot go on a wall here. The two long faces run parallel to the roads that pass them, 13 m and 10 m off, so a band on either is read edge-on; the east face looks up a 6 m service road with a row of broadleaves in front. So the name stands on its own board beside that service road at (-899, 9), facing north up the open stretch of it.

The first placement, (-970, -34) on the diagonal road south of the compound, was wrong: the OSM city blocks south of that road are drawn over the road itself (one spans x -975 to -927 across z -25 to -54), so the board stood inside a building and the chase camera could not be put there either. The east road south of z 0 has the same problem in miniature - the block at x -909 runs to the road's edge, leaving a 2-3 m street - so the only stretch of road with room for a chase camera is the open ground north of z 0, and the board faces that way.

Unverified: the driver-seat frame of the board. Attempts from the open stretch north of it have not yet framed the plate clear of the tree canopy, so the readable-name frame for this faculty is still owed.

## Jan 2: the road always wins

A block whose OSM outline crosses a road was drawn straight over it. South of the hospital one city block covers 50 m of the service road, so the road could not be driven and the chase camera could not be put on it. From today every generic block is cut back to the road edge on the side its own centre sits on, before it is drawn and before its collision shape is registered (`clipRoads` in world.js, corridor = road width / 2 + 0.8 m). Measured after the change: the free corridor south of the hospital widened 4 m on its east side, to the road's own edge.

Hand-built blocks in main.js are not clipped - they are placed deliberately on their own footprints - but a new block must not cross a road either.

The hospital's name board now faces south down that service road, the way a car comes up from the campus, at (-899, 9).

## Jan 2, night: the hospital plate is a size up

The only stop point on the hospital's east road with room for the chase camera is 54 m from the board, where a 9.6 x 1.2 m plate reads at about 20 px. The plate is now 12 x 1.6 m on 8 m posts. Unverified: the frame still has not been captured - the stop point at (-906, -45) puts the camera inside a tree canopy, so the next step is to find a gap in the palms along that road rather than another building measurement.
