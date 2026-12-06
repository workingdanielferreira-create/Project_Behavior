# V3 camera: research for a single-player camera rebuild

Daniel 2026-12-06: *"Instead of focusing on making it a good 2 player experience, I want to focus on making it an amazing 1
player experience."* Research brief: how single-player third-person / open-world games use the camera when exploring, when
something sits in front of or behind it, and in battle. Also how fast it can move before it breaks immersion or makes
people sick.

**How to read this file**
- Every claim from a source has its link in brackets, e.g. [N5] = Nesky mistake #5. The source list is at the bottom.
- *Italic text is not confirmed by a primary source.* It comes from a secondhand summary, a fan or critic, or it is my own
  recommendation or starting number. Plain text is stated by the source it cites.
- I found **no published industry standard for camera speeds in degrees per second**. The numbers in section 6 are what
  the sources give: example defaults from tutorials and shipped-game settings screens, not rules.

---

## 1. The big ideas (what nearly every source agrees on)

1. **Cameras are noticed only when they fail.** Nesky (Journey's camera designer): "Cameras are most noticeable when they
   fail." [GD-Nesky]. In a single-player game the camera's first job is to work, and only then to look good.
2. **The player's intent wins.** If the player turns the camera, it must go that way. Automatic behaviour (recentering,
   framing, hints) waits until the player lets go, and even then waits a little longer [N6, N8, N34, N35; XAG117: "the
   ability to disable automatic camera movement"].
3. **But don't make the player drive the camera.** Moving the character and the camera at the same time is hard ("like
   patting your head and rubbing your stomach"). A good camera works out what the player needs to see so they rarely have
   to touch it [N22].
4. **Game cinematography is player-driven, and function comes first.** Ubisoft's Adam Thiery: "game cinematography is
   player-driven" and "a good game camera is a matter of functionality, rather than cinematography" [Thiery]. Sucker
   Punch's Jason Connell (Ghost of Yōtei): "the more you have control, the better the game is", "It's why we don't really
   have a cinematographer", and also "we do care about the cinematic feel" [Yotei].
5. **In battle, being able to read the fight beats feeling the impact.** Naughty Dog's Christian Wohlwend on God of War
   (2018): a "further pulled back camera" gives "greater field of view of the combat space", so the player can "better track
   multiple targets". Shake was "significantly reduced. While this can hurt impact perception, it greatly improves
   legibility of targets" [PSBlog]. Connell: "The closer the camera is, the harder it is to see incoming attacks. ... Our
   entire game is balanced on making sure you can see enough." [Yotei]
6. **Fast camera moves act like cuts, and cuts disorient.** If the camera has to get somewhere quickly, cut. A fast whip
   is worse than a clean cut [N46]. Avoid "drastic changes of view during action sequences, such as fighting" [Thiery].
7. **Comfort is a setting, not a guess.** People feel motion very differently, so shake, blur, FOV, camera speed and
   automatic camera movement each need a setting [N43, N44, N41; XAG117].

---

## 2. Exploring: the camera when nothing is attacking you

| Technique | What the source says | Source |
|---|---|---|
| Turn toward where you run | Turn the camera's yaw toward the direction of travel. Use the character's **actual velocity**, not the stick direction, so running into a wall doesn't swing the camera into the wall. | [N23] |
| Recenter after a pause | Auto-align starts only once the player has not touched the camera for `alignDelay` (tutorial default **5 s**), and slows as it nears the target angle (smooth range **45°**). | [Catlike] |
| | Shipped example: Sea of Thieves exposes "auto-centre delay **2.0**" and "auto-centre speed **180**" as settings (units not stated on the page). | [XAG117] |
| | *A hobby devlog and forum posts land on about 1–2 s of no input before recentering.* | [AutoCamSearch] |
| Hints after a pause | A hint that snaps back the moment the player lets go of the stick feels bad. Delay it, ideally until the player starts moving. Once a hint has shown the goal, turn it off for explorers. | [N35, N36] |
| Off-centre framing only when still | Journey uses the rule of thirds **only while the player stands still**. When the stick moves, the camera smoothly re-centres, because players steer by the screen centre. Shift the camera sideways for this; **don't roll** it. | [N27] |
| Don't let the hero leave the frame | Smoothing lets the character drift off-centre; set a **maximum offset from centre**, or let the camera lead after sustained running (Yoshi's Island). | [N40] |
| Jumps | Do **not** move the camera up and down with every jump (sudden start and stop, nausea). Mario waits until you land on a higher or lower surface. | [N45] |
| | *Buehler (from an unverified extract): the camera "moves with a delay" after a jump, and only once the character "has exceeded a certain height".* | [Buehler] |
| Long falls / flight | Ramp in with height: show the path going up, tilt down to show the landing spot coming down. Short hops don't need it. | [N28] |
| Slopes | Look ahead of the character for height changes (averaged, not under the feet, which is noisy) and adjust pitch slightly. Check the surface normal so a small wall isn't read as a slope. | [N26] |
| Ledges | Raycast down just ahead; on a drop, raise and pitch the camera so the edge and the character are both visible. | [N25] |
| Looking up / down | Distance, height and FOV should all be functions of **pitch** and change together. Looking up: camera drops and comes closer, FOV widens. Looking down: camera rises and backs off. If distance and FOV change in opposite directions, things visibly "twitch" in size. Other systems add relative modifiers on top. | [N14, N15, N16] |
| Pitch limits | Don't turn at constant speed and stop dead at a limit; ease off as you approach it. | [N47] |
| Things to show | Not just the hero: the ground right around them (walls, ledges), far landmarks (orientation), other characters. | [N21] |
| Getting lost | Journey turns the camera back gently near a region's edge or when the player strays far, instead of arrows. Don't steer hard. | [N30] |
| Designer hints | Raycasts detect shapes, not what matters. Let level/world authoring add camera hints for tight or special places. | [N29] |
| Points of interest | **Near** target: shift the camera sideways/back so it comes into view (rotating makes it spin as you pass). **Far** target: rotate. | [N31, N32] |
| Hero blocking what's ahead | Shift sideways (a natural rule-of-thirds shot) or tilt down over the character's head. | [N33] |

