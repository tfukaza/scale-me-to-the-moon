"""Draw the factory's original isometric machine sprites at native pixel resolution."""
from pathlib import Path
from PIL import Image, ImageDraw
import math

OUT = Path(__file__).resolve().parents[2] / "app/static/machines"
INK = "#20282b"
STEEL = ("#737f7e", "#455254", "#303c41")
TRIM = ("#aab2a7", "#657373", "#465054")
ORANGE = ("#ffbb6e", "#d47c3f", "#9a5233")
BLUE = ("#96b8d2", "#58799e", "#425a80")
GREEN = ("#b7d6a4", "#789f7c", "#486f64")
PURPLE = ("#c8a9dc", "#947ba7", "#615d80")
# Motion sheets use six poses per state. Static previews keep the original palette.
mode = None
step = 0
def lamp(index):
    if mode == "overloaded":
        return "#ff9a5f" if (step + index) % 3 else "#98593f"
    if mode == "active":
        return "#c7ffe1" if (step - index) % 4 < 2 else "#4a7773"
    return "#91b7ad" if (step + index) % 6 == 0 else "#506668"

def rotor(x,y,z,r):
    angle = step * math.pi/3
    line([(x,y,z),(x+r*math.cos(angle),y+r*math.sin(angle),z)],lamp(0),2)

def p(u,v,z):
    return (round(68+(u-v)*axis_x), round(origin_y+(u+v)*axis_y-z))
def poly(points, fill, edge=None):
    draw.polygon([p(*a) for a in points], fill, outline=edge)
def line(points, color, width=1):
    draw.line([p(*a) for a in points],color,width=width)
def box(u,v,w,d,z,h,pal):
    a,b,c=u+w,v+d,z+h
    poly([(u,b,z),(a,b,z),(a,b,c),(u,b,c)],pal[1],INK)
    poly([(a,v,z),(a,b,z),(a,b,c),(a,v,c)],pal[2],INK)
    poly([(u,v,c),(a,v,c),(a,b,c),(u,b,c)],pal[0],INK)
def face(u,v,z,w,h,color):
    poly([(u,v,z),(u+w,v,z),(u+w,v,z+h),(u,v,z+h)],color)
def cyl(x,y,z,r,h,pal):
    pts=[(x+r*math.cos(a*math.pi/12),y+r*math.sin(a*math.pi/12)) for a in range(24)]
    # Draw far facets first.
    facets=sorted(range(24), key=lambda i: sum(pts[i])+sum(pts[(i+1)%24]))
    for i in facets:
        a,b=pts[i],pts[(i+1)%24]
        shade=pal[1] if a[1]>a[0] else pal[2]
        poly([(*a,z),(*b,z),(*b,z+h),(*a,z+h)],shade)
    poly([(*a,z+h) for a in pts],pal[0],INK)
def fan(x,y,z,r):
    cyl(x,y,z,r,1,("#465353","#233538","#233538"))
    for i in range(6):
        a=i*math.pi/3 + (step*math.pi/18 if mode else 0)
        poly([(x+rad*math.cos(a+off),y+rad*math.sin(a+off),z+2) for rad,off in [(1,0),(r-2,.15),(r-3,.85),(3,1.1)]],("#dca27d" if mode=="overloaded" else "#a2c4b5" if mode=="active" else "#82928c"))
    cyl(x,y,z+2,2,1,TRIM)
def base():
    box(-27,-27,54,54,0,4,("#525b59","#303c3d","#253134"))
    box(-26,-26,52,52,4,3,TRIM)
    for u,v in [(-24,-21),(23,-21),(-24,20),(23,20)]: cyl(u,v,7,2,1,STEEL)
def rack(pal,tiers):
    box(-21,-18,42,36,7,4,STEEL)
    for i in range(tiers):
        z=11+i*13
        box(-20,-17,40,34,z,11,pal)
        face(-17,17,z+2,32,7,INK)
        for j in range(5): face(-14+j*4,17,z+4,2,3,lamp(j+i) if mode else "#506668")
        face(9,17,z+4,3,3,"#a5f1bb")
        face(14,17,z+4,2,3,"#ffe2a0")
        for j in range(4): line([(20,-11+j*6,z+2),(20,-11+j*6,z+8)],pal[0],1)
    z=11+tiers*13
    box(-22,-19,44,38,z-2,4,pal)
    fan(-7,0,z+2,9)
    for j in range(5): line([(5,-9+j*4,z+3),(15,-9+j*4,z+3)],INK,2)
def ethernet_jack(u,v,z,selected=False,rear=False):
    # The keyed opening is cut into the outward face of the jack.
    shell = ("#ffe39a","#8d623d","#d39449") if selected else ("#c9aa88","#785f54","#9b7964")
    # A low copper bezel follows the same floor axes as the plinth.
    box(u,v-4,6,8,z,2,shell)
    mouth = u if rear else u+6
    lip = mouth + (2 if rear else -2)
    poly([(mouth,v-3,z+2),(lip,v-3,z+2),(lip,v+3,z+2),(mouth,v+3,z+2)], "#273638")
    for pin in [-2,0,2]:
        draw.point(p(lip,v+pin,z+2), "#ffe0a0" if selected else "#bc9966")

def ethernet_sprite(selected,rear=False):
    global draw, origin_y, axis_x, axis_y
    axis_x, axis_y = 24/27, 14/27
    origin_y = 10
    im=Image.new("RGBA",(136,16))
    draw=ImageDraw.Draw(im)
    ethernet_jack(-3,0,0,selected,rear)
    return im.crop((60,0,77,16))

