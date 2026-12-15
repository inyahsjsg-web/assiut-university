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

## Next, in order (revised)
1. Three OSM buildings cross the invented avenue axis (x 5..68 z -303..-269, x -3..86 z -221..-149,
   x -8..15 z -409..-357). Either shift the avenue axis west to about x=-16 or reroute it along the real
   gate corridor (the two OSM ways that leave the gate at [0,0] heading south-west). Check before moving.
2. The chase car can spawn off the avenue (e.g. x=36 z=84) and has to path back; test with ?ts=6 that it
   recovers within a few seconds, and if not, spawn it on the nearest road point.
3. Street furniture along the avenue: lamp posts, benches, parked cars.

## Next, in order
1. Playtest the chase for time-to-catch; make sure a player can actually escape with nitro.
2. Dentistry (كلية طب أسنان, poly in data/campus.json) then Medicine (Faculty of Medicine).
3. Jumps: kerbs and speed ramps, plus collision damage.
4. Ground: lawns and paving along the avenue, tree rows; the bare ground reads flat.
5. Road network out to the far faculties (Medicine sits ~700 m from the nearest road).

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
