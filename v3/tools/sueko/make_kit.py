"""Sueko's V3 kit (2026-12-12): flight, the beam moves and Starlines, written INTO characters/Sueko/Sueko.fxkit.json
(the actions below are replaced; every other action / setting of the file is kept) + character.json stats.

    python v3/tools/sueko/make_kit.py        then  python v3/tools/build_kits.py  (local test data)

Moveset (clips: v3/tools/sueko/gen_sueko_packs.py, Paragon pack clips; mechanic: v3/js/starline3d.js):
  J  attack_normal / _2   Star Needle     right / left palm, a thin fast beam (no line)
  J  attack_normal_3      Star Comet      airborne spin + fling, a thick fast bolt that LAYS A STARLINE
  K  attack_special       Star Lance      braced two-hand channel (lifts off the ground), a held beam that LAYS A STARLINE
  L  attack_special_2     Starfall        the snap: every line detonates (crossings = nova, a triangle = constellation);
                                          no lines = a short nova that pushes rushers off
  I  ultimate             Zodiac          three stars fall in a triangle round the target, then everything detonates
  flight on (hold R / F to climb / descend), hover + flight clips.
Clip lengths / release times are read from packs/report.json (gen_sueko_packs.py). FX Studio 3D edits to these actions are overwritten by this script: port
them here first. Numbers are my picks (Daniel gave design freedom), not his.
"""
import copy, json, os, random

HERE = os.path.dirname(os.path.abspath(__file__))
CH = os.path.join(HERE, '..', '..', '..', 'characters')
FXK = os.path.join(CH, 'Sueko', 'Sueko.fxkit.json')
CJ = os.path.join(CH, 'Sueko', 'character.json')
PUCK = os.path.join(CH, 'puck', 'puck.fxkit.json')

STAR, GOLD, WHITE = '#ffd36b', '#ffb43a', '#ffffff'
# clip lengths + release times come from the pack-built clips (gen_sueko_packs.py writes packs/report.json)
REP = json.load(open(os.path.join(HERE, 'packs', 'report.json')))
LEN = {a: REP[a]["len"] for a in ("attack_normal", "attack_normal_2", "attack_normal_3", "attack_special",
                                  "attack_special_2", "ultimate")}
HIT = {a: REP[a]["strike_s"] for a in LEN}
FM = 16.667   # 60 fps frames


def frames(a):
    return max(1, round(LEN[a] * 1000 / FM))


def timing(a):
    n = frames(a)
    return {"frame_ms": round(LEN[a] * 1000 / n, 3), "frames": n}


def fr(a, t):
    """the frame index at t s into action a"""
    return int(round(t * 1000 / timing(a)["frame_ms"]))


_rng = random.Random(1212)


def nid(p):
    return p + ''.join(_rng.choice('abcdefghijklmnopqrstuvwxyz0123456789') for _ in range(8))


def beam(base, action, name, hand, t0, life, dmg, rehit, kb, length, w0, w1, held=False, wpct=66):
    e = copy.deepcopy(base)
    e.update({"name": name, "tag": "starbeam", "anchor": hand, "action": action, "id": nid('Esk'), "group": nid('Gsk'),
              "enabled": True, "start_frame": fr(action, t0), "end_frame": -1, "life_ticks": life, "continuous": False,
              "offset": [8, 0], "layer": "front"})
    e["battle"] = {"deals_damage": True, "damage": dmg, "pierce": True, "rehit_ticks": rehit, "knockback": kb,
                   "blockable": True, "deflectable": True, "armed": 1}
    e["color"] = {"mode": "gradient", "c1": WHITE, "c2": GOLD, "lut_index": 128, "lut_index2": 128, "lut_offset": 0,
                  "flow_speed": 0.008, "start_fraction": 0}
    P = e["params"]
    P.update({"length": length, "w_start0": w0, "w_start1": 0, "w_end0": w1, "w_end1": w1, "segments": 16,
              "glow": 7, "glow_color": "#ffe3a0", "pulse_hz": 0, "jitter": 0, "grow_ticks": 2, "detach_ticks": 0,
              "tip_fade": 0.25, "pos_scale": True})
    e["motion"].update({"kind": "attached" if held else "travel", "aim": "target", "speed": 153})   # held = from the palm
    e["fx3d"] = {"toon_alpha_pct": 100, "toon_sides": 16, "toon_bands": 3, "toon_core_pct": 34, "toon_shade_pct": 90,
                 "toon_ink_m": 0, "beam_width_pct": wpct, "beam_bulb_pct": 0, "beam_flare_pct": 140,
                 "beam_wobble_pct": 6, "parts": {"tube": {"on": True}, "flare": {"on": True}, "bulb": {"on": True}}}
    return e