def fiber_handoff():
    # Continue the three level runs from the Earth elbow into the handoff clamps.
    for v, jacket in [(-8,"#8fa49d"), (0,"#d79c5c"), (8,"#739c9b")]:
        path=[(-64,v,4),(-10,v,4)]
        line(path,INK,5)
        line(path,jacket,2)
    for u in [-43,-28]: box(u,-12,4,24,2,5,STEEL)
    box(-12,-16,27,32,0,4,TRIM)
    box(-11,-14,24,28,4,10,STEEL)
    box(-12,-15,26,30,14,3,TRIM)
    for v in [-9,0,9]:
        line([(-8,v,18),(-1,v,18),(4,v/2,18),(9,v/2,18)],"#385654",2)
    if mode:
        for lane,v in enumerate([-9,0,9]):
            u=-8+3*((step+lane)%6)
            line([(u,v if u<0 else v/2,18),(u+3,v if u<0 else v/2,18)],lamp(lane),2)
    for u in [-9,10]:
        for v in [-12,12]: cyl(u,v,17,1,1,STEEL)

def render(kind, level):
    global draw, origin_y, axis_x, axis_y
    # A 54-unit plinth occupies two deck tiles in both directions. The fixed
    # fiber head shares the projection of its separately drawn Earth bundle.
    axis_x, axis_y = (.88, .508) if kind == "client" else (24/27, 14/27)
    extra = level - 1
    rise = extra * (14 if kind in ("primary", "replica") else 13)
    origin_y = 100 + rise
    im=Image.new("RGBA",(136,132 + rise))
    draw=ImageDraw.Draw(im)
    if kind != "client":
        poly([(-33,-23,0),(22,-30,0),(37,-9,0),(37,19,0),(17,34,0),(-25,30,0)],(0,0,0,70))
        base()
    if kind in ("app","cache"):
        rack(ORANGE if kind=="app" else PURPLE, level)
    elif kind=="router":
        box(-24,-18,48,36,7,12,STEEL)
        for i in range(5):
            face(-21+i*9,18,13,7,5,INK)
            face(-19+i*9,18,17,3,2,lamp(i) if mode else "#9ce8be")
        for slot in range(extra):
            z = 19 + 13 * slot
            box(-24,-18,48,36,z,13,STEEL)
            for j in range(5):
                face(-21+j*9,18,z+3,7,5,INK)
                face(-19+j*9,18,z+7,3,2,lamp(j) if mode else "#9ce8be")
        box(-24,-18,48,36,19+rise,9,BLUE)
        box(-20,-15,39,28,28+rise,3,TRIM)
        for i in range(5): line([(-14,-10+i*4,32+rise),(-3,-10+i*4,32+rise)],INK,2)
        fan(9,0,32+rise,8)
    elif kind=="balance":
        box(-23,-19,46,38,7,9,STEEL)
        for slot in range(level):
            z = 16 + 13 * slot
            box(-23,-19,46,38,z,13,GREEN)
            for j in range(4):
                face(-19+10*j,19,z+3,7,6,INK)
                face(-18+10*j,19,z+6,5,2,lamp(j+slot) if mode else "#d4dfac")
        box(-15,-11,30,22,29+rise,3,STEEL)
        for i in range(4): line([(-10,-8+i*5,33+rise),(8,-8+i*5,33+rise)],"#bdd9b6",2)
        for v in [-13,10]:
            cyl(18,v,29+rise,3,3,STEEL)
            line([(18,v,32+rise),(18,v,53+rise)],"#263c3b",4)
            line([(18,v,33+rise),(18,v,52+rise)],"#a2bab0",2)
            cyl(18,v,51+rise,2,2,GREEN)
            if mode: cyl(18,v,53+rise,2,2,(lamp(v),)*3)
    elif kind in ("primary","replica"):
        col=BLUE if kind=="primary" else PURPLE
        cyl(0,0,7,24,5,STEEL)
        for i in range(level):
            z=12+i*14
            cyl(0,0,z,22,3,STEEL)
            cyl(0,0,z+3,24,11,col)
            for j in range(4): face(-7+j*4,22,z+5,2,3,"#d4e6d7" if j==(step%4 if mode else 0) else "#3a5968")
        lid = 12 + level * 14
        cyl(0,0,lid,22,1,col)
        cyl(0,0,lid+1,13,1,STEEL)
        cyl(0,0,lid+2,10,1,col)
        if mode: rotor(0,0,lid+4,10)
        cyl(0,0,lid+3,3,1,TRIM)
    elif kind == "client":
        fiber_handoff()
    name = kind if level == 1 else f"{kind}-{level}"
    if mode is None: im.save(OUT / f"{name}.png")
    return im


if __name__ == "__main__":
    for selected in [False, True]:
        name = "ethernet-selected" if selected else "ethernet-jack"
        for rear in [False, True]:
            suffix = "-rear" if rear else ""
            ethernet_sprite(selected,rear).save(OUT.parent / f"{name}{suffix}.png", optimize=True)
    for kind in ["client", "balance", "app", "primary", "cache", "replica", "router"]:
        for level in range(1, 2 if kind == "client" else 5):
            render(kind, level)

    # Compact control art has its own sampling grid. A full rack remains inside
    # its slot at every level, even when selected in a narrow inspector.
    families = ["client", "app", "cache", "primary", "replica", "router", "balance"]
    atlas = Image.new("RGBA", (4 * 24, len(families) * 24))
    for row, kind in enumerate(families):
        for level in range(1, 2 if kind == "client" else 5):
            name = kind if level == 1 else f"{kind}-{level}"
            sprite = Image.open(OUT / f"{name}.png")
            sprite = sprite.crop(sprite.getbbox())
            sprite.thumbnail((23, 23), Image.Resampling.NEAREST)
            atlas.paste(sprite, ((level-1)*24+(24-sprite.width)//2, row*24+23-sprite.height))
    atlas.save(OUT / "control-atlas.png", optimize=True)
