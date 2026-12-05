# CUVC kits: design reference

Notes from the club's current kit mock-ups (home and away), used for the
app's colours and type. Hex values are read by eye from the renders, so
treat them as close, not exact. Drop the original images in `design/kits/`.

## Home kit
- Base: teal green, about `#5BA593`. A deeper `#529C8A` is used in the app
  where white type sits on it.
- Accent: yellow, about `#E9C84A`. Used for the claw marks, the side piping
  and the sponsor wordmark.
- Trim: white V-neck collar and cuffs.
- Background graphic: a large tonal lion head, a few shades darker than the base.

## Away kit
- Base: black, about `#151515`. The tonal lion is about `#2A2A2A`.
- Accent: mint, about `#7FD1B1`. Greener than Cambridge Blue (`#8EEBD8`).
  Used for the claw marks and the side piping.
- Trim: white collar and cuffs.

## Shared
- Crest: the red heraldic CUVC lion, about `#D9282E`, on the left chest.
  The file is in `public/cuvc-lion.png`, taken from cuvc.soc.srcf.net.
  `public/cuvc-lion-mask.png` is a one-colour version with the black lines
  cut out, so CSS can tint it.
- Lettering: white, bold slab serif in a collegiate jersey style, for the
  name ("ACE SERVE") and the numbers. The closest Google font is Bitter (800–900).
- Motifs:
  - three diagonal claw marks on the right shoulder
  - thin curved side piping in the accent colour
  - a union flag below the collar on the back
- The maroon background in the mock-ups is just the presentation backdrop,
  not a club colour.

## Where it's used
- Themes "home" and "away" in `src/index.css` follow the two kits. Away kit is
  the app's default theme. People can switch themes in the Settings tab.
- They share their layout with "volt", the look the team picked first.
