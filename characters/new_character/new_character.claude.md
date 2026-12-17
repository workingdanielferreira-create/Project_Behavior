# Character: new_character

> Made in Character Studio 3D (Project Behavior V3) on 2026-12-16. File format `pb_char3d` v1.
> This file describes the character completely: read the summary, then the JSON blocks at the end hold the exact values.

## Summary

| | |
|---|---|
| Name | new_character |
| Base body | Realistic female (Freya) (`bases/supplied_bases/Freya_Female.glb`) |
| Skin | model default, tint #ffffff |
| Height | 2.60 m |
| Parts worn | none |
| Right hand | empty |
| Left hand | empty |

## Body proportions

100 % = the base body as modelled. Length sliders change bone lengths, thickness sliders the flesh round a bone, size sliders the bone and everything below it.

| Group | Setting | Left / centre | Right |
|---|---|---|---|
| Overall | Build (thin .. heavy) | 94 % |  |
| Head & neck | Head size | 100 % |  |
| Head & neck | Neck length | 88 % |  |
| Head & neck | Neck thickness | 95 % |  |
| Torso | Torso length | 106 % |  |
| Torso | Chest | 111 % |  |
| Torso | Waist | 80 % |  |
| Torso | Hips | 98 % |  |
| Torso | Bust | 102 % |  |
| Torso | Glutes | 118 % |  |
| Torso | Shoulder width | 93 % | 93 % |
| Arms | Upper arm length | 89 % | 89 % |
| Arms | Upper arm thickness | 89 % | 89 % |
| Arms | Forearm length | 98 % | 98 % |
| Arms | Forearm thickness | 93 % | 93 % |
| Arms | Hand size | 97 % | 97 % |
| Legs | Thigh length | 103 % | 103 % |
| Legs | Thigh thickness | 93 % | 93 % |
| Legs | Shin length | 107 % | 107 % |
| Legs | Shin thickness | 102 % | 102 % |
| Legs | Foot size | 103 % | 103 % |

## Face

0 = the base face as modelled, -1 .. 1 = the slider range (baked into the head mesh; no face bones).

| Group | Setting | Value |
|---|---|---|
| Head shape | Head height | -0.27 |
| Eyes | Eye height | 0.20 |
| Brows | Brow height | -0.02 |
| Nose | Nose size | 0.07 |
| Nose | Nose height | -0.15 |
| Nose | Nose width | -0.05 |
| Jaw & chin | Jaw width | -0.13 |
| Jaw & chin | Chin length | -0.11 |
| Jaw & chin | Chin width | -0.29 |
| Cheeks & ears | Cheeks (fuller) | 0.34 |
| Cheeks & ears | Ears stick out | 0.11 |

Expression shape keys (glTF morph targets, RIG_SPEC names) on Freya_Eyebrows, Freya_Eyelashes, Eyes, Eyes_1, Freya_Mouth, Hair, Hair_1, Freya_Body: Blink_L, Blink_R, Mouth_Open, Brow_Angry, Brow_Up, Brow_Sad, Mouth_Smile, Mouth_Grit, Eyes_Wide. In the game the face is live: it blinks on its own and takes the mood of the clip playing (attacks angry, ultimate shout, hits wince, KO eyes shut).

## Swing (hair and cloth)

Swing bones are ADDED to the skeleton (named `Swing_<part>_<chain>_<n>`, children of the trunk bone the part follows); the RIG_SPEC bones and clips are untouched. A spring per bone makes the hanging bits lag, bounce and settle, kept out of the head, chest, hips and legs. Swing is on.

| Mesh | Follows | Chains | Bones per chain |
|---|---|---|---|
| Hair_1 | Head | 8 | 3 |

## Look (shading)

Anime cel shading: shadow colour #c79a90, edge at 0.5 (softness 0.02), rim light 0.4 #ffe1c2, hair shine 0.5, bright face 0.7, outline 1x #2a1612. Materials only: meshes, bones and lights are unchanged.

## Accessories

None.

## Measurements (rest pose, metres)

| Measure | Value |
|---|---|
| height | 2.6 |
| hip_height | 1.341 |
| shoulder_width | 0.444 |
| torso | 0.922 |
| neck | 0.098 |
| upper_arm_L | 0.325 |
| forearm_L | 0.397 |
| upper_arm_R | 0.325 |
| forearm_R | 0.388 |
| thigh_L | 0.568 |
| shin_L | 0.598 |
| thigh_R | 0.568 |
| shin_R | 0.598 |

