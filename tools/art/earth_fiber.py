"""Pixel art for the Earth uplink, projected on the same axes as machines.py."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[2] / "app/static"
# The head is anchored to the fiber handoff's floor position.
ANCHOR = (160, 84)
HEAD_HEIGHT = 100
REPEAT = 128
TAIL_LEFT = 12
TAIL_WIDTH = 28
INK = "#1b292e"


def project(u, v, z):
    return round(ANCHOR[0] + (u-v)*.88), round(ANCHOR[1] + (u+v)*.508-z)


def sprites():
    im = Image.new("RGBA", (160, HEAD_HEIGHT + REPEAT))
    ink = ImageDraw.Draw(im)
    # Travel outward along -u at constant elevation, then descend along -z.
    # The near strand crosses in front of the far one at the elbow.
    for v, color, glint in [(-8, "#657b71", "#94a497"), (0, "#ac8052", "#d0a876"), (8, "#597d7f", "#8aa39e")]:
        path = [project(u,v,z) for u,z in [(-63,4),(-145,4),(-149,3),(-152,0),(-153,-4)]]
        x, y = path[-1]
        path.append((x, im.height))
        ink.line(path, fill=INK, width=5)
        ink.line(path, fill=color, width=3)
        ink.line([(x,y-1) for x,y in path[:-1]], fill=glint)
        ink.line((x-1,y,x-1,im.height), fill=glint)
        # Stagger the individual ferrules around the bend.
        for u in (-79,-139):
            a,b = project(u,v,4),project(u-3,v,4)
            ink.line([a,b],fill="#344546",width=5)
            ink.point((a[0],a[1]-2),fill="#a8b0a0")
    # Narrow metal bands wrap around the depth axis of the descending bundle.
    for cy in (53, HEAD_HEIGHT + 60):
        x = project(-153,0,0)[0]
        outline = [(x-10,cy+3),(x+7,cy-7),(x+10,cy-5),(x+10,cy-1),
                   (x-7,cy+9),(x-10,cy+7)]
        ink.polygon(outline, fill="#364947", outline=INK)
        ink.line([(x-9,cy+4),(x+7,cy-5),(x+9,cy-4)], fill="#909e90")
        ink.point((x-7,cy+6), fill="#abb7a6")
    return im.crop((0,0,im.width,HEAD_HEIGHT)), im.crop((TAIL_LEFT,HEAD_HEIGHT,TAIL_LEFT+TAIL_WIDTH,im.height))


if __name__ == "__main__":
    head, tail = sprites()
    head.save(OUT / "fiber-elbow.png", optimize=True)
    tail.save(OUT / "fiber-drop.png", optimize=True)