def glow(base, action, name, hand, t0, t1, r0, r1):
    e = copy.deepcopy(base)
    e.update({"name": name, "tag": "starglow", "anchor": hand, "action": action, "id": nid('Esk'), "group": nid('Gsk'),
              "enabled": True, "start_frame": fr(action, t0), "end_frame": fr(action, t1), "life_ticks": 0,
              "continuous": True, "offset": [4, 0], "layer": "front"})
    e["battle"] = {"deals_damage": False, "damage": 0, "pierce": True, "rehit_ticks": 0, "knockback": 0,
                   "blockable": False, "deflectable": False, "armed": 1}
    e["color"] = {"mode": "solid", "c1": "#fff1c4", "c2": GOLD, "lut_index": 128, "lut_index2": 128, "lut_offset": 0,
                  "flow_speed": 0.008, "start_fraction": 0}
    e["params"].update({"r_start": r0, "r_end": r1, "a_center": 230, "a_mid": 110, "mid": 0.4, "core_r": r0 * 0.6,
                        "fade": "none", "pulse_hz": 8})
    e["fx3d"] = {"size_pct": 100}
    return e


def settings(old, **kw):
    s = copy.deepcopy(old)
    s.update({"logic": "any", "cooldown_ms": 0, "conditions": [], "chain_next": "", "movement": "stand",
              "move_speed_pct": 100, "attack_px": 0, "fx_continuous": False})
    for k in ("move3d", "swing3d", "stance3d", "by_weapon", "starline3d", "trigger_dist"):
        s.pop(k, None)
    s.update(kw)
    return s


