"""Rasterize the upright title at each native art size using macOS Bodoni 72."""
from math import cos, pi, sin
from PIL import Image, ImageColor, ImageDraw, ImageFont
from deck import OUT

FONT = '/System/Library/Fonts/Supplemental/Bodoni 72.ttc'
IVORY = ('#f1e5c7', '#d4cab3', '#aba399', '#686a72', '#404c60')
# A lighter tint of the moon's blue-gray rock keeps the faces legible against space.
SLATE = ('#c3cdd7', '#a8aec1', '#686f80', '#404c60', '#314053')


def lettering(text, size):
    font = ImageFont.truetype(FONT, size, index=2)  # Bodoni 72 Bold
    mask = Image.new('L', (size * 6, size * 2))
    pen = ImageDraw.Draw(mask)
    left = 2
    tracking = max(1, round(size * .035))
    for letter in text:
        pen.text((left, 0), letter, fill=255, font=font)
        left += round(font.getlength(letter)) + tracking
    mask = mask.point(lambda value: 255 if value >= 104 else 0)
    return mask.crop(mask.getbbox())


def paint(sign, mask, left, top, inks, depth):
    start, end, *sides = [ImageColor.getrgb(c) for c in inks]
    for offset in range(depth, 0, -1):
        shade = sides[(offset - 1) * len(sides) // depth]
        sign.paste(shade, (left, top + offset), mask)

    face = Image.new('RGB', mask.size)
    pen = ImageDraw.Draw(face)
    for y in range(mask.height):
        t = y / (mask.height - 1)
        color = tuple(round(a + (b - a) * t) for a, b in zip(start, end))
        pen.line((0, y, mask.width - 1, y), fill=color)
    sign.paste(face, (left, top), mask)


def ornament(width, height):
    """A sideways terraced crown with fluted ribs and triangular window bays."""
    wing = Image.new('RGBA', (width, height))
    pen = ImageDraw.Draw(wing)
    center = (height - 1) // 2
    depth = max(1, round(height / 36))
    compact = height < 38

    def rib(x, y, w, h, inks):
        paint(wing, Image.new('L', (w, h), 255), x, y, inks, depth)

    # Outermost spire and paired setbacks.
    for i in range(2 if compact else 3):
        x = round(width * (.14 + .17*i))
        offset = round(height * (.18 + .105*i))
        for side in (-1, 1):
            rib(x, center + side*offset - depth, width-x, depth+1, SLATE)
    x = round(width * .105)
    radius = max(1, height // 15)
    rib(x, center - radius - 1, width - x, 2 + 2*radius, SLATE)
    rib(0, center-1, width, 2, IVORY)

    # Each successive arch laps the previous one, exposing a band of windows.
    tiers = 3
    for i in range(tiers):
        t = i / (tiers - 1)
        x = round(width * (.23 + .36*t))
        radius = round(height * (.16 + .30*t))
        rx = min(radius, width - x - 1)
        axis = x + rx
        for offset, color in [(depth, SLATE[4]), (0, SLATE[3])]:
            y = center + offset
            pen.rectangle((axis, y-radius, width-1, y+radius), color)
            pen.pieslice((x, y-radius, axis+rx, y+radius), 90, 270, color)
        bounds = (x, center-radius, axis+rx, center+radius)
        pen.arc(bounds, 90, 270, SLATE[1], width=1 if compact else 3)
        pen.arc(bounds, 90, 270, IVORY[0])
        pen.arc(bounds, 90, 180, SLATE[2])
        pen.line((axis,center-radius,width-1,center-radius), IVORY[0])
        pen.line((axis,center+radius,width-1,center+radius), SLATE[2])

        def point(angle, distance):
            return (round(axis - distance*rx*cos(angle)), round(center + distance*radius*sin(angle)))

        count = 3 + 2*i
        pitch = pi / count
        for j in range(count):
            angle = (j - count//2) * pitch
            tip = point(angle, .80)
            a = point(angle - pitch*.36, .46)
            b = point(angle + pitch*.36, .46)
            pen.polygon([a, tip, b], SLATE[0])
            if not compact:
                pen.line((tip, b), IVORY[0])

        if i == tiers - 1:
            # Continue each window to the central sunburst.
            for j in range(count):
                angle = (j - count//2) * pitch
                pen.line(((axis, center), point(angle, .51)), IVORY[1])
            r = radius // 4
            pen.arc((axis-r, center-r, axis+r, center+r), 90, 270, IVORY[0], depth)

    # Raised silver and ivory mullions at the base of the fan.
    stroke = max(2, round(width * .046))
    for i, ink in enumerate((SLATE, IVORY)):
        radius = round(height * (.32 + i*.13))
        x = width - stroke - (1-i)*(stroke+1)
        rib(x, center-radius, stroke, 2*radius, ink)
        pen.line((x,center-radius,x,center+radius-1), ink[0])
    return wing


def render(width):
    size = round(width / 10.7)
    first = lettering('SCALE ME', size)
    last = lettering('MOON', size)
    small = [lettering(text, round(size * .4)) for text in ('TO', 'THE')]
    middle = max(word.width for word in small)
    gap = round(size * .17)
    span = first.width + last.width + middle + 2 * gap
    left = (width - span) // 2
    height = max(first.height, last.height)
    depth = max(1, round(size * .05))
    sign = Image.new('RGBA', (width, height + depth))

    paint(sign, first, left, height - first.height, IVORY, depth)
    center = left + first.width + gap + middle // 2
    for word, top in zip(small, (0, height - small[1].height)):
        paint(sign, word, center - word.width // 2, top, IVORY, max(1, depth // 3))
    paint(sign, last, left + span - last.width, height - last.height, SLATE, depth)

    wing = ornament(left - round(size * .1), sign.height)
    sign.alpha_composite(wing)
    sign.alpha_composite(wing.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (width - wing.width, 0))
    sign.save(OUT / f'wordmark-{width}.png', optimize=True)


if __name__ == '__main__':
    for width in (304, 360, 448, 640, 832, 1088):
        render(width)
