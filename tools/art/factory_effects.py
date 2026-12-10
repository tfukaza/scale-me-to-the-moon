"""Draw the construction map's selection and overload sprites."""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[2] / "app/static/machines"


def footprint(name, bright, shadow):
    image = Image.new("RGBA", (128, 76))
    draw = ImageDraw.Draw(image)
    corners = [(64, 3), (124, 38), (64, 73), (4, 38)]
    draw.polygon(corners, fill=(*bright, 22))
    for i, (x, y) in enumerate(corners):
        for j in (i - 1, (i + 1) % 4):
            px, py = corners[j]
            end = (round(x + (px - x) * 0.34), round(y + (py - y) * 0.34))
            draw.line([(x, y), end], fill=shadow, width=6)
            draw.line([(x, y), end], fill=bright, width=3)
        draw.rectangle((x - 1, y - 1, x + 1, y + 1), fill=bright)
    image.save(OUT / f"footprint-{name}.png", optimize=True)


def overload():
    # Draw at half size so the puffs, dithering, and sparks share a 2px grid.
    sheet = Image.new("RGBA", (48 * 6, 56))
    for frame in range(6):
        image = Image.new("RGBA", (24, 28))
        draw = ImageDraw.Draw(image)
        for age in sorted(((frame + offset) % 6 for offset in (0, 2, 4)), reverse=True):
            x = 9 + age
            y = 23 - age * 4
            r = 3 + (age + 1) // 2
            opacity = 255 - age * 26
            outline = (40, 45, 44, opacity)
            draw.polygon(
                [(x-r, y+1), (x-r, y-1), (x-r+1, y-1), (x-r+1, y-2),
                 (x+1, y-2), (x+1, y-3), (x+r-1, y-3), (x+r-1, y-2),
                 (x+r, y-2), (x+r, y+1), (x+r-1, y+1), (x+r-1, y+2),
                 (x+1, y+2), (x+1, y+3), (x-r+2, y+3), (x-r+2, y+1)],
                fill=(147, 151, 138, opacity), outline=outline,
            )
            draw.line((x, y - 1, x + r - 1, y - 1), fill=(200, 201, 178, opacity))
            if age > 1:
                draw.line((x - r + 2, y + 1, x, y + 1), fill=(99, 106, 100, opacity))
        # Two tongues trade height while the bright base stays rooted in the vent.
        tip = (16, 13, 15, 17, 14, 12)[frame]
        lean = (0, 1, 2, 1, -1, -2)[frame]
        draw.polygon([(5, 26), (4, 20), (7, 22), (8, 18), (9+lean, tip),
                      (11, 20), (13, 18-frame%3), (14, 22), (13, 26), (10, 27)],
                     fill="#c65032")
        draw.polygon([(6, 25), (7, 22), (8, 23), (9+lean, tip+3),
                      (11, 22), (13, 20), (12, 25), (9, 27)], fill="#ff9a45")
        draw.polygon([(8, 26), (9, 22-frame%2), (10, 24), (12, 22), (11, 26)],
                     fill="#ffdf87")
        # Stagger the ejections so each ember traces its own outward arc.
        for offset, direction in [(0, -1), (2, 1), (4, 1)]:
            age = (frame + offset) % 6
            x = 9 + direction * (2 + age * (2 if offset == 2 else 1))
            y = 23 - 4*age + age*age//3 - offset
            draw.line((x, y, x-direction, y+1), fill="#ed813e")
            draw.point((x, y), fill="#ffe7a0")
        sheet.paste(image.resize((48, 56), Image.Resampling.NEAREST), (48 * frame, 0))
    sheet.save(OUT / "overload.png", optimize=True)


if __name__ == "__main__":
    footprint("amber", (255, 195, 122), "#493c32")
    footprint("green", (195, 234, 167), "#35443c")
    overload()
