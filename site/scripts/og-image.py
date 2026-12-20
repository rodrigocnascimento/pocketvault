# Gera public/og.png (1200x630), a imagem de prévia ao compartilhar o site.
# Uso (Windows, com Pillow): python scripts/og-image.py public
# Rode de novo se o logo ou o print do app (public/app.webp) mudarem.
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

pub = sys.argv[1]
W, H = 1200, 630
BG, BG2 = (17, 23, 28), (27, 36, 43)
INK, INK2, G2 = (230, 235, 241), (183, 193, 204), (16, 185, 129)

img = Image.new("RGB", (W, H), BG)
# vertical gradient + green glow like the hero
grad = Image.new("RGB", (W, H))
gd = ImageDraw.Draw(grad)
for y in range(H):
    t = y / H
    gd.line([(0, y), (W, y)], fill=tuple(int(BG2[i] * (1 - t) + BG[i] * t) for i in range(3)))
img = grad
glow = Image.new("L", (W, H), 0)
ImageDraw.Draw(glow).ellipse((-250, -330, 750, 330), fill=140)
glow = glow.filter(ImageFilter.GaussianBlur(120))
img = Image.composite(Image.new("RGB", (W, H), (31, 58, 44)), img, glow)

F = "C:/Windows/Fonts/"
title = ImageFont.truetype(F + "segoeuib.ttf", 78)
tag = ImageFont.truetype(F + "segoeuisl.ttf", 34)
small = ImageFont.truetype(F + "segoeui.ttf", 24)
d = ImageDraw.Draw(img)

# logo
logo = Image.open(pub + "/logo.webp").convert("RGBA").resize((150, 150), Image.LANCZOS)
lm = Image.new("L", logo.size, 0)
ImageDraw.Draw(lm).rounded_rectangle((0, 0, 149, 149), 30, fill=255)
from PIL import ImageChops
img.paste(logo, (64, 64), ImageChops.multiply(lm, logo.getchannel("A")))
d = ImageDraw.Draw(img)
d.rounded_rectangle((64, 64, 213, 213), 30, outline=(40, 52, 64), width=2)

# title "Pocket" + green "Vault"
x, y = 64, 230
d.text((x, y), "Pocket", font=title, fill=INK)
d.text((x + d.textlength("Pocket", font=title), y), "Vault", font=title, fill=G2)

# tagline, wrapped
lines = ["Seu backup gigante de ROMs,", "do jeito certo no cartão", "do R36S."]
for i, ln in enumerate(lines):
    d.text((64, 345 + i * 46), ln, font=tag, fill=INK2)
d.text((64, 540), "App gratuito para Windows", font=small, fill=(133, 147, 163))

# app screenshot in a window frame, bleeding off the right edge
shot = Image.open(pub + "/app.webp").convert("RGB")
sw = 700
sh = int(shot.height * sw / shot.width)
shot = shot.resize((sw, sh), Image.LANCZOS)
bar = 30
frame = Image.new("RGB", (sw, sh + bar), (21, 27, 33))
fd = ImageDraw.Draw(frame)
for i, c in enumerate([(239, 68, 68), (245, 158, 11), (34, 197, 94)]):
    fd.ellipse((14 + i * 20, 10, 24 + i * 20, 20), fill=c)
frame.paste(shot, (0, bar))
mask = Image.new("L", frame.size, 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, frame.width - 1, frame.height - 1), 14, fill=255)
fx, fy = 560, (H - frame.height) // 2 + 20
shadow = Image.new("L", (W, H), 0)
ImageDraw.Draw(shadow).rounded_rectangle((fx + 8, fy + 16, fx + sw + 8, fy + frame.height + 16), 14, fill=170)
shadow = shadow.filter(ImageFilter.GaussianBlur(22))
img = Image.composite(Image.new("RGB", (W, H), (5, 8, 10)), img, shadow)
img.paste(frame, (fx, fy), mask)
ImageDraw.Draw(img).rounded_rectangle((fx, fy, fx + sw - 1, fy + frame.height - 1), 14, outline=(40, 52, 64), width=2)

img.save(pub + "/og.png", optimize=True)
print(img.size)
