"""Facial landmarks read off the design sheets, in image pixels.

`scale` is metres per pixel and `sole` the pixel row of the ground, so a landmark's height is
(sole - y) * scale. Paired features are given for the image's right half, the character's left.
"""

FACES = {
    "ao_kannazuki": {
        "image": "images/ao_kannazuki_final.png",
        "scale": 1.62 / 792, "sole": 995, "axis": 170,
        "front_box": (115, 212, 225, 322), "side_box": (386, 214, 496, 324),
        "eye": {"outer": (196, 269.6), "inner": (179, 272.2), "top": (187.5, 267.2), "bottom": (187, 274.0)},
        "iris": (186.8, 270.4, 4.7),
        "brow": [(176.5, 265.3), (181, 262.4), (187, 260.4), (193, 259.4), (199, 261.0)],
        "brow_width": 1.9,
        "nose": {"tip": (170, 290), "base": (170, 293.2), "wing": (176.2, 290.5)},
        "mouth": {"corner": (179.8, 300.8), "line": (170, 301.2), "top": (170, 298.6), "bottom": (170, 306.6)},
        "chin": (170, 318.0),
        "jaw": [(201, 285), (195.8, 300), (187.8, 311)],
        "ear": {"top": (415, 262), "lobe": (421, 290)},
        "chin_side": (180, 315.5),
        # Outline seen from the side: x is depth. Rows sit `side_drop` lower than in the front view.
        "side_drop": 1.8,
        "profile": {"forehead": (473, 252), "bridge": (470.6, 276), "tip": (476.2, 291.6), "upper_lip": (469.6, 302), "lower_lip": (467, 307), "chin": (463.2, 315)},
        # Clean skin of the front view, clockwise.
        "skin_area": [(158, 243), (178, 243), (179.5, 257), (187, 263), (199, 266), (199.5, 284), (195, 298), (187, 309), (178, 315.5), (170, 316.8), (161, 314.5), (152.5, 306), (146, 296), (142, 284), (142, 266), (155, 262)],
        "hair_above": 258,
        # Lit skin of one thigh, whose warmth the face takes over.
        "limb_area": [(100, 660), (148, 660), (146, 735), (108, 735)],
        "eye_colors": {"iris": "#5b5568", "ring": "#1d1b2c", "glow": "#8d8799"},
        "brow_color": "#1b1826", "lash_color": "#0c0a12",
    },
    "scarlett_walker": {
        "image": "images/scarlett_walker_final.png",
        "scale": 1.73 / 912, "sole": 1052, "axis": 185,
        "front_box": (125, 155, 245, 275), "side_box": (380, 156, 500, 276),
        "eye": {"outer": (211.8, 215.2), "inner": (194.4, 218.6), "top": (203.5, 211.6), "bottom": (203, 219.4)},
        "iris": (203, 215.2, 4.6),
        "brow": [(192.2, 209.8), (197.5, 207.2), (203, 205.0), (209, 203.6), (215, 206.8)],
        "brow_width": 2.9,
        "nose": {"tip": (185, 235.5), "base": (185, 240.2), "wing": (193.4, 236.5)},
        "mouth": {"corner": (199.8, 247.2), "line": (185, 249.8), "top": (185, 247.4), "bottom": (185, 257.8)},
        "chin": (185, 271.0),
        "jaw": [(218, 235), (214, 249), (205, 261.5)],
        "ear": {"top": (418, 206), "lobe": (423, 233.5)},
        "chin_side": (197, 267),
        "side_drop": 0.6,
        "profile": {"forehead": (484, 200), "bridge": (480.6, 219), "tip": (487.6, 237), "upper_lip": (480, 249.4), "lower_lip": (477.6, 255), "chin": (473.2, 264)},
        "skin_area": [(166, 182), (200, 182), (207, 200), (214, 210), (217, 222), (217, 238), (213, 250), (205, 261), (196, 268), (185, 270), (174, 267.5), (164, 260), (156.5, 250), (152.5, 238), (152, 222), (156, 210), (161, 200)],
        "hair_above": 200,
        "limb_area": [(92, 650), (160, 650), (150, 740), (98, 740)],
        # Bare midriff, whose painted muscles are blended in as well.
        "torso_axis": 183,
        "torso_area": [(124, 431), (150, 428), (182, 426), (215, 427), (245, 431), (241, 446), (239, 462), (243, 478), (249, 492), (215, 503), (183, 505.5), (150, 503), (118, 497), (123, 480), (128, 462), (126, 445)],
        "eye_colors": {"iris": "#6d5a3e", "ring": "#2a2018", "glow": "#a38f68"},
        "brow_color": "#4c2f1d", "lash_color": "#1a0f0a",
    },
}


def height(ref, y):
    return (ref["sole"] - y) * ref["scale"]


def sideways(ref, x):
    return (x - ref["axis"]) * ref["scale"]