---

## 3. In front of or behind objects: occlusion and collision

The core rule: keep the line of sight from the camera to the character clear [N4], **without** the camera jumping.

| Technique | What the source says | Source |
|---|---|---|
| Move early, not late | Pulling the camera straight in when a ray is blocked makes it jump (a cut). Fan out several rays ("whiskers") from the character and move the camera **round** the obstacle before it blocks. | [N5] |
| Pull in ahead of time | If something is coming between, ease the camera toward the character in advance so the obstacle passes behind it. Never push against the player's own camera input. | [N6] |
| Thin things can pass | A column briefly crossing the view is fine; players can track a briefly hidden character. Tag obstacles "may occlude" or "must not occlude". | [N9] |
| Hills: go over, not round | Raise the camera over a hill. Journey's dunes are ignored by camera rays. Use the hit surface's normal to choose over vs. round. | [N11] |
| Backed into a corner | Raycast backward from the camera; if blocked, move toward the character instead of sliding sideways. | [N12] |
| Near-plane slicing | Keep the character's collision big enough that the camera's near plane never cuts through the model. | [N13] |
| Cast the right shape | "Don't cast a ray. Don't cast a sphere. Cast the near face of the view frustum": four rays from the near-plane corners. | [Undersander] |
| | Tutorial version: a `BoxCast` the size of the near plane so the near rectangle stays outside walls. | [Catlike] |
| | Sphere colliders on the camera are "often the cause" of the camera bouncing off walls. | [Buehler] |
| Snap in, ease out | Cinemachine Deoccluder has separate **Damping When Occluded** ("How quickly to move the camera to avoid an obstacle") and **Damping** ("How quickly to return ... after an occlusion has gone away"), plus **Minimum Occlusion Time** ("Do not take action unless the occlusion has lasted at least this long") and **Smoothing Time** ("Minimum number of seconds to hold the camera at the nearest point"). No default numbers on the page. | [CM-Deocc] |
| | *A Godot camera package (StraySpark) documents "snap in, ease out" with a default of 0 s in, 0.5 s out (from a search summary, not read directly).* | [StraySpark] |
| | Strategies offered by Cinemachine: Pull Camera Forward, Preserve Camera Height (go round at the same height), Preserve Camera Distance. | [CM-Deocc] |
| Return only on input | *Zelda: Tears of the Kingdom: after a wall pushes the camera in, it "doesn't snap back"; it "gradually returns, and only in response to player input", also in combat and lock-on. Credited with reducing motion sickness. (Secondhand: an 80.lv article on a player's observation.)* | [80lv-TotK] |
| Fade what's left | The Witcher 3 dithers near objects transparent ("Geometry Dithering"); For Honor uses a "Cut-Out View" when the camera is inside an object. | [Buehler] |
| See-through barriers | Some barriers (Journey's sand waterfalls) can only be handled by a cut. | [N17] |

---

## 4. Battle: making it alive without getting in the way

### What sources say

- **Distance is a trade-off you choose on purpose.** Closer = more intimate and impactful, but you lose incoming attacks;
  farther = readable. God of War is described both ways by different developers: "further pulled back" for combat
  (Wohlwend) and "very close to Kratos while also keeping the force of the attacks ... without the player ever feeling the
  outrageousness of the camera work" (Team Ninja's Hiroyuki Nishi) [PSBlog]. Ghost of Yōtei's close "Miike Mode" is an
  **optional** setting, and it "created blind spots" that needed "safeguarding" so the game didn't feel like it was cheating
  [Yotei].
- **Show the situation.** Critic Stanislav Costiuc on Ghost of Tsushima group fights: "the camera is not dynamic, or rather
  not dynamic enough ... very rarely will it show the proper full situation with most of the enemies on screen. It also
  doesn't try to push itself in the direction of enemies", so "you literally lose sight of enemies" [Costiuc]. (A critic's
  view, not the developer's.)
- **Warn about what's off screen.** Ghost of Tsushima: "enemies duck when archers are about to fire, so you know when you
  have to dodge" (from the same critique) [Costiuc]. *God of War: enemies keep their last known quadrant relative to Kratos
  while off screen (from a third-party summary of the GDC 2019 talk, not verified against the talk)* [GoW-summary].
  God of War's lock-on was *added late because players asked for it (same caveat)* [GoW-summary].
- **Centre on the fight when it starts.** Batman: Arkham Asylum centres the camera when a fight starts; an Elder Scrolls
  Online add-on centres it when you hit an opponent, "but without zooming any further out" [Buehler].
- **No drastic view changes mid-fight**, and when the view does change, "any change of 2D direction should remain within
  around 90 degrees, the narrower the better" [Thiery].
- **Keep controls steady through cuts.** Stick-forward is camera-relative, so a cut flips the player's "forward". Hold the
  old direction while the same input is held ("controller patches") [Thiery, N18]. (V3 already does this: `input.js`
  `dirHold`.)
- **Lock-on.** Useful for one target, but a critic argues it makes "switching often between different enemies more
  cumbersome" [Costiuc], and a UX write-up on Elden Ring argues deliberate player choices "should not be overridden by a
  guess" the system makes [EldenUX]. *Players say Sekiro / Dark Souls 3 zoom the camera out when locked on to large enemies
  (single forum claims, unverified)* [SoulsForum].
- **Shake: less, smoother, adjustable.** God of War cut shake for legibility [PSBlog]. Players perceive shake very
  differently, so give an intensity setting [N43]. *Squirrel Eiserloh's GDC 2016 talk is credited with the "trauma" model:
  hits add trauma (0–1), it decays over time, visible shake = trauma squared (or another power) so small hits barely show,
  driven by smooth Perlin noise rather than random jitter (all from secondhand implementations of the talk)* [Eiserloh].
- **Hit-stop.** *A short freeze of about 2–5 frames when an attack lands, so the hit registers (from a game-feel guide, not
  a primary source)* [GameFeel]. Popularised by Jan Willem Nijman's "The Art of Screenshake" (2013).
- **Fast moves = cuts.** "Fast moves act like cuts and can cause sickness. If you take control during such a move, make it
  a hard cut instead." [N46]. Cuts should change angle by at least ~30° (the film "30-degree rule"), and not flip across the
  line of action (the "180-degree rule") [N5, N20].
- **No-cut is a choice, not a law.** God of War has no camera cuts, chosen to stay "intimate" and close to Kratos
  [GoW-oneshot]. Nesky warns some games took no-cut "too literally" and whipped the camera instead [N46].

### How battle cameras usually combine (my reading of the above, not a quoted source)

*Exploration camera → fight starts → the same camera eases a little wider and higher, keeps the player on the near side,
biases the framing toward the threats, keeps every live attacker either on screen or signalled, and saves the big
cinematic shots (event shots, slow-mo, letterbox) for moments when the player is not being asked to react: a finisher, a
K.O., a special's wind-up. Anything that turns the view more than ~90° mid-fight is a cut, not a swing.*

---

## 5. Comfort: speeds, FOV, motion sickness

| Point | What the source says | Source |
|---|---|---|
| Wider FOV = less sickness | A small FOV magnifies small movements; Yoshi's Island's fast camera made people feel "akin to seasickness". A larger FOV reduces how much the camera must move. Offer an FOV setting. | [N41] |
| Don't change FOV quickly | Scope zooms and speed-boost FOV widening can cause nausea. | [N42] |
| Walk / run bob | Over-the-shoulder walking shake is slower but still risks nausea; let it be turned off. Gears of War 4's camera "wobbles during running and sprinting". | [N44, Buehler] |
| Too fast or too slow | "too fast or too slow a camera movement can lead to nausea" | [Buehler] |
| Stick response curve | Players push the stick to its limit; use an **S-curve** (logistic) so slow, precise turns are possible. | [N39] |
| Invert option | Provide invert. | [N37] |
| Constant motion is easier | VR guidance: keep "frequency and magnitude of the accelerated camera motion" low, "constant speed if possible". (VR, so stronger than a TV needs, but the direction is the same.) | [VRBP] |
| Settings players expect | Avoid or allow disabling "camera shake, camera bobbing effects, motion blur"; adjustable FOV; horizontal and vertical sensitivity; "the ability to disable automatic camera movement". | [XAG117] |
| Shipped examples | Halo Infinite: 0–100 % sliders for blur, shake, full-screen effects, speed lines, FOV slider (example 97°). Star Wars Jedi: Survivor: shake 0–100, five FOV levels. God of War Ragnarök: camera sway, shake, "cinematic smoothing", motion blur. Minecraft FOV up to 110°. | [XAG117, AccessSearch] |
| Test on others | Children and newcomers find camera problems best, and people often feel sick without saying so; ask them. | [N49] |

### Numbers the sources actually give

- Orbit tutorial defaults: rotation speed **90°/s** (range 1–360), distance **5** units, vertical limits **−30° / +60°**,
  align delay **5 s**, align smooth range **45°** [Catlike].
- Sea of Thieves: auto-centre delay **2.0**, auto-centre speed **180** (no units stated) [XAG117].
- *Splatoon 3: even at max stick sensitivity the camera never reaches 360°/s (third-party analysis)* [SplatoonSearch].
- Direction change across a transition: **≤ ~90°** [Thiery]. Cut angle: **≥ ~30°** [N5].
- Cinemachine Third Person Follow example rig (an example, not defaults): shoulder offset 0.7 / 0.3 / −0.5, vertical arm
  0.5, camera distance 2 [CM-3PF].
- V3 today for comparison: FOV **56°**, follow smoothing **160 ms**, heading turn cap **150°/s**, right-stick yaw
  **2.6 rad/s ≈ 149°/s** and pitch **1.3 rad/s ≈ 74°/s** at 100 %, safe zone **80 %** (`settings.js`, `pad.js`).

---

## 6. What V3 has now, and what was built for two players

From `js/camera.js`, `js/cinecam.js`, `js/actcam.js`, `js/settings.js`, `js/pad.js`:

| Piece | What it does | 1-player fit |
|---|---|---|
| Shot geometry (`ACTCAM.gameShot`, `cinePose`, `evPose`) | Every shot is built from **the line fighter → opponent** (`pa`, `pb`, `sep`, steady axis). | **Two-fighter legacy.** Exploration has no opponent; group fights have many. |
| Modes: shoulder / dynamic / wide / cinematic (C cycles) | Dynamic and Cinematic **cut** between shots on a timer and on events. | Timer cuts fight against "no drastic changes in fights" [Thiery] and "player intent wins" [N6]. |
| Steady camera (`camKeepOn`, safe zone, glide back) | Added 2026-12-04 because the cuts lost your fighter. | Right instinct; it's a patch over the cutting director. |
| Sight lines (`cinecam.js`): swing / rise / pull in, then dither-fade, then X-ray | Matches [N5], [Buehler: dithering]. | **Keep**: this is the occlusion approach the sources recommend. |
| Action camera shots (`cam3d` per action, FX Studio 3D) | Per-move authored shot with slow-mo, crash zoom, letterbox. | **Keep as data**, but gate them (section 7). They fire for the opponent too. |
| Knockback tracking shot, sky shot | Swoop behind a thrown fighter / over a high one. | Fast swoops act like cuts [N46]. Only for big, rare moments. |
| Pad right-stick orbit (`padCamApply`) | An offset on top of the shot. | The player's input should be the **base**, not an offset [N8]. |
| Shake | Smooth sine turn, `shakePct` setting. | Good. Could move to the trauma model. |

---

## 7. Proposed direction (my recommendation, for Daniel to approve)

*Everything in this section is my proposal built on the sources above, not a sourced fact. The numbers are starting
points to tune by playing, not standards.*

*One camera, three layers, instead of four modes:*

1. *Player orbit rig (the base, always on).* Yaw / pitch owned by the player (mouse + right stick, S-curve, invert,
   sensitivity). Distance, height and FOV are one curve of pitch [N14–N16]. Pitch limits eased [N47]. Starting
   numbers: distance ~4.5 m, shoulder offset ~0.5 m to the right, FOV 56–60°, pitch −30°/+60° [Catlike for the limits].
2. *Assist layer (only when the player isn't steering the camera).*
   - Exploration: yaw drifts toward velocity [N23]; recenter after ~1.5 s with no camera input, eased over ~45° [Catlike,
     XAG117]; off-centre "rule of thirds" framing only when standing still [N27]; no vertical follow on small jumps [N45];
     slope and ledge look-ahead [N25, N26].
   - Battle (an enemy within range or aggroed): ease ~15–25 % wider and a little higher; bias the look point toward
     the threats so you and the nearest attackers fit (a weighted group, like Cinemachine Target Group [CM-TG]); keep you
     on the near side; heading turns capped (~120–150°/s, as today); an edge-of-screen marker for attackers off screen
     who are about to strike [Costiuc, GoW-summary]. Lock-on stays optional (T / middle mouse, as today).
   - Any assist change bigger than ~90° is a cut, not a swing [Thiery, N46].
3. *Moments layer (rare, authored).* Action `cam3d` shots, K.O., finishers, destruction. Only for **your** fighter's big
   moves, or the enemy's ultimate wind-up as a warning. Never while you have to react to an incoming hit. Each has a
   cooldown. Everything returns control on release.

*Occlusion:* keep the sight-line system; add snap-in / ease-out timing (in ~0 s, out ~0.5 s, minimum occlusion ~0.1–0.2 s
before reacting) [CM-Deocc, StraySpark]; near-plane casts for walls [Undersander]; thin props (trunks, poles) on the
"may occlude" list so they fade instead of moving the camera [N9]; hills lift the camera over [N11].

*Comfort settings (one group):* camera speed H / V, invert Y, FOV, shake 0–100 %, auto-camera on/off, cinematic moments
on/off, slow-mo on/off, letterbox on/off [XAG117].

*Removed:* Dynamic and Cinematic timer cuts, Wide mode, the fighter → opponent axis as the shot's base, and the steady
guard (not needed once the player owns the base orbit).

### Questions for Daniel before building

1. Remove the old modes outright (C key goes away), or keep Wide as a tactical view?
2. How close do you want it in battle: closer and more intimate (God of War / Yōtei Miike) or pulled back and readable?
3. Should the per-action `cam3d` shots still play when the **opponent** uses a move, or only for your fighter?
4. Mouse-look: should the mouse turn the camera all the time (as in most PC third-person games), or only while a button is
   held? Right and middle mouse are already parry and lock-on.

---

## Sources

- [GD-Nesky] Game Developer, video: "50 common game camera mistakes and how to fix them" (John Nesky, GDC 2014): https://gamedeveloper.com/design/video-50-common-game-camera-mistakes----and-how-to-fix-them · GDC Vault: https://gdcvault.com/play/1020460/50-Camera
- [N#] Mistake numbers from the written translation of Nesky's talk on Habr, part 1: https://habr.com/en/post/272401 · part 2: https://habr.com/en/articles/272825 (*a Russian translation, read in English rendering; wording is approximate*)
- [Thiery] Game Developer, "GDC: Ubisoft's Adam Thiery Talks Camera Theory" (2007): https://www.gamedeveloper.com/game-platforms/gdc-ubisoft-s-adam-thiery-talks-camera-theory
- [PSBlog] PlayStation Blog, developers on God of War (2018) combat (2022): https://blog.playstation.com/?p=370399
- [Yotei] Esquire Singapore, Ghost of Yōtei interview with Jason Connell (2026): https://esquiresg.com/ghost-of-yotei-video-game-interview/
- [Tsushima] VFX Voice, "Creating the Way of the Warrior for Ghost of Tsushima" (Nate Fox, Jason Connell): https://vfxvoice.com/creating-the-way-of-the-warrior-for-ghost-of-tsushima/
- [Costiuc] Game Developer, Ghost of Tsushima design analysis (Stanislav Costiuc, critic): https://www.gamedeveloper.com/game-platforms/ghost-of-tsushima-design-analysis
- [GoW-summary] Third-party summaries of "Evolving Combat in God of War for a New Perspective" (GDC 2019): https://videohighlight.com/v/hE5tWF-Ou2k · https://coconote.app/notes/d7ee8609-618e-4cad-a470-0fff6b470dc4 · talk: https://gdcvault.com/play/1026423/Evolving-Combat-in-God-of
- [GoW-oneshot] Game Developer, Barlog on the single-shot camera: https://gamedeveloper.com/production/barlog-i-god-of-war-i-s-single-shot-camera-trick-was-a-tough-sell-for-devs · GamingBolt: https://gamingbolt.com/god-of-war-director-reveals-why-the-game-will-have-no-camera-cuts
- [Buehler] Game Developer, "Third Person Camera View in Games" (Andreas Buehler, 2019): https://www.gamedeveloper.com/design/third-person-camera-view-in-games-a-record-of-the-most-common-problems-in-modern-games-solutions-taken-from-new-and-retro-games
- [Undersander] Game Developer, "Accurate Collision Zoom for Cameras" (Eric Undersander, 2013): https://gamedeveloper.com/programming/accurate-collision-zoom-for-cameras
- [Catlike] Catlike Coding, Orbit Camera tutorial: https://catlikecoding.com/unity/tutorials/movement/orbit-camera/
- [CM-Deocc] Unity Cinemachine 3.1, Deoccluder: https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/CinemachineDeoccluder.html
- [CM-3PF] Unity Cinemachine 3.1, Third Person Follow: https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/CinemachineThirdPersonFollow.html
- [CM-RC] Unity Cinemachine 3.1, Rotation Composer (dead zone / soft zone / lookahead): https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/CinemachineRotationComposer.html
- [CM-TG] Unity Cinemachine 3.1, Target Group: https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/CinemachineTargetGroup.html
- [StraySpark] StraySpark Godot camera system, third person and deocclusion: https://www.strayspark.studio/docs/godot-camera-system/third-person-and-deocclusion
- [80lv-TotK] 80.lv, camera trick in Zelda: Tears of the Kingdom: https://80.lv/articles/third-person-camera-movement-trick-in-the-legend-of-zelda-tears-of-the-kingdom
- [XAG117] Xbox Accessibility Guideline 117: https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/117
- [AccessSearch] EA, Star Wars Jedi: Survivor accessibility: https://www.ea.com/able/resources/star-wars/star-wars-jedi-survivor/pc/visual · God of War Ragnarök accessibility: https://www.playstation.com/en-ca/games/god-of-war-ragnarok/accessibility/
- [Eiserloh] GDC Vault, "Math for Game Programmers: Juicing Your Cameras With Math" (2016): https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing · implementation notes: https://www.strayspark.studio/docs/godot-camera-system/noise-and-shake · https://bevy.org/examples/camera/2d-screen-shake/
- [GameFeel] Game-feel guide (hit-stop): https://appscale.blog/en/blog/game-feel-juice-hitstop-screenshake-easing-2026 · Vlambeer advice: https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games
- [VRBP] Oculus best practices: https://www.cs.sjtu.edu.cn/~shengbin/course/vr/misc/oculus_bestpractices.pdf
- [EldenUX] UX Collective, improving Elden Ring's lock-on: https://uxdesign.cc/improving-elden-rings-lock-on-experience-3207035bea28
- [SoulsForum] Steam discussion (player claims): https://steamcommunity.com/app/1245620/discussions/0/4343240481093057874
- [AutoCamSearch] Devlog: https://jacobdwoodman.itch.io/gpp/devlog/128871/devlog-4-auto-camera · TV Tropes: https://www.tvtropes.org/pmwiki/pmwiki.php/Main/CameraCentering
- [SplatoonSearch] Splatoon 3 controls analysis: https://damians-eng.github.io/Splatoon-Motion-Controls-Explained
- Reference book (not read here): Mark Haigh-Hutchinson, *Real-Time Cameras* (Metroid Prime's camera programmer): https://www.routledge.com/Real-Time-Cameras-A-Guide-for-Game-Designers-and-Developers/Haigh-Hutchinson/p/book/9780123116345

Not readable from here: the Unreal Engine blog "Six ingredients for a dynamic third person camera" (403), GameRevolution's God
of War cinematography feature (403), and GDC's God of War news page (404).
