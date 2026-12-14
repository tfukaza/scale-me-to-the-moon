"""Pixel scenery for the orbital factory. Run directly to rebuild only the sky assets."""
from math import asin, atan2, cos, exp, sin, sqrt, tau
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
    # Vary brightness at existing star positions. Groups have independent phases.
    glints = [Image.new('RGBA', (w, h)) for _ in range(5)]
    layers = [ImageDraw.Draw(layer) for layer in glints]
    for i in range(1380):
        x, y = rng.randrange(w), rng.randrange(h)
        draw.point((x, y), fill=rng.choice(['#3f505c', '#677780', '#979e9b', '#b8a79a']))
        if i % 54 == 0:
            draw.line((x-2, y, x+2, y), fill='#657d83')
            draw.line((x, y-2, x, y+2), fill='#778e90')
            draw.point((x, y), fill='#e0dfc7')
        if i % 3 != 1:
            flare = layers[i % len(layers)]
            if i % 9 == 0:
                r = 2 if i % 27 == 0 else 1
                flare.line((x-r, y, x+r, y), fill='#a3c9e2')
                flare.line((x, y-r, x, y+r), fill='#a3c9e2')
            flare.point((x,y), fill='#fff2d1' if i % 2 else '#e0f5ff')
    for index, layer in enumerate(glints):
        layer.save(OUT / f'glints-{index}.png', optimize=True)
    image.save(OUT / 'orbital-sky.webp', lossless=True)


def moon(rng, radius):
    size = 2 * radius + 1
    # A longitude map wraps beneath a fixed light and a fixed dither pattern.
    width, height = 512, 256
    terrain = noise_field(width, height, rng).load()
    relief = Image.new('F', (width, height)).load()
    for i in range(420):
        cx, cy = rng.randrange(width), rng.randrange(height)
        radius_y = rng.uniform(4, 12) if i < 68 else rng.uniform(1.4, 4.8)
        radius_x = radius_y / max(.25, sin(tau * cy / height / 2))
        for y in range(max(0, int(cy-radius_y-2)), min(height, int(cy+radius_y+3))):
            for x in range(int(cx-radius_x*1.2), int(cx+radius_x*1.2+1)):
                u, v = (x-cx)/radius_x, (y-cy)/radius_y
                d = sqrt(u*u + v*v)
                if d < 1.15:
                    direction = .7*u + .55*v
                    relief[x % width, y] += (-.10 + direction * .24 if d < .85 else .055 - direction * .20)
    surface = []
    for y in range(height):
        for x in range(width):
            rock = terrain[x, y] / 255
            maria = max(0, min(1, (.48-rock)*14))
            surface.append((.45 + 1.1*rock, .88 + .32*rock - .27*maria + relief[x, y]))
    colors = ['#283446', '#314053', '#404c60', '#545c6a', '#686a72', '#817d7d',
              '#98918a', '#aba399', '#bfb6a4', '#d4cab3', '#e4d9bd', '#f1e5c7']
    samples = []
    for y in range(size):
        for x in range(size):
            u, v = (x-radius)/radius, (y-radius)/radius
            depth = 1 - u*u - v*v
            if depth < 0:
                continue
            z = sqrt(depth)
            sunlight = max(0, -.82*u - .34*v + .42*z)
            row = round((.5 + 2*asin(v)/tau)*(height-1))
            longitude = round(width * atan2(u, z)/tau)
            samples.append((x, y, row*width, longitude, 10*sunlight**.73, BAYER[y%4][x%4]/16))

    atlas = Image.new('P', (size*16, size*16))
    atlas.putpalette(bytes.fromhex('000000' + ''.join(c[1:] for c in colors)))
    pixels = atlas.load()
    for frame in range(256):
        ox, oy = frame%16*size, frame//16*size
        for x, y, row, lon, light, threshold in samples:
            base, rock = surface[row + (lon + frame*2)%width]
            pixels[x+ox, y+oy] = min(len(colors), 1 + int(base + light*rock + threshold))
    atlas.info['transparency'] = 0
    if radius == 94:
        atlas.crop((0, 0, size, size)).save(OUT / 'orbital-moon.png', optimize=True)
    filename = 'lunar-cycle.png' if radius == 94 else 'lunar-small.png'
    atlas.save(OUT / filename, bits=4, optimize=True)


def render():
    # Probe and shuttle strips are now baked in 3D by lunar/bake-orbital.mjs.
    rng = Random(7143)
    sky(rng)
    state = rng.getstate()
    moon(rng, 94)
    rng.setstate(state)
    moon(rng, 49)


if __name__ == '__main__':
    render()
