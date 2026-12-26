# Breast physics: anatomy, mechanics and how V3 should simulate it

## BRIEF: read and restate this to yourself BEFORE ANY breast action (Daniel 2026-12-24)

Daniel's order: this brief is the first thing read before any breast shape / hang / jiggle / physics / skin
weight action, on any character or the base set. Restate it to yourself, check the task against it, and only then
start. Every line is backed by the section named (sources there); *italics* = reading, not a source.

**What a breast is.** A sack of skin filled with soft tissue, mostly fat with a smaller fibroglandular share
(section 2.1), sitting on the chest muscle. The back slides on a loose layer over the muscle (3.3); it is held by
the skin and by the ring round its base (circummammary ligament, 3.2) with Cooper's ligaments running through it.

**Where it sits.** 2nd-3rd rib to the fold at the 5th-6th rib, sternum edge to the anterior / mid axillary line
(3.1). The ring is strongest at the middle (sternum) and the fold, loose at the outer side, and "very thin,
virtually no fat" at the top (3.2). A distinct upper-outer "axillary tail" of breast fat is taught in older
anatomy but a 2022 study found it "rarely if ever present" (Teplica et al., PRS Global Open 2022,
[DOAJ](https://doaj.org/article/8c88af3ae5214b1eaf7da55de254904b);
[Wikipedia: Tail of Spence](https://en.wikipedia.org/wiki/Tail_of_Spence)): don't build a full bulge there.

**How it hangs (standing).** Nothing rigid holds it up: gravity pulls the soft filling down inside the skin. So
the upper slope is thin skin and fascia drawn from the chest down to the mass, "flowing from the chest" (3.2, 3.4);
the volume collects in the full, round lower part that sits on and overhangs the fold (3.4). Looser, heavier
breasts sit lower (ptosis, 4.2).

**How it moves.** The filling is near incompressible (Poisson ~0.49, 2.3): it changes shape, never volume. It goes
to whatever side faces the ground: forward into a narrow neck and round bulb leaning over (3.4), outward toward
the armpits lying back (5.1), toward the collarbone upside down. It lags and sways after the body moves (5.2).
Skin is soft at small stretch then stiffens sharply (4.2).

**What this means for any fix.**
- Thinner upper / outer upper breast = that skin pulled DOWN and the tissue moved to the lower part, volume kept.
  Never remove the volume or push it into the chest: PR 654 did that (shrank the breast) and Daniel rejected it.
- One setup for every position; the shape comes from the physics; Daniel's references judge it
  (project memory `v3-breast-hang.md`).
- Lucia's physics holds her standing shape at exactly her model (gravity compensation, 5.4): no physics setting
  changes how she looks standing. Changing standing = changing her start shape or that compensation.
- Before acting on one of Daniel's pictures or marks: reproduce it (default state: standing, no lean / clip) and
  confirm what the marks mean in his words. Don't guess, don't pass an assumption on as fact.

---

Reference for the physics-based breast asset (Daniel 2026-12-23). Read this before any work on breast shape,
hang, jiggle or the breast asset. It records what the real thing is made of, how it is held on the body, how it
moves and how the skin behaves, with sources, then what that means for the simulation.

Rule for this file: a plain sentence is backed by the source cited next to it. A sentence in *italics* is my own
reading, a calculation built on assumptions, or something I could not confirm in a source. Check italic lines
before relying on them, and replace them with a source when one is found.

---

## 1. Why the old approach kept failing

Everything before this (PRs 622-635, `rfHangSetup` / `rfHangSim` / hang morphs, sag bone, tear drop) tried to
get the right shape by **storing shapes**: one morph per gravity direction, blended by where gravity points, plus
bone springs for the bounce. That fails for structural reasons, not tuning reasons:

- A blend of a few stored shapes is only right at those shapes. Every angle in between is a mix of two wrong
  answers, so every fix for one view breaks another (Daniel: "the moment the angle changes, everything else is bad").
- The stored shapes were simulated on the model's own skin mesh. Lucia's mesh has one triangle row at the fold, so
  the result depended on her topology, not on the physics (see project memory `v3-breast-hang.md`).
- A bone spring moves the breast as one rigid lump. Real tissue changes shape as it moves: it stretches the skin
  on one side and bunches it on the other.
- *The models we import are already sculpted in their standing, gravity-loaded shape. Applying gravity on top of
  that shape sags it twice. The biomechanics literature solves this explicitly (section 5.4); we never did.*

The fix Daniel asked for is to stop storing answers and simulate the thing itself: a skin sack, anchored the way
the real one is anchored, filled with tissue that behaves the way the real tissue behaves. Sections 2-5 are what
"the way the real one is" means.

---

## 2. What is inside: the tissue

### 2.1 Make-up

- The breast is mostly fat with a smaller fibroglandular part. In 176 healthy women aged 25-29 the dense
  (fibroglandular) share by MRI was 20.5 % (no children) and 16.0 % (had children); absolute dense volume
  85 cm³ / 62 cm³ ([PMC2885945](https://pmc.ncbi.nlm.nih.gov/articles/PMC2885945)). So in a young adult roughly
  **80 % of the volume is fat**. The share varies a lot between people (MRI grades from ~6 % to ~50 % dense,
  [PMC3960004](https://pmc.ncbi.nlm.nih.gov/articles/PMC3960004)).
- Fibroglandular share falls with age in every group measured
  ([PMC3680938](https://pmc.ncbi.nlm.nih.gov/articles/PMC3680938)).
- Density: measured average 0.98 g/ml, SD 0.05
  ([Reduction Mammaplasty: What Cup Size Will I Be?, PMC6635214](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6635214/)).
  The often-quoted 0.9 g/cm³ is an approximation, not a measurement. Use **~980 kg/m³**.
- Weight: one secondary source gives ~450-600 g per side for a C cup and ~680 g for a D cup
  ([biologyinsights](https://biologyinsights.com/how-much-does-a-breast-weigh/)). *Cup size is a poor volume
  measure (the same PMC6635214 paper shows bra sizing under-reads volume), so treat these as rough. For the sim,
  mass = volume x 980 kg/m³ from the actual mesh volume is better than any cup table.*

### 2.2 How the tissue is arranged (the compartments)

From cadaver dissection of 12 breasts (Rehnke et al. 2018,
[PMC6211786](https://pmc.ncbi.nlm.nih.gov/articles/PMC6211786/)), from the skin inward:

| Layer | Thickness | Note |
|---|---|---|
| Skin (dermis) | 0.5-2 mm (section 4) | |
| Subcutaneous fat | 2-3 mm | |
| Anterior lamella fascia | "nearly nonexistent" | thin sheet |
| Anterior lamella fat | ~10 mm over the gland | 2-3x thicker than the fat behind |
| Corpus mammae (gland) | the core | sits in its own "corpus lamina" |
| Posterior lamella fat | thinner | |
| Posterior lamella fascia | "several times thicker" than the front one | the floor of the sack |
| Retromammary (subglandular) space | loose areolar tissue | "allows for breast movement and prevents its attachment from being rigid" |
| Pectoral fascia, pectoralis major, ribs | | the chest wall |

- At the areola there is **no fat** between the skin and the gland (same source). *So the nipple-areola sits
  directly on the firmer gland core and keeps its shape more than the fatty surface round it.*
- Cooper's ligaments run "from the posterior lamina fascia up through the corpus" to the dermis and anchor the skin
  (same source). A biomechanics paper notes they are not strained at rest, which is what lets the breast move
  naturally ([arXiv 1811.10221](https://arxiv.org/pdf/1811.10221), section "Boundary conditions").
- The same paper's figure describes the whole support matrix as behaving "like a filled vegetable mesh bag".
  *That is the key picture: not a liquid in a balloon, but soft lumps (fat lobules) in a loose net of fibres tied
  to the skin and to the floor. The fat can move and pool, but the net limits how far any part can go, and it does
  not slosh or ripple like water.*

### 2.3 How soft it is (this is the important number)

- Fitting a finite element model to the same woman's breast in three positions, the tissue that matched reality
  was **0.2-0.3 kPa** for the breast tissue, **~4 kPa** for the skin and **~120 kPa** for the fascia, all nearly
  incompressible (Poisson's ratio 0.49) ([arXiv 1811.10221](https://arxiv.org/pdf/1811.10221)). The authors stress
  that "it is only with such small values together with sliding boundary conditions that prone and supine
  configurations were accurately estimated."
- Measured values in the literature range from 0.2 to 60 kPa depending on method; in-vivo gravity fits give
  0.2-6 kPa, ex-vivo indentation 3-60 kPa (same paper, introduction). Another FE set uses ~3.2 kPa for both fat and
  gland ([PMC6148821](https://pmc.ncbi.nlm.nih.gov/articles/PMC6148821/table/Tab1)).
- Under gravity the strains go past the linear range, so a hyperelastic (non-linear) material is needed
  (arXiv 1811.10221 introduction).

*What this means, as a back-of-envelope check: the weight pressure at the bottom of a 10 cm tall breast is
ρ·g·h = 980 x 9.81 x 0.1 ≈ 960 Pa. The tissue's own stiffness (~250 Pa) is far smaller than that, so the tissue
alone cannot hold its shape at all: it would slump like a very thick jelly. What holds the shape is the skin
(~16x stiffer, and in tension over a large area), the fascia floor and the ligament ring. That is exactly
Daniel's "sack": the sack carries the load, the filling gives it volume and weight.*

### 2.4 Is it a fluid?

- It is **nearly incompressible** (Poisson 0.49-0.499 in every model found, e.g. arXiv 1811.10221;
  [Physically Based Shape Matching, Müller 2022](https://matthias-research.github.io/pages/publications/Physically_Based_Shape_Matching___SCA_2022.pdf)
  notes fat and breast-like tissue are nearly incompressible). Squeezed in one place, it bulges in another; the
  volume stays the same. Tumour volume measured prone vs supine was identical to 0.01 %
  ([Nature Sci Rep 2020, PMC7078262](https://pmc.ncbi.nlm.nih.gov/articles/PMC7078262/)).
- It has **some shear stiffness** (it is a soft solid, 0.2-0.3 kPa), held together by the fibre net. Water has none.
- *So the right model is "incompressible, very soft solid" (behaves fluid-like in how it redistributes volume, but
  springs back and does not slosh), not a true liquid. A true fluid simulation would look like a water balloon:
  waves running over the surface, sloshing for a long time after a stop. That is the wrong look.*

---

## 3. The socket: where it sits and how it is held

### 3.1 The footprint

- Gross anatomy: from the 2nd-3rd rib above to the inframammary fold (6th-7th rib) below; from the edge of the
  sternum to the anterior or mid axillary line at the side. Surgical limits are wider: clavicle to 7th-8th rib
  ([lecture deck](https://www.slideshare.net/madhuujwala/anatomicalbasisofspreadofbreastcarcinoma-160221093656converted)).
  *That deck is not peer-reviewed; the numbers agree with general anatomy texts but I did not confirm them in
  Gray's.*
- The inframammary fold sits at the 5th rib medially and reaches the 6th intercostal space at its lowest
  ([slideshare, McClellan](https://fr.slideshare.net/wtmcclellan/the-inframammary-crease)); Rehnke places the
  inframammary part of the ring between the 5th rib and 6th interspace, over the junction of rectus abdominis and
  pectoralis major ([PMC6211786](https://pmc.ncbi.nlm.nih.gov/articles/PMC6211786/)). The literature disagrees on
  whether the fold is a true ligament (same source).

### 3.2 The ring that holds it (circummammary ligament)

Rehnke 2018 (PMC6211786): the two fascia layers fuse round the breast into a 3D ring of collagen and fat
attached to the deep chest fascia. Its strength is **not the same all round**:

| Part of the ring | Strength (quoted) | Consequence for the sim |
|---|---|---|
| Medial (sternum, from ~4th costal cartilage) | "the zone with the strongest anchorage" | inner edge barely moves; the breasts don't swing into the middle much |
| Inferior (the fold) | strong, thick and wide (wider with more body fat) | the fold line stays put on the ribs; tissue hangs OVER it |
| Lateral (over serratus anterior) | "less dense and cover a larger area" | the outer side is the loose side: lying back the breast spreads toward the armpit |
| Superior (to the clavipectoral fascia) | "very thin and contains virtually no fat" | the upper pole is a thin stretched slope from the chest, not a bulge |

The FE paper models the same structures as tension-only cables: an inframammary ligament (6th-7th rib) that
continues as a deep lateral ligament to the axillary fascia and a deep cranial ligament to the clavicle, plus a
deep medial ligament on the sternal line (arXiv 1811.10221).

### 3.3 It slides on the chest

- The retromammary space is loose tissue that "allows the breast tissue to slide over the chest"; the breast is
  "firmly attached to the deep fascia via suspensory ligaments but moves freely over the pectoralis muscle"
  (arXiv 1811.10221). Models that glued the back of the breast to the chest wall were over-constrained and got the
  sideways motion wrong; the newer models use a frictionless or low-friction sliding contact (same paper,
  introduction).
- In that model, friction barely mattered; how far the base slides was set by the fascia's stiffness and the
  ligaments (same paper).

*Consequence: the back of the breast is not welded to the chest. It is a floor that can slide a little over the
ribs, held by the ring (strong medially and below, loose laterally and above). Most of the "where does it go when
she leans / lies down" behaviour comes from this sliding plus the skin, not from bending one bone.*

### 3.4 Daniel's "socket stems from the top of the pec"

Daniel's principle (2026-12-23): the skin socket stems from the top of the pec, the fat moves round that socket by
position and collects in the low part. The anatomy agrees and adds detail:
- The upper attachment is thin and fat-free (3.2), so the upper slope is skin and thin fascia drawn from the chest
  down to the mass: it "flows from the chest", as his drawing shows.
- The strong lower fold means the mass sits on and overhangs the fold when upright; the lower pole is where the
  volume collects.
- *Leaning forward 90°, the fold and the medial edge stay fixed, the loose upper and lateral parts let the mass
  swing away from the chest, the skin of the upper slope becomes the "neck" and the fat collects in a round bulb at
  the bottom with the nipple at the low point. That matches his reference (narrow neck, round bulb). This is a
  reading of the mechanics, not a measured result.*

---

## 4. The skin envelope

### 4.1 Thickness

- Normal breast skin is 0.5-2 mm on mammography and ultrasound
  ([IARC screening atlas](https://screening.iarc.fr/atlasbreastdetail.php?Index=88)). Dedicated breast CT on 136
  women: mean 1.44 ± 0.25 mm, range 0.87-2.34 mm
  ([PubMed 23464328](https://pubmed.ncbi.nlm.nih.gov/23464328/)).
- The skin thickens to form the areola (IARC atlas). Thickness differs significantly between quadrants for some
  imaging methods ([OSTI 22325159](https://www.osti.gov/biblio/22325159-su-variation-measurements-breast-skin-thickness-obtained-using-different-imaging-modalities)).
  *I could not get per-quadrant numbers (Ulger 2003 full text needed).*

### 4.2 How far it stretches with position

- Going from lying (supine) to upright stretches parts of the breast skin a lot: peak principal stretch ratio
  **1.25-1.60** between subjects, and the breast's boundaries move significantly relative to the skeleton and the
  sternal notch (Khatam et al. 2015, Med Eng Phys 37(1):13-22,
  [3dMD summary](https://3dmd.com/2015/01/26/in-vivo-quantification-of-human-breast-deformation-associated-with-the-position-change-from-supine-to-upright-hamed-khatam-gregory-p-reece-michelle-c-fingeret-mia-k-markey-krishnaswamy-ravi-ch/)).
  So in normal daily positions skin stretches up to 60 % in places. *The abstract does not say where; from the
  mechanics, the most stretched areas should be the upper slope and the lower pole when upright, since those carry
  the weight. Unconfirmed.*
- Skin is stiffer along Langer's tension lines than across them, about 2.2 : 1, because the dermal collagen is
  aligned with them ([arXiv 1302.3022](https://arxiv.org/pdf/1302.3022v1.pdf)). *I found no breast-specific map of
  those lines; it should not block the first version (isotropic skin is what the validated FE models used).*
- Skin is soft at small stretch (elastin carries it, up to ~50 % in one review) then stiffens sharply as the
  collagen fibres straighten (same source). Back skin failed at 54 ± 17 % strain in tension tests (same source).
  *That "soft, then a hard stop" curve is what makes a breast bounce stiffer when it falls than when it rises
  (5.2), and what gives the hanging shape its rounded, firm bottom: the skin there has reached the stiff part.*
- Over years, pregnancy and weight changes stretch the envelope permanently and the skin loses elasticity with age;
  surgeons grade the result (ptosis) by where the nipple sits relative to the fold
  ([Wikipedia: Ptosis (breasts)](https://en.wikipedia.org/wiki/Ptosis_(breasts))): grade 1 just below the fold,
  grade 3 well below with no lower-pole tissue under it; pseudoptosis = the lower pole sags while the nipple stays
  at or above the fold.

### 4.3 How it thins

*Skin, like the tissue, is close to incompressible (all FE models use Poisson ~0.49). For an incompressible sheet,
thickness x stretch in one direction x stretch in the other stays constant. So a patch stretched 1.6 x 1.1 is
1/1.76 = 57 % of its rest thickness: ~1.4 mm becomes ~0.8 mm. This is a standard consequence of incompressibility,
not a measurement of breast skin.*

### 4.4 How stretch looks

- Skin stretched taut over a full volume becomes smooth and reflective; thinner skin reflects more light
  ([scienceinsights](https://scienceinsights.org/what-causes-shiny-skin-on-lower-legs/)); skin that passes more light
  shows the veins under it ([Healthline: translucent skin](https://www.healthline.com/health/translucent-skin)).
  These are medical / consumer sources about legs and general skin, not breast studies.
- *So, for shading: where the skin is stretched (upper slope when hanging, lower pole when full) it should look
  smoother, slightly glossier and slightly more translucent (more subsurface colour, faint veins). Where it is
  compressed (the fold when the breast rests on the ribs, the inner side when pressed together) it bunches into soft
  creases. Neither has been checked against a breast-specific source.*
- Permanent stretch shows as stretch marks (striae). *Not needed for the physics; a texture matter.*

---

## 5. How it moves

### 5.1 Changing position (static shape)

- Prone to supine (face down to face up), tumours inside moved a mean 27.8 mm relative to the nipple and 63 mm
  relative to the sternum, mostly outward; outer-breast tissue moved outward and downward
  ([PMC7078262](https://pmc.ncbi.nlm.nih.gov/articles/PMC7078262/)). Another study: nipple displacements between
  prone MRI and supine of 27-84 mm by direction ([PubMed 22502792](https://pubmed.ncbi.nlm.nih.gov/22502792/)).
- Softer, bigger breasts change shape more ([PMC11953119](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11953119/)).
- *The outward drift lying back is the loose lateral ring (3.2) letting the mass slide round the curve of the ribs
  toward the armpit, which matches Daniel's reference "flattened, spread outward toward the armpits".*

### 5.2 Bounce (dynamic)

- Unsupported breast movement: 4.2 ± 1.0 cm walking, 15.2 ± 4.2 cm running; above 10 km/h about half of it is
  vertical
  ([Portsmouth, Scurr et al.](https://researchportal.port.ac.uk/en/publications/supported-and-unsupported-breast-displacement-in-three-dimensions/)).
  Vertical displacement, velocity and acceleration peak at, before and after mid-stance
  ([Scurr, White & Hedger 2010](https://researchportal.port.ac.uk/en/publications/the-effect-of-breast-support-on-the-kinematics-of-the-breast-duri/)).
- Movement is in all three directions (vertical, side to side, front to back); sports bras do not cut the side to
  side movement much in small breasts
  ([Chen et al. 2021](https://yadda.icm.edu.pl/baztech/element/bwmeta1.element.baztech-2d0e25b5-c44a-43e7-8095-8c9328645fe1)).
- A piecewise spring model fitted to bare-breasted running (RMS error ≤ 2.6 %) needs a **different stiffness each
  way**: ~73.5 N/m above the rest position and ~658 N/m below it, damping ~1.8-2.1 N·s/m
  ([Cai et al. 2017, J Biomech](https://repository.eduhk.hk/en/publications/a-piecewise-mass-spring-damper-model-of-the-human-breast/)).
  The breast is ~9x stiffer moving down (skin and ligaments in tension) than moving up (they go slack).
- A finite element model of one subject's breast gave first free-vibration modes near 4.9-5.0 Hz, and the measured
  vertical response peaked at a 4 Hz step rate
  ([ResearchGate table](https://www.researchgate.net/figure/The-first-10-natural-frequencies-of-subject-As-breast-determined-with-and-without_tbl1_236066359)).
- *With a 0.4-0.5 kg breast, Cai's values give ~5.8-6.4 Hz downward and ~1.9-2.1 Hz upward, damping ratio ~0.05
  (lightly damped). The mass is my assumption, so these are estimates. They agree with the ~5 Hz FE figure and
  with the project's own lesson that flesh should sit at 5-10 Hz to avoid ringing with the ~2.7 Hz stride
  (project memory `v3-jiggle.md`).*
- Over a 5 km run, displacement grows 15-22 % even in a high-support bra
  ([Milligan, Mills & Scurr](https://researchportal.port.ac.uk/en/publications/breast-displacement-in-three-dimensions-during-the-walking-and-ru/)).
  *Not needed for a fight game.*

### 5.3 What a bra or clothing does

- Support reduces displacement and velocity without changing their pattern (Scurr 2010, above). *In the sim a
  garment is a second, stiffer envelope over the skin that limits stretch and pushes the shape toward the cup;
  tightness is one number.*

### 5.4 The rest shape problem (do this or everything sags twice)

- Every imaged or modelled breast is already under gravity. FE work first computes the **stress-free (unloaded)
  geometry** by a fixed-point iteration: simulate gravity on a guess, compare with the real shape, move the guess by
  the difference, repeat until within 1 mm (arXiv 1811.10221, "stress-free geometry"; that paper also notes the
  fixed-point approach is the best trade-off of cost and accuracy).
- *For us: the body as modelled (standing, T- or A-pose) is the loaded shape.*
- **What the build does instead (2026-12-23):** the fixed-point solve was tried first and failed on our soft
  tissue: with a filling of about 0.25 kPa the guess diverged (errors up to 2.3 m) instead of settling. The cage now
  uses **gravity compensation**: the modelled shape IS the rest shape, and the standing pull the chest frame carries
  (straight down in the body's own bind frame) is subtracted from gravity every step. Standing upright the sim
  therefore adds nothing (the model exactly as made, which is Daniel's top rule), and only a CHANGE of where down
  points, or motion, moves it. *This is an approximation: the skin's rest lengths are the loaded (stretched) ones, so
  a part that is unloaded (the lower pole when lying back) does not shorten the way real stretched skin would.*

---

## 6. Ways to simulate it live, compared

| Method | What it is | Good | Bad | Verdict |
|---|---|---|---|---|
| Stored shapes blended by gravity (what we had) | morph per direction | cheap | only right at the stored directions; no shape change in motion | dropped |
| Bone springs (current jiggle) | one or two bones on springs | cheap, works with skinning | moves a rigid lump; no stretch, no pooling | keep for small parts, not breasts |
| Pressure balloon ([Matyka & Ollila 2004](https://arxiv.org/pdf/physics/0407003)) | spring skin + uniform gas pressure | real time, simple | behaves "like a balloon filled only with air", pressure the same everywhere, so no weight collecting at the bottom ([Wikipedia: Soft-body dynamics](https://en.wikipedia.org/wiki/Soft-body_dynamics)) | wrong look |
| True fluid in a skin (SPH / FLIP particles) | Daniel's literal idea | real pooling | far too costly for every fighter every frame (Matyka's survey calls fluid models unsuited to real time); and the tissue is not a liquid (2.4): it would slosh and ripple like a water balloon | not recommended |
| Shape matching ([Müller](https://matthias-research.github.io/pages/publications/Physically_Based_Shape_Matching___SCA_2022.pdf)) | particles pulled toward a best-fit rest shape | very fast, stable | plain version does not keep volume; the 2022 physically based version does and matches FEM when its groups are tetrahedra | close second |
| **Tetrahedral XPBD soft body with a skin layer** | a coarse cage of tetrahedra filling the breast, near-incompressible soft filling, a stiffer skin shell with a stretch limit, a sliding floor and a ring of tension cables; the visible mesh is carried by the cage | the same structure as the validated FE models (soft incompressible filling, stiff skin, sliding base, ligament cables), unconditionally stable, real time; the shape at any angle comes out of the physics | needs a cage built per body (automatic at setup) and an unloaded-rest solve | **recommended** |

Notes on the recommended method:
- XPBD (extended position based dynamics) with tetrahedra and per-tet volume preservation is the standard real-time
  way to get near-incompressible soft bodies; a high-detail visible mesh is embedded in a low-resolution tet cage
  with barycentric weights, giving about a 100x speed-up, because ~3,000 tets capture the motion of a 60,000-triangle
  model ([Ten Minute Physics 12, slides](https://matthias-research.github.io/pages/tenMinutePhysics/12-softBodySkinning.pdf)).
  A Three.js library already does tetrahedralise + soft body in the browser on the GPU
  ([Tetrament](https://github.com/zalo/Tetrament)).
- Epic's Chaos Flesh uses the same idea (tet mesh to hold volume, low resolution live) and warns that high
  resolution tet sims will not run in real time ([Chaos Flesh overview](https://dev.epicgames.com/documentation/unreal-engine/chaos-flesh-overview)).
- *Frame rate estimate: one breast needs a few hundred tets, not thousands (it is a small, smooth shape). A few
  hundred tets x ~10 substeps in plain JavaScript should cost well under 1 ms per breast per frame on a desktop
  CPU. This is an estimate; it must be measured in the game with several fighters before it ships.*
- *The teardrop, the pooling at the bottom and the lateral spread are not authored: they come from gravity on a
  soft incompressible filling held by a skin that gets stiff past its slack, fixed strongly at the fold and inner
  edge, loosely at the top and side. If a pose looks wrong, the fault is in one of those named parts (section 7),
  which is the point of building it this way.*

---

## 7. The asset: parts and settings (each one maps to anatomy)

| Part | Anatomy (section) | Setting(s) |
|---|---|---|
| Footprint ring on the body's skin | 3.1 | picked per body (fold line, sternum edge, side, top), saved with the base |
| Ring anchor strength by side | 3.2 | medial (strongest), inferior (strong), lateral (loose), superior (thin) |
| Sliding floor over the ribs | 3.3 | slide amount (how far the base can move over the chest) |
| Filling | 2.1-2.4 | volume (from the mesh), density 980 kg/m³, softness (shear), volume keep (near 100 %) |
| Gland core under the nipple | 2.2 | core size / firmness (keeps the areola shape) |
| Skin shell | 4.1-4.2 | thickness, stiffness, slack (how far before it goes stiff) = youth / ptosis |
| Cooper's ligament tethers (skin to floor) | 2.2 | laxity |
| Bounce | 5.2 | damping (light), up/down asymmetry comes from the skin slack by itself |
| Garment | 5.3 | support (0 = bare), cup shape follows the clothing mesh |
| Skin look | 4.3-4.4 | stretch shading on / off (smoother, glossier where stretched, creases where compressed) |

*Defaults should be the anatomy values above, so a new body looks right before anyone touches a slider, and
every slider names a real structure, so "wrong at this angle" points to which one to change.*

---

## 8. How to diagnose a wrong shape with this

| You see | Real-world cause | Look at |
|---|---|---|
| Flat or shelf-like underside standing | skin too stiff at the lower pole, or filling not heavy enough | skin slack, density / softness |
| Hard ring at the edge from below | footprint glued rigidly with no slide; or the body mesh too coarse at the fold | slide, ring strength, render subdivision |
| Hanging forward: pointed cone, no bulb | upper skin not stretching (neck can't form), or volume lost | skin slack on the upper slope, volume keep |
| Lying back: stays up like a dome | lateral ring too strong, no slide | lateral strength, slide |
| Lying back: pours into the armpit | lateral ring too loose | lateral strength |
| Bounces like a water balloon, ripples | too little shear, too little damping (fluid-like) | softness up a bit, damping |
| Moves as one rigid lump | filling too stiff, or the sim is a bone spring | softness |
| Standing pose differs from the model | unloaded rest shape not solved | section 5.4 |
| Breast slides into the middle | medial anchor too weak | medial strength |

---

## 9. Open points (not decided by research)

- Decided by Daniel 2026-12-23 (card): the cage drives the **body's own** breast mesh (no seam, its own texture).
  He also asked for a standalone **base set** for bodies without breasts of their own: built, see 10.3.
- *Per-quadrant skin thickness and a breast Langer-line map: not found; isotropic for now.*
- *Collision with arms and the other breast: the existing jiggle collision (RIG_SPEC 15) is per bone; the cage has
  only the chest-wall plane. Not built.*

---

## 10. What was built (2026-12-23) and how it measures

### 10.1 The simulation (`v3/js/rigfit.js`, section "physics-based flesh")

- Turned on per jiggle joint: `rig.jiggle.<joint>.flesh = {on: 1, ...}` (Weight Studio 3D: tick **Physical flesh**
  on the pectoral joint). While on, that joint's bone spring, Sag, Weight shift, Tear drop and Hang shapes are not used.
- At load: the skin the joint carries (skin weight share > 0.15) is filled with a lattice of cubes (`cell`, default
  1.7 cm), each split into 6 tetrahedra (Kuhn split, so neighbours share faces). The layer behind the chest plane is
  pinned to the chest; the next layer is the base (held by side: `med` / `inf` / `lat` / `sup`, stronger toward the
  edge) on loose "slide" edges; the outside layer is the skin (edges soft until stretched past `slack`, then
  `TIGHT` x stiffer); everything inside is the filling (soft, volume kept per tetrahedron, compliance 1e-12).
- XPBD, `sub` substeps (default 8) per 60 Hz step, damping relative to how the chest carries it (a steady run adds
  no drag). Mass = the real volume inside the skin (not the slightly bigger cage) x 980 kg/m³ x `mass`.
- The body's own skin follows the cage through one live shape key (`PB_flesh`, influence 1) with normals, so the
  rig and every other morph are untouched. Smoothing: 4 passes over the cage, 3 along the skin, 4 on the normals
  (the cage moves the skin by a flat piece per tetrahedron, which otherwise shows as ridges in the shading). A skin
  point the arm mostly carries is not moved (that made fins at the armpit).
- Shake / jolts in the studios reach it (`RF_FLESH.KICK`).

### 10.2 Measured on Lucia (headless test page, both breasts)

| What | Result | Reference | Verdict |
|---|---|---|---|
| Standing, no motion | identical to the model | model as made | right (by construction) |
| Volume (tissue inside the skin) | 843 ml / 1054 ml (L / R) | *large breast, roughly 700-1000 ml* | *plausible; the 25 % L/R difference comes from where the painted weights put each footprint, not from the mesh. Not checked further* |
| Lean 90 (on all fours) | teardrop with a neck, nipple at the bottom, tip moves ~4 cm | Daniel's reference: narrow neck, round bulb | right look |
| Lying back | slides ~1.3-2.1 cm toward the head, ~0.9 cm back, ~0.2-0.5 cm outward (pass 2) | **no upright-to-supine figure found yet.** The ~28 mm in 5.1 is prone vs supine (gravity fully reversed), a bigger change than standing to lying back, so it was the wrong yardstick | outward drift now there and in the right direction; size unconfirmed |
| Bounce after a drop | ~3.7 Hz, settles in ~0.4 s; downward travel 4.5 cm vs upward 1.6 cm after a jump | ~5-6 Hz (5.2) | a little soft (see 10.4) |
| Frame cost | ~7.5-8 ms per tick for both breasts on this test machine (pass 1: 8.4-8.5 ms) | the estimate in 6 said "well under 1 ms" | **the estimate was too low**; must be measured in the game on Windows |
| Build at load | ~0.4-0.7 s for both, + ~0.2 s for the skin map (pass 2) | | fine |

### 10.4 Pass 2 (2026-12-23 evening): what changed and what it showed
- **Frame cost.** The skin's move (cage -> each skin point by its tetrahedron, then 3 smoothing passes along the
  skin) is linear, so it is now precomputed at setup as one weighted sum per skin point over the cage points
  (`rfFleshSkinOp`, ~200 k weights on Lucia). Rendered views are the same as before to within JPEG noise. Gain
  ~10 % here: most of the time is the XPBD solve (~3 ms) and the normals (~2 ms), which are not linear. *A cheaper
  solver would change the physics settings, so it was not swapped.*
- **Lying back.** Two causes, both fixed: (1) the ring's hold was so stiff at any setting (150x the skin) that
  "outer 0.3" held as hard as "inner 0.9"; the hold is now a stiffness that drops a decade per quarter of the setting
  (`RF_FLESH.HOLD_DEC` 4). (2) The flat floor had no rib curve: the floor is now read as the ribs rolled flat (axis
  on the body's middle, radius from how far the chest faces outward at the breast, 15-20 cm on Lucia) and each cage
  point feels the load turned by the angle the ribs have turned under it (`rfFleshRibs`, `RF_FLESH.RIB`). A first
  try with a cylinder wall did nothing: the cage's base never pressed into it because the loose layer carries it.
- **Bounce.** *A linear spring at 5 Hz can only hang g / (2 pi 5)^2 = 1 cm, so a cage tuned to 5 Hz hangs far less
  leaning forward. Real tissue gets both from its non-linear stiffness (5.2: soft at first, then the skin takes it).*
  Measured: Skin 0.7 + Softness 0.3 gives 4.7 Hz but the lean-90 tip moves ~30 % less (1.1 vs 1.5 cm). The
  defaults were left as they are (look first); both sliders are in Weight Studio.
- **Base set boxy.** The profile had a vertical wall at the rim and a flat front. The rim now runs out into the
  chest (exponent b > 1 on the upper and side slopes) and the front is more conical (smaller a). The base set still
  hangs very little leaning forward: its cage is small (~0.45 kg, 6 cm tall, ~3-4 cells), so it is stiff. *Open.*

### 10.3 The breast base set (any body)

- `rig.breast_base = {on: 1, width, height, proj, droop, spacing, lift, out_deg, nipple, flesh: {...}}` on a body's
  `<Base>.rig.json` (Weight Studio 3D: **Breast base set**, "add to this body"). `rfApply` builds it at load as two
  skinned meshes (`PB_BreastBase_L/R`), each on a pectoral joint (the body's own, or one made under the chest), and
  that joint gets Physical flesh automatically.
- Shape from the anatomy (3.1, 3.4): footprint wider toward the armpit than toward the sternum, upper slope close to
  straight, lower pole fuller and rounder over the fold, the fill settling low (`droop`), the nipple a little below
  and outside the middle. Placed from the body itself: spacing is % of the chest's half width at nipple height, the
  side stops where the chest has turned 6 cm back, every point stands on the chest smoothed over 2 cm (so a man's
  pectoral edge does not show through), the rim is tucked 2-5 mm under the skin, and each point takes the texture
  spot of the skin under it, with the body's own material (Character Studio skins carry over).
- Since 2026-12-26 the set replaces the body's own chest instead of lying on it, also on a body with breasts: see 10.6.
- The painted body in Weight Studio never carries the base set (its points and its joint are made at load; painting
  them would save weights onto a bone the .glb does not have).

### 10.5 The base set as a filled skin sack (2026-12-24, replaces the drawn dome and its tet cage)

Daniel rejected the drawn dome + gravity compensation of 10.3 (pointed cone, boxy leaning, hard rim). The base set no
longer has a stored shape and no tet cage: `rfFleshBuild` hands a base-set mesh to `rfMemBuild` / `rfMemStep`
(Lucia and every body's own skin keep the cage path, unchanged; checked identical on her rig at 0 / 90 / -90).
- **Skin** = the base mesh's own points (even triangles: each ring has points in step with its radius, about 1700
  per breast). Edges and a bending pair across each edge are laid 15 % short (`MEM_PRE`, the skin's own tension,
  3.4), soft when slack down to `WRINKLE`, firm past `slack`. Stiffness per edge scales with its triangles' area / L^2
  so it does not depend on the mesh.
- **Fat** = an incompressible fluid: one volume for the whole sack (closed through the chest point), and its weight
  pushes on the skin as hydrostatic pressure rho g h, so the fat collects at whatever faces the ground (Daniel).
  Mass sits on the skin by area. No shape memory in the fat (it pulled toward the old cone).
- **Join**: the rim is held softly by side (strong inner + fold, loose outer + top, 3.3); past it a 5 cm skirt lies
  on the body and is skinned with the body's own weights (copied from the nearest body point), so it moves with the
  arms and the sack's pull fades out over it.
- **Chest wall** = the body's own front-skin depth map, so lying on her side or back it never sinks into the ribs.
- **Standing shape**: settled under gravity in the bind pose at load (`rfMemSettle`, about 3.5 cm), then baked in.
- **Clip snaps** (keyed clips reach 500 m/s^2 at a landing): long-range tethers to the fixed skirt (Kim 2012), a
  floor on point mass and a cap on speed relative to the chest (`MEM_VREL`). Sprint / jump landing / catwalk peak
  6-7 cm of travel, no blow-ups; idle 0.6 cm.
- XPBD here keeps no lambda, so stiffness depends on iterations: `MEM_IT` 2 x 8 substeps is the tuned pair (1 x 6 went
  NaN upside down). About 5 ms a breast a frame headless (unmeasured on Windows).
- Weight Studio shows the sack's settings only (skin, slack, the four holds, damping, weight).
- **Pass 2 (2026-12-24)**. The cone leaning 90, the peak lying back and the tube in the sprint had one cause. Measured
  cross-sections at every setting (skin firmness 4..35, pre-stretch 0..15 %, weight x3, tethers off, compression
  limits, a fill under 100 %, Cooper's-ligament tethers to the chest) always narrowed steadily from the chest out:
  the unloaded sack was laid as a pointed bell ((1 - r^2)^1.35), so its far end had too little skin to round out
  however the physics pulled. It is now laid as a near half ball (`MEM_PROF` .6) with pre-stretch .1, plus .2 more
  toward the top (`MEM_PRE_UP`: the upper slope's skin is the tautest, so it no longer bunches into a ridge), skin
  `MEM_KS` 25 and compression `WRINKLE` .1 (no creases on her side). Result: a round hanging bulb at lean 45 / 90,
  round heavy bulbs in the sprint, a broad mound lying back.
- **The body showing through** (the dark patches in clips): an arm or shoulder moves the chest's own skin, which the
  bind-space depth map cannot see. Two fixes: the body's skin under the sack sinks `BASE_HIDE` 2 cm, fading out under
  the skirt (`host.userData.rfBaseHide`, put back by `rfBaseUndo`), and the sack lies on the body's LIVE skin (the host
  triangle under each point, skinned each frame: `fl.wl` / `fl.wd`). The skirt's weights now blend the host triangle
  under each point, not one host point. Tried and backed out: drawing each point through its own blended bone matrix
  (the held rim then moved with the arm and the skin tore).
- **Pass 3 (2026-12-24): the neck and the join.** The neck is a matter of size, looseness and weight, not a missing
  force. Cross-sections at lean 90 only narrow behind a wider bulb once the sack holds about a litre on its 14 x 13 cm
  footprint with loose skin. A firm 0.7 l sack hangs as a round bulb with no neck, which matches Daniel's own rule
  (more sag and weight = more teardrop). An area-keeping skin (Poisson .5) was tried and gave no neck plus torn slits,
  so it was dropped. The defaults are now the heavy teardrop (proj 10, skin .3, weight 1.2, bending .2: smooth skin, no
  streaks). The join: the thin dark lines were the base mesh's BACK faces showing through hairline cracks (now front
  faces only). The fold inside the rim came from the sack's points being drawn mostly by the body's bones (share .15 at
  the rim) while the sim carries them with the chest. Now every sack point is on the joint and only the skirt blends
  out to the body's own weights over its 5 cm.
- **Pass 4 (2026-12-24): the upper slope.** The faint arc standing and the wrinkle in idle / sprint had one cause. A
  pure fluid fill runs to whatever faces the ground and its pull laid the whole upper slope (rim to about 70 % of the
  footprint) flat on the chest; the line where the skin lifted off was the arc, and that line moving in clips was the
  wrinkle (check: with the wall 5 cm lower the arc went, the slope turned hollow). Real fat is soft but not a liquid
  (about .25 kPa, held in its fibrous web), so it never drains one part of the breast. Now the fill keeps at least
  `MEM_BODY` .45 of its laid volume in each of `MEM_SECT` 8 sectors round the base (smooth cos^2 sector weights, and
  the middle where they all meet left to the whole-sack volume, so no seams and no dimple). The fat still flows to
  whatever faces the ground: neck and bulb leaning 90, spread lying back, toward the collarbone upside down unchanged.
  Tried and dropped: the smoothed chest as wall (no change), a soft cushion over the wall (spike on her side), stiffer
  bending near the base (radial wrinkles), a tapered fat floor (no effect), hard-edged sectors (seams).
- **Left**: a faint soft band on the upper slope in some idle frames (much fainter than before), faint lines on the lower
  bulb in one sprint frame (as before). Not checked on Windows.

### 10.6 The base set replaces the body's own chest (Daniel 2026-12-26)

"It should not simply be added over the existing model, it should replace the mesh that's currently there, then ensure
it's seamed in perfectly." Everything in 10.3 / 10.5 about the set lying ON the body (tucked rim, `BASE_HIDE`, the live
skin wall `fl.wl`) is gone. `rfBaseScene` now, per body at load (the .glb on disk never changes; `rfBaseUndo` puts the
loaded mesh back):
1. **Own breasts off** (`rfBaseOff`): the chest is unrolled round its upright axis; a bulge over 2.5 cm is laid on a
   smooth sheet through the skin round it, sternum included. Weights left on the body's own breast bones
   (`RF_BASE_OWN`) go to the chest bone, and those joints' jiggle is off while the set is on (`rfJigList`): their swing
   opened the join by 3 mm on Freya.
2. **Cut** (`rfBaseCut`): the skin inside footprint + skirt is taken out; triangles the outline crosses are split. New
   points are only added at the end, so every point keeps its number.
3. **Join**: the set's last ring IS the cut edge (same points, normals, texture spots, weights). It and the ring beside it are pinned in the
   simulation and `held` in the drawn-skin smoothing (`rfFleshGroups`), for its place and its shading.
4. **Run-out**: the skirt between footprint and edge is free skin (pinning the whole skirt
   made a 3 cm step in one ring of triangles right inside the rim), firmer at the fold (`MEM_FOLD`). The last corner is
   rounded in the drawn shape only (`rfMemFillet`). The body's weights hand over to the joint across `EASE` 5 cm, so an
   arm coming down is taken up by the breast's whole outer part, not a 1 cm strip that crumples.
- Each set names its joint (`rfBase.joint`): on Lucia, whose skeleton holds both pectoral joints, the right joint used
  to grab the left breast and the right one never moved.
- **Texture cuts** (`rfBaseIslands`): a triangle of the set over a cut in the body's picture belongs to one side of it; its
  other corners get a twin (`rfBase.twin`: same point, own texture spot, one particle in the simulation, one normal).
- **Dressed bodies** (VRoid, Kzu: the chest IS the top): the set joins the top and follows its texture, tint and
  visibility (`c3dBaseHost`); skin under the top is flattened with it, or it came through.
- If one side cannot be joined the body is left as modelled with its own jiggle (`rfBaseFail`, console warning).
  Saved skin dents still fit: a cut body remembers its own point count (`rfCut0`, skindent.js).
- Measured headless: gap, texture and normals at the edge 0 standing and posed on all 11 body types; gap 0 in idle, run and
  attack on the 10 played (all but VRoid male, which was only posed).
  Skin next to the join folded past 90 degrees: 0.7-4.4 % in idle and run, against 0-10 % on the plain bodies.
- **Left**: single thin triangles at the cut can stand on edge (their shading follows the body's). In a big attack a few points of the outer breast stretch more than the body does (Freya: 5 % of the edges
  past 4x, plain 1.5x). The outline stops at the arm and the midline, so on a narrow chest the footprint is smaller than
  the sliders ask for. Not looked at by eye on textured bodies, not checked on Windows.

## Sources

- Rehnke et al. 2018, Anatomy of the Superficial Fascia System of the Breast: https://pmc.ncbi.nlm.nih.gov/articles/PMC6211786/
- A biomechanical breast model evaluated with respect to MRI data collected in three different positions: https://arxiv.org/pdf/1811.10221
- Young women breast density by MRI: https://pmc.ncbi.nlm.nih.gov/articles/PMC2885945 , https://pmc.ncbi.nlm.nih.gov/articles/PMC3960004 , https://pmc.ncbi.nlm.nih.gov/articles/PMC3680938
- Breast tissue density 0.98 g/ml: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6635214/
- FE parameter table: https://pmc.ncbi.nlm.nih.gov/articles/PMC6148821/table/Tab1
- Skin thickness: https://screening.iarc.fr/atlasbreastdetail.php?Index=88 , https://pubmed.ncbi.nlm.nih.gov/23464328/ , https://www.osti.gov/biblio/22325159
- Skin stretch supine to upright (Khatam 2015): https://3dmd.com/2015/01/26/in-vivo-quantification-of-human-breast-deformation-associated-with-the-position-change-from-supine-to-upright-hamed-khatam-gregory-p-reece-michelle-c-fingeret-mia-k-markey-krishnaswamy-ravi-ch/
- Skin anisotropy / failure strain: https://arxiv.org/pdf/1302.3022v1.pdf
- Ptosis grading: https://en.wikipedia.org/wiki/Ptosis_(breasts)
- Prone / supine movement: https://pmc.ncbi.nlm.nih.gov/articles/PMC7078262/ , https://pubmed.ncbi.nlm.nih.gov/22502792/ , https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11953119/
- Breast motion running: https://researchportal.port.ac.uk/en/publications/supported-and-unsupported-breast-displacement-in-three-dimensions/ , https://researchportal.port.ac.uk/en/publications/the-effect-of-breast-support-on-the-kinematics-of-the-breast-duri/
- Piecewise spring model (Cai 2017): https://repository.eduhk.hk/en/publications/a-piecewise-mass-spring-damper-model-of-the-human-breast/
- Breast natural frequencies: https://www.researchgate.net/figure/The-first-10-natural-frequencies-of-subject-As-breast-determined-with-and-without_tbl1_236066359
- Pressure soft body: https://arxiv.org/pdf/physics/0407003
- Shape matching: https://matthias-research.github.io/pages/publications/Physically_Based_Shape_Matching___SCA_2022.pdf
- Tet embedding: https://matthias-research.github.io/pages/tenMinutePhysics/12-softBodySkinning.pdf , https://github.com/zalo/Tetrament
- Chaos Flesh: https://dev.epicgames.com/documentation/unreal-engine/chaos-flesh-overview
