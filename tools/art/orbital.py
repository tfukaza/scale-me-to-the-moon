"""Pixel scenery for the orbital factory. Run directly to rebuild only the sky assets."""
from math import cos, exp, sin, sqrt, tau
from random import Random

from PIL import Image, ImageDraw
from deck import BAYER, OUT


def noise_field(width, height, rng):
    """Blend periodic noise at several scales, wrapping the bicubic filter at tile edges."""
    result = Image.new('L', (width, height), 128)
    for cells, weight in [(8, .9), (21, .37), (68, .18)]:
        rows = round(cells * height / width)
        grid = Image.new('L', (cells, rows))
        grid.putdata([rng.randrange(256) for _ in range(cells * rows)])
        padded = Image.new('L', (cells * 3, rows * 3))
        for x in range(3):
            for y in range(3):
                padded.paste(grid, (x * cells, y * rows))
        octave = padded.resize((width, height), Image.Resampling.BICUBIC,
                               box=(cells, rows, cells * 2, rows * 2))
        result = Image.blend(result, octave, weight)
    return result


def sky(rng):
    w, h = 960, 640
    cloud = noise_field(w, h, rng).load()
    palette = ['#101820', '#111b24', '#14212b', '#182831', '#1c3039',
               '#233840', '#2a4047', '#34494e', '#405357']
    image = Image.new('P', (w, h))
    image.putpalette(bytes.fromhex(''.join(c[1:] for c in palette)))
    pixels = image.load()
    for y in range(h):
        for x in range(w):
            dust = cloud[x, y] / 255
            phase = tau * (x / w + y / h) + .78 * sin(tau * x / w) + 2.4 * dust
            band = exp(-3.2 * (1 - cos(phase)))
            value = .45 + dust + band * (1 + 6.4 * dust)
            pixels[x, y] = min(len(palette) - 1, int(value + BAYER[y % 4][x % 4] / 16))
    image = image.convert('RGB')
    draw = ImageDraw.Draw(image)
    for i in range(860):
        x, y = rng.randrange(w), rng.randrange(h)
        draw.point((x, y), fill=rng.choice(['#3f505c', '#677780', '#979e9b', '#b8a79a']))
        if i % 97 == 0:
            draw.line((x-2, y, x+2, y), fill='#657d83')
            draw.line((x, y-2, x, y+2), fill='#778e90')
            draw.point((x, y), fill='#e0dfc7')
    image.save(OUT / 'orbital-sky.webp', lossless=True)


def moon(rng):
    radius = 94
    size = 2 * radius + 1
    image = Image.new('RGBA', (size, size))
    terrain = noise_field(size, size, rng).load()
    relief = Image.new('F', image.size)
    # Elliptical bowls flatten near the limb. A lit far wall sits inside each dark rim.
    heights = relief.load()
    for i in range(145):
        cx, cy = rng.randrange(size), rng.randrange(size)
        r = rng.uniform(5, 13) if i < 25 else rng.uniform(1.4, 4.8)
        rx = r * max(.35, 1 - .65 * abs(cx - radius) / radius)
        ry = r * max(.42, 1 - .6 * abs(cy - radius) / radius)
        for y in range(max(0, int(cy-ry-2)), min(size, int(cy+ry+3))):
            for x in range(max(0, int(cx-rx-2)), min(size, int(cx+rx+3))):
                u, v = (x-cx)/rx, (y-cy)/ry
                d = sqrt(u*u + v*v)
                if d < 1.15:
                    direction = .7*u + .55*v
                    heights[x, y] += (-.10 + direction * .24 if d < .85 else .055 - direction * .20)
    colors = ['#283446', '#314053', '#404c60', '#545c6a', '#686a72', '#817d7d',
              '#98918a', '#aba399', '#bfb6a4', '#d4cab3', '#e4d9bd', '#f1e5c7']
    draw = ImageDraw.Draw(image)
    for y in range(size):
        for x in range(size):
            u, v = (x-radius)/radius, (y-radius)/radius
            depth = 1 - u*u - v*v
            if depth < 0:
                continue
            sunlight = max(0, -.82*u - .34*v + .42*sqrt(depth))
            rock = terrain[x, y] / 255
            maria = max(0, min(1, (.48-rock)*14))
            surface = .88 + .32*rock - .27*maria + heights[x, y]
            value = .045 + .11*rock + sunlight**.73 * surface
            shade = int(value * 10 + BAYER[y % 4][x % 4] / 16)
            draw.point((x, y), fill=colors[min(len(colors)-1, shade)])
    image.save(OUT / 'orbital-moon.png', optimize=True)


def shuttle():
    image = Image.new('RGBA', (52, 19))
    d = ImageDraw.Draw(image)
    d.polygon([(0,12),(11,9),(6,8),(18,8),(19,13),(9,14),(12,12)], fill='#cc7850')
    d.polygon([(8,11),(18,9),(19,12),(14,12)], fill='#ffce85')
    d.polygon([(17,7),(13,2),(17,2),(25,7),(39,7),(46,9),(51,12),
               (48,14),(26,14),(20,18),(16,18),(18,13)], fill='#405664')
    d.polygon([(18,6),(38,6),(45,8),(49,11),(33,12),(18,10)], fill='#c2bfa9')
    d.polygon([(39,7),(44,8),(47,10),(40,10)], fill='#668d99')
    d.line((40,7,43,8), fill='#b6d5cd')
    for x in (21, 26, 31):
        d.rectangle((x,7,x+2,10), fill='#a96f50')
        d.line((x,7,x+2,7), fill='#e1a979')
    d.polygon([(28,11),(34,11),(22,16),(18,16)], fill='#8e9e9b')
    d.rectangle((16,8,17,12), fill='#ffe4b1')
    image.save(OUT / 'orbital-shuttle.png', optimize=True)


def render():
    rng = Random(7143)
    sky(rng)
    moon(rng)
    shuttle()


if __name__ == '__main__':
    render()