## Parts

| Slot | File | Tint | Fit | Offset (m) | Turn (deg) | Scale | Source |
|---|---|---|---|---|---|---|---|

Base meshes changed:

- `Freya_Under`: hidden, tint #ffffff
- `Hair`: hidden, tint #ffffff
- `Hair_1`: hidden, tint #ffffff
- `Freya_Body`: shown, tint #ffffff
- `Freya_Mouth`: shown, tint #ffffff
- `Eyes_1`: hidden, tint #ffffff
- `Freya_Eyelashes`: shown, tint #ffffff
- `Freya_Eyebrows`: shown, tint #ffffff

## Rig

- Skeleton of the base body, unchanged in names and bone directions: 96 bones; RIG_SPEC body bones found 22 / 22.
- Bone names are matched to RIG_SPEC (Mixamo) names by `v3/js/retarget.js` `rtCanon` (e.g. `upperarm_l` = `LeftArm`). Clips move this body through `rtClips`, the same code the game uses.
- Weapon bones: Weapon_R, WeaponTip_R, Weapon_L, WeaponTip_L. Every part is skinned to the base skeleton: yes.
- Body sliders are baked into the meshes and the rest skeleton (bone lengths only, no bone scale), so animation drives the body exactly like the unedited base.
- Face sliders are baked into the rest mesh of every head-skinned mesh (no bone added or moved). RIG_SPEC face bones (Jaw, LeftEye, RightEye) are not added; the face uses shape keys only.
- Swing bones: 24 (added after the bake, see Swing). Every RIG_SPEC bone keeps its rest pose; the swing bones are never keyed by a clip.
- Bones carry their RIG_SPEC names in the built character (the base file's own names are kept in each bone's userData.srcName).
- In the game: a fighter whose folder holds `<folder>.char3d.json` wears this body (built by v3/js/char3d.js at load, clips retargeted onto it).

## Credits

- Base: Supplied by Daniel (packs he downloaded; fitted to the UBC bodies by v3/tools/blender/rigged_import.py) (UNKNOWN: source / licence not recorded, check before any release (see CREDITS.md))

## Design file (JSON, exactly what `new_character.char3d.json` holds)

```json
{
  "format": "pb_char3d",
  "version": 1,
  "name": "new_character",
  "base": "freya_female",
  "skin": "",
  "skin_tint": "#ffffff",
  "height": 2.6,
  "body": {
    "bulk": 0.94,
    "head": 1,
    "neck_len": 0.88,
    "neck_thick": 0.95,
    "torso_len": 1.06,
    "chest": 1.11,
    "waist": 0.8,
    "hips": 0.98,
    "bust": 1.02,
    "glutes": 1.18,
    "shoulders_L": 0.93,
    "shoulders_R": 0.93,
    "upper_arm_len_L": 0.89,
    "upper_arm_len_R": 0.89,
    "upper_arm_thick_L": 0.89,
    "upper_arm_thick_R": 0.89,
    "forearm_len_L": 0.98,
    "forearm_len_R": 0.98,
    "forearm_thick_L": 0.93,
    "forearm_thick_R": 0.93,
    "hand_L": 0.97,
    "hand_R": 0.97,
    "thigh_len_L": 1.03,
    "thigh_len_R": 1.03,
    "thigh_thick_L": 0.93,
    "thigh_thick_R": 0.93,
    "shin_len_L": 1.07,
    "shin_len_R": 1.07,
    "shin_thick_L": 1.02,
    "shin_thick_R": 1.02,
    "foot_L": 1.03,
    "foot_R": 1.03
  },
  "face": {
    "head_width": 0,
    "head_height": -0.27,
    "head_depth": 0,
    "eye_size": 0,
    "eye_spacing": 0,
    "eye_height": 0.2,
    "eye_tilt": 0,
    "brow_height": -0.02,
    "brow_tilt": 0,
    "brow_depth": 0,
    "nose_size": 0.07,
    "nose_length": 0,
    "nose_height": -0.15,
    "nose_width": -0.05,
    "mouth_width": 0,
    "mouth_height": 0,
    "lips": 0,
    "jaw_width": -0.13,
    "chin_length": -0.11,
    "chin_forward": 0,
    "chin_width": -0.29,
    "cheeks": 0.34,
    "ear_size": 0,
    "ear_out": 0.11
  },
  "hide_skin": true,
  "fit_on": true,
  "base_meshes": {
    "Freya_Under": {
      "on": false,
      "tint": "#ffffff"
    },
    "Hair": {
      "on": false,
      "tint": "#ffffff"
    },
    "Hair_1": {
      "on": false,
      "tint": "#ffffff"
    },
    "Freya_Body": {
      "on": true,
      "tint": "#ffffff"
    },
    "Freya_Mouth": {
      "on": true,
      "tint": "#ffffff"
    },
    "Eyes_1": {
      "on": false,
      "tint": "#ffffff"
    },
    "Freya_Eyelashes": {
      "on": true,
      "tint": "#ffffff"
    },
    "Freya_Eyebrows": {
      "on": true,
      "tint": "#ffffff"
    }
  },
  "parts": {},
  "weapons": {
    "R": false,
    "L": false
  },
  "grip": {
    "R": {
      "pos": [
        0,
        0,
        0
      ],
      "rot": [
        0,
        0,
        0
      ]
    },
    "L": {
      "pos": [
        0,
        0,
        0
      ],
      "rot": [
        0,
        0,
        0
      ]
    }
  },
  "acc": [],
  "swing_on": true,
  "shade": {
    "style": "anime",
    "shadow": "#c79a90",
    "split": 0.5,
    "soft": 0.02,
    "rim": 0.4,
    "rim_col": "#ffe1c2",
    "spec": 0.5,
    "face": 0.7,
    "ink_w": 1,
    "ink_col": "#2a1612"
  },
  "palette": {
    "main": "#fbe3ea",
    "second": "#ffffff",
    "accent": "#e36588",
    "hair": "#f4a6c0"
  },
  "notes": "",
  "base_file": "bases/supplied_bases/Freya_Female.glb",
  "skin_file": ""
}
```

