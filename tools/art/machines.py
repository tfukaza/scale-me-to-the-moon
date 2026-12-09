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
def p(u,v,z):
    return (round(68+(u-v)*0.88), round(100+(u+v)*0.43-z))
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
        a=i*math.pi/3
        poly([(x+rad*math.cos(a+off),y+rad*math.sin(a+off),z+2) for rad,off in [(1,0),(r-2,.15),(r-3,.85),(3,1.1)]],"#82928c")
    cyl(x,y,z+2,2,1,TRIM)
def base():
    box(-29,-26,58,52,0,4,("#525b59","#303c3d","#253134"))
    box(-28,-25,56,50,4,3,TRIM)
    for u,v in [(-24,-21),(23,-21),(-24,20),(23,20)]: cyl(u,v,7,2,1,STEEL)
def rack(pal,tiers):
    box(-21,-18,42,36,7,4,STEEL)
    for i in range(tiers):
        z=11+i*13
        box(-20,-17,40,34,z,11,pal)
        face(-17,17,z+2,32,7,INK)
        for j in range(5): face(-14+j*4,17,z+4,2,3,"#506668")
        face(9,17,z+4,3,3,"#a5f1bb")
        face(14,17,z+4,2,3,"#ffe2a0")
        for j in range(4): line([(20,-11+j*6,z+2),(20,-11+j*6,z+8)],pal[0],1)
    z=11+tiers*13
    box(-22,-19,44,38,z-2,4,pal)
    fan(-7,0,z+2,9)
    for j in range(5): line([(5,-9+j*4,z+3),(15,-9+j*4,z+3)],INK,2)
def render(kind):
    global draw
    im=Image.new("RGBA",(136,132))
    draw=ImageDraw.Draw(im)
    poly([(-33,-23,0),(22,-30,0),(37,-9,0),(37,19,0),(17,34,0),(-25,30,0)],(0,0,0,70))
    base()
    if kind in ("app","cache"):
        rack(ORANGE if kind=="app" else PURPLE,3 if kind=="app" else 2)
    elif kind=="router":
        box(-24,-18,48,36,7,12,STEEL)
        box(-24,-18,48,36,19,9,BLUE)
        box(-20,-15,39,28,28,3,TRIM)
        for i in range(5):
            face(-21+i*9,18,13,7,5,INK)
            face(-19+i*9,18,17,3,2,"#9ce8be")
        for i in range(5): line([(-14,-10+i*4,32),(-3,-10+i*4,32)],INK,2)
        fan(9,0,32,8)
    elif kind=="balance":
        box(-23,-19,46,38,7,9,STEEL)
        box(-23,-19,46,38,16,13,GREEN)
        for j in range(4):
            face(-19+10*j,19,19,7,6,INK)
            face(-18+10*j,19,22,5,2,"#d4dfac")
        box(-15,-11,30,22,29,3,STEEL)
        for i in range(4): line([(-10,-8+i*5,33),(8,-8+i*5,33)],"#bdd9b6",2)
        for v in [-13,10]:
            cyl(18,v,29,3,3,STEEL)
            line([(18,v,32),(18,v,53)],"#263c3b",4)
            line([(18,v,33),(18,v,52)],"#a2bab0",2)
            cyl(18,v,51,2,2,GREEN)
    elif kind in ("primary","replica"):
        col=BLUE if kind=="primary" else PURPLE
        cyl(0,0,7,24,5,STEEL)
        for i in range(3):
            z=12+i*14
            cyl(0,0,z,22,3,STEEL)
            cyl(0,0,z+3,24,11,col)
            for j in range(4): face(-7+j*4,22,z+5,2,3,"#d4e6d7" if j==0 else "#3a5968")
        cyl(0,0,54,22,1,col)
        cyl(0,0,55,13,1,STEEL)
        cyl(0,0,56,10,1,col)
        cyl(0,0,57,3,1,TRIM)
    else:
        box(-23,-14,46,32,7,7,BLUE)
        box(-21,-17,42,25,14,32,BLUE)
        face(-18,8,18,35,25,INK)
        face(-16,8,20,31,21,"#194b54")
        for i,w in enumerate([13,22,11,17]): face(-13,8,36-i*4,w,1,"#8ae1cf")
        for i in range(3):
            for j in range(8): box(-17+j*4,11+i*3,3,2,14,1,TRIM)
        face(13,18,9,4,2,"#a6f3bd")
    im.save(OUT/f"{kind}.png")
for kind in ["client","balance","app","primary","cache","replica","router"]: render(kind)
