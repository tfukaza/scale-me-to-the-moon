"""Pixel materials shared by the title illustration and the playable deck."""
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw, ImageColor

OUT = Path(__file__).resolve().parents[2] / 'app/static'
BAYER = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))
PLATES = ('#54615d', '#505e5b', '#58645e', '#4e5c59', '#52605c')


def deck(size, project, bounds, step):
    """Draw riveted plates in projected space so the stipple stays on the pixel grid."""
    layer = Image.new('RGBA', size)
    draw = ImageDraw.Draw(layer)
    rng = Random(7143)
    left, top, right, bottom = bounds
    for x in range(left, right, step):
        for y in range(top, bottom, step):
            u, v = min(x + step, right), min(y + step, bottom)
            corners = [project(a, b) for a, b in ((x,y),(u,y),(u,v),(x,v))]
            color = rng.choice(PLATES)
            draw.polygon(corners, fill=color)
            # A shallow band of ordered highlights gives each plate a brushed lip.
            if u-x >= 8 and v-y >= 8:
                tint = tuple(c+7 for c in ImageColor.getrgb(color))
                for i in range(3, u-x-2):
                    for j in range(2, 6):
                        px, py = project(x+i, y+j)
                        if BAYER[py%4][px%4] < 7-j:
                            draw.point((px, py), fill=tint)
            draw.line(corners[1:], fill='#414e4d')
            # Short stippled highlights along the bevel, and a countersunk fastener.
            for i in range(4, u-x-2, 4):
                draw.point(project(x+i, y+1), fill='#647069')
            dot = project(x+3, y+3)
            draw.point((dot[0],dot[1]+1), fill='#354346')
            draw.point(dot, fill='#94a091')
    return layer


def hud_finish():
    # Transparent, ordered-dither highlight for metal faces of different colors.
    image = Image.new('RGBA', (8, 64))
    for y in range(image.height):
        level = (1-y/63) ** 1.4 * 2
        for x in range(image.width):
            shade = int(level) + (level % 1 > (BAYER[y%4][x%4]+.5)/16)
            image.putpixel((x,y), (195,213,188,shade*16))
    image.save(OUT/'hud-finish.png')
    # A riveted panel tile for the orthogonal lab diagrams.
    panel = Image.new('RGB', (32,32), '#283436')
    metal = ImageDraw.Draw(panel)
    metal.line((0,31,31,31), fill='#1c292d')
    metal.line((31,0,31,31), fill='#1c292d')
    metal.line((1,0,29,0), fill='#3a4745')
    metal.rectangle((3,3,4,4), fill='#56645c')
    metal.point((4,5), fill='#19272a')
    panel.save(OUT/'lab-plate.png')
    fade = Image.new('RGBA', (160, 4))
    for x in range(fade.width):
        for y in range(4):
            if (BAYER[y][x%4]+0.5)/16 < 1-x/(fade.width-1):
                fade.putpixel((x,y), (231,177,122,55))
    fade.save(OUT/'menu-fade.png')


if __name__ == '__main__':
    # Map.svelte aligns this texture to the bounds of the board's four
    # projected corners. Dimensions retain the game's native pixel density.
    from math import sqrt
    def project(x, y):
        return round((355+x-y)/sqrt(2)), round((x+y)/sqrt(6))
    deck((960, 555), project, (0,0,1000,355), 32).save(OUT/'deck-plates.png', optimize=True)
    side = 576
    def square_project(x, y):
        return round((side+x-y)/sqrt(2)), round((x+y)/sqrt(6))
    deck((816, 471), square_project, (0,0,side,side), 32).save(OUT/'tutorial-deck.png', optimize=True)
    hud_finish()