## Rig and measurements (JSON)

```json
{
  "rig": {
    "bones": 96,
    "spec_found": 22,
    "spec_total": 22,
    "missing": [],
    "weapon_bones": [
      "Weapon_R",
      "WeaponTip_R",
      "Weapon_L",
      "WeaponTip_L"
    ],
    "meshes": 9,
    "skinned_to_base": true,
    "swing": [
      {
        "mesh": "Hair_1",
        "anchor": "Head",
        "chains": 8,
        "bones_per_chain": 3
      }
    ],
    "swing_bones": 24,
    "face_shape_keys": [
      "Blink_L",
      "Blink_R",
      "Mouth_Open",
      "Brow_Angry",
      "Brow_Up",
      "Brow_Sad",
      "Mouth_Smile",
      "Mouth_Grit",
      "Eyes_Wide"
    ],
    "face_meshes": [
      "Freya_Eyebrows",
      "Freya_Eyelashes",
      "Eyes",
      "Eyes_1",
      "Freya_Mouth",
      "Hair",
      "Hair_1",
      "Freya_Body"
    ]
  },
  "measurements": {
    "height": 2.6,
    "hip_height": 1.341,
    "shoulder_width": 0.444,
    "upper_arm_L": 0.325,
    "forearm_L": 0.397,
    "upper_arm_R": 0.325,
    "forearm_R": 0.388,
    "thigh_L": 0.568,
    "shin_L": 0.598,
    "thigh_R": 0.568,
    "shin_R": 0.598,
    "neck": 0.098,
    "torso": 0.922,
    "anchors": {
      "hip": [
        -0.002,
        1.341,
        0.006
      ],
      "chest": [
        -0.02,
        2.04,
        -0.058
      ],
      "neck": [
        -0.014,
        2.262,
        -0.038
      ],
      "head": [
        -0.01,
        2.358,
        -0.022
      ],
      "shL": [
        0.19,
        2.028,
        -0.128
      ],
      "shR": [
        -0.236,
        2.028,
        -0.001
      ],
      "elL": [
        0.367,
        1.764,
        -0.197
      ],
      "elR": [
        -0.421,
        1.764,
        0.038
      ],
      "haL": [
        0.66,
        1.501,
        -0.149
      ],
      "haR": [
        -0.637,
        1.505,
        0.231
      ],
      "knL": [
        0.151,
        0.734,
        -0.025
      ],
      "knR": [
        -0.147,
        0.734,
        0.063
      ],
      "ftL": [
        0.165,
        0.146,
        -0.13
      ],
      "ftR": [
        -0.216,
        0.146,
        -0.016
      ],
      "wtip": [
        -0.599,
        1.499,
        0.349
      ],
      "wtip2": [
        0.688,
        1.499,
        -0.035
      ]
    }
  }
}
```