def main():
    F = json.load(open(FXK))
    P = json.load(open(PUCK))
    B = next(e for e in P["effects"] if e["name"] == "Charged laser copy")
    G = next(e for e in P["effects"] if e["name"] == "Laser charge")
    AS = F["action_settings"]
    tmpl = AS["attack_normal"]
    ours = list(LEN)
    for a in ours:
        F["timing"][a] = timing(a)
    # the old 2D-converted effects of the actions we rebuild go (git history keeps them)
    F["effects"] = [e for e in F["effects"] if e.get("action") not in ours]
    E = F["effects"]
    # J: needles + lance
    AS["attack_normal"] = settings(tmpl, chain_reset_ms=900, chain_cancel_pct=62, label="Star Needle", icon="beam",
                                   description="Right palm strike that fires a thin, fast needle of starlight. "
                                               "Chains into the left needle.")
    E.append(beam(B, "attack_normal", "Star needle", "haR", HIT["attack_normal"], 14, 14, 0, 8, 420, 26, 9, wpct=50))
    AS["attack_normal_2"] = settings(tmpl, chain_reset_ms=900, chain_cancel_pct=62, label="Star Needle II", icon="beam",
                                     description="Left palm needle. Chains into Star Comet.")
    E.append(beam(B, "attack_normal_2", "Star needle", "haL", HIT["attack_normal_2"], 14, 14, 0, 8, 420, 26, 9, wpct=50))
    AS["attack_normal_3"] = settings(tmpl, chain_reset_ms=900, chain_cancel_pct=72, label="Star Comet", icon="beam",
                                     uninterruptible_ms=int(HIT["attack_normal_3"] * 1000 + 120),
                                     starline3d={"draw": True},
                                     description="An airborne spinning surge, the arm whipped round and flung: a thick, fast "
                                                 "comet that leaves a STARLINE hanging in the air along its path (6.5 s).")
    E.append(beam(B, "attack_normal_3", "Star comet", "haR", HIT["attack_normal_3"], 22, 24, 0, 12, 420, 52, 18))
    # K: Star Lance
    AS["attack_special"] = settings(AS["attack_special"], cooldown_ms=2600, label="Star Lance", icon="beam",
                                    conditions=[{"type": "attacks_made", "count": 3, "not": False},
                                                {"type": "starlines", "count": 1, "near_m": 0, "not": True}],
                                    uninterruptible_ms=int(HIT["attack_special"] * 1000 + 160), starline3d={"draw": True},
                                    description="Swing the casting arm back, then brace with both hands forward"
                                                " in the air and channel a held beam that leaves a long STARLINE. "
                                                "Fire it from the sky for a slanted line.")
    k0 = HIT["attack_special"]
    E.append(glow(G, "attack_special", "Lance charge", "haR", max(0.0, k0 - 0.25), k0, 2.2, 9))
    E.append(beam(B, "attack_special", "Star lance", "haR", k0, int((LEN["attack_special"] - 0.08 - k0) * 60), 12, 8,
                  10, 520, 84, 30, held=True))
    # L: Starfall
    AS["attack_special_2"] = settings(AS["attack_special_2"], cooldown_ms=3200, label="Starfall", icon="star",
                                      uninterruptible_ms=0,
                                      starline3d={"ignite_ms": int(round(HIT["attack_special_2"] * 1000))},
                                      conditions=[{"type": "starlines", "count": 1, "near_m": 1.4, "not": False}],
                                      description="The snap. Every starline flares white (the tell), then detonates along its "
                                                  "length on the pull (0.4 s). Where two lines cross: NOVA (more damage, launch). "
                                                  "Inside a triangle of three lines: CONSTELLATION (caged). Hit Sueko "
                                                  "before the snap and it fizzles; dash through a line to cut it. No "
                                                  "lines: a short nova that pushes rushers off him.")
    E.append(glow(G, "attack_special_2", "Starfall spark", "haR", 0.05, HIT["attack_special_2"], 3, 12))
    # I: Zodiac
    AS["ultimate"] = settings(AS["ultimate"], cooldown_ms=14000, label="Zodiac", icon="nova",
                              uninterruptible_ms=int(HIT["ultimate"] * 1000 + 60),
                              starline3d={"ignite_ms": int(round(HIT["ultimate"] * 1000)),
                                          "zodiac": {"at_ms": 450, "side_m": 7.5, "ext_m": 1.6}},
                              conditions=[{"type": "every_ms", "ms": 12000, "not": False},
                                          {"type": "attacks_made", "count": 8, "not": False}],
                              description="Calls three stars down round the target: a triangle of starlines (crossing at "
                                          "its corners) while he rises and reaches for the sky, then crushes them all down in mid-air. Get out of the triangle, or "
                                          "dash through one side to break the cage.")
    E.append(glow(G, "ultimate", "Zodiac call", "haR", 0.30, HIT["ultimate"] - 0.2, 3, 14))
    F["flight"] = {"enabled": True, "hover_m": 1.6}   # a sky fighter: never settles on the ground (fighter.js)
    F["starlines3d"] = {"enabled": True, "life_ms": 6500, "max_lines": 3, "min_len_m": 2.5, "max_len_m": 26,
                        "width_m": 1.1, "cross_m": 2.0, "nova_m": 2.2, "dmg": 34, "nova_dmg": 40, "cage_dmg": 55,
                        "cage_stun_ms": 900, "empty_dmg": 18, "empty_m": 4.5, "color": STAR, "cut": True}
    F["action_order"] = ["attack_normal", "attack_normal_2", "attack_normal_3", "attack_special", "attack_special_2",
                         "ultimate", "defend", "switch_in", "switch_out", "transform", "idle", "run"]
    F["note"] = ("Sueko V3 kit (2026-12-12): written by v3/tools/sueko/make_kit.py (flight, Star Needle / Star Comet / "
                 "Star Lance / Starfall / Zodiac, Starlines = starlines3d + action_settings[a].starline3d, "
                 "v3/js/starline3d.js). Edit there, then rerun.")
    json.dump(F, open(FXK, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    C = json.load(open(CJ))
    C["description"] = ("Flies and fights with beams of starlight. His beams leave STARLINES hanging in the sky; "
                        "Starfall detonates them all (crossings go nova, a triangle cages).")
    C["archetype"] = "ranged"
    C["predicates"]["uses_melee"] = False
    C["stats"]["basic_attack_radius"] = 400
    json.dump(C, open(CJ, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print("Sueko kit written:", ", ".join(ours))


if __name__ == "__main__":
    main()
