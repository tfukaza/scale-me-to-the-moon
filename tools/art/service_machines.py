"""Native factory sprites. All silhouettes share the rack's (68, 100) mounting point."""
import math
from PIL import Image, ImageDraw
import machines as m
import cluster_machines as cluster

MINT = ("#a3dacc", "#528d87", "#376b74")
GOLD = ("#efd399", "#bf9459", "#886849")
WHITE = ("#d3ddd3", "#93a5a0", "#657a7b")
LAMP = "#d7ffed"


def drum(x, y, r, z, height, palette, sides=6):
    points = [(x+r*math.cos(i*2*math.pi/sides), y+r*math.sin(i*2*math.pi/sides)) for i in range(sides)]
    for i in sorted(range(sides), key=lambda i: sum(points[i])+sum(points[(i+1)%sides])):
        a,b = points[i],points[(i+1)%sides]
        m.poly([(*a,z),(*b,z),(*b,z+height),(*a,z+height)],palette[1 if a[1] > a[0] else 2],m.INK)
    m.poly([(*a,z+height) for a in points],palette[0],m.INK)


def screen(u, v, w, z, h, graph=False):
    m.box(u,v,w,5,z,h,m.STEEL)
    m.face(u+2,v+5,z+2,w-4,h-4,"#29444a")
    if graph:
        for j,bar in enumerate([4,8,6,12,9]):
            m.face(u+4+j*4,v+5,z+3,2,([4,8,6,12,9,5][(j+m.step)%6] if m.mode else bar),m.lamp(j) if m.mode else "#94dfca")
    else:
        for j in range(3):
            m.face(u+4,v+5,z+4+j*4,w-10-((j+m.step)%4 if m.mode else j)*3,1,m.lamp(j) if m.mode else "#9cdbce")


def radio(kind):
    m.box(-18,-17,36,34,7,9,m.STEEL)
    if kind=="chat":
        for u,v,h in [(-9,3,34),(10,-5,49)]:
            m.cyl(u,v,16,6,4,m.TRIM)
            m.box(u-1,v-1,3,3,20,h-20,WHITE)
            for z,r in [(h-4,4),(h,2)]: m.cyl(u,v,z,r,3,MINT)
        if m.mode:
                m.cyl(u,v,h+3,2,2,(m.lamp(u),)*3)
        screen(-15,11,26,15,13)
    else:
        m.box(-4,-4,8,8,16,14,m.TRIM)
        # Concave reflector tipped toward the receiver.
        pts=[(-23,-7,47),(-15,-15,53),(5,-18,55),(21,-11,49),(23,2,38),(9,10,31),(-12,8,33)]
        angle = math.sin(m.step*math.pi/3) * (0.10 if m.mode=="idle" else 0.34) if m.mode else 0
        def turn(u,v,z):
            return (u*math.cos(angle)-v*math.sin(angle),u*math.sin(angle)+v*math.cos(angle),z)
        pts=[turn(*pt) for pt in pts]
        m.poly(pts,WHITE[0],m.INK)
        for vertex in pts[::2]: m.line([vertex,(0,-2,38)],WHITE[1])
        m.line([(0,-2,38),turn(7,10,59)],m.INK,3)
        m.cyl(*turn(7,10,58),3,3,(m.lamp(0),)*3 if m.mode else GOLD)


def cabinet(kind):
    if kind=="cache-bank":
        m.box(-21,-19,42,38,7,7,m.STEEL)
        for v in [-13,-4,5,14]:
            m.box(-16,v,32,3,14,18,MINT)
            for j,u in enumerate([-12,-4,4]):
                m.face(u,v+3,19,6,7,m.INK)
                if m.mode: m.face(u+1,v+3,21,4,3,m.lamp(j+v))
    elif kind=="vault":
        m.box(-21,-17,42,34,7,29,WHITE)
        m.face(-16,17,11,31,21,m.INK)
        m.face(-14,17,13,27,17,m.STEEL[0])
        for j in range(4):
            a=j*math.pi/2 + (m.step*math.pi/12 if m.mode else 0)
            m.line([(0,17,20),(6*math.cos(a),17,20+6*math.sin(a))],m.lamp(j) if m.mode else GOLD[0],3)
        for u in [-18,14]: m.box(u,-18,4,35,36,3,m.STEEL)
    elif kind=="firewall":
        for row in range(4):
            for j in range(3):
                m.box(-22+j*14+(row%2)*3,-7,13,15,7+row*8,8,m.ORANGE if (row+j)%3 else GOLD)
                if m.mode and (j+row-m.step)%3==0:
                    m.face(-19+j*14+(row%2)*3,8,10+row*8,7,2,m.lamp(row))
    elif kind=="object-store":
        for u,v in [(-14,-14),(4,-14),(-14,5),(4,5)]:
            h=22 if v<0 else 16
            m.box(u,v,17,17,7,h,GOLD)
            m.box(u+5,v,4,17,7+h,2,WHITE)
            m.face(u+2,v+17,10,7,4,m.lamp(u+v) if m.mode else "#55696b")
    elif kind=="log":
        for x,y in [(-12,-10),(12,-9),(0,12)]:
            m.cyl(x,y,7,10,5,m.STEEL)
            for z in [12,18,24]: m.cyl(x,y,z,9,5,GOLD)
            m.cyl(x,y,29,5,2,m.TRIM)
            if m.mode: m.rotor(x,y,32,6)
    elif kind in ("analytics","search"):
        m.box(-22,-18,44,36,7,11,m.BLUE if kind=="search" else MINT)
        screen(-16,-11,32,18,23,kind=="analytics")
        for i in range(3): m.line([(-15,2+3*i,19),(2,2+3*i,19)],m.INK,1)
        if kind=="search":
            m.cyl(12,9,18,7,3,m.TRIM)
            m.cyl(12,9,21,4,1,MINT)
    elif kind=="worker":
        for v in [-12,5]:
            m.box(-20,v,40,14,7,15,m.ORANGE)
            m.fan(-7,v+7,23,6)
            for u in [3,8,13]: m.line([(u,v+2,23),(u,v+10,23)],m.INK,2)
    elif kind in ("kube-service","pod","virtual-db"):
        m.cyl(0,0,7,22,3,m.STEEL)
        if kind=="virtual-db":
            for z in [12,21]: m.cyl(0,0,z,18,7,m.PURPLE)
            m.cyl(0,0,28,9,2,MINT)
            if m.mode: m.rotor(0,0,31,9)
        else:
            drum(0,0,21,12,13 if kind=="pod" else 20,MINT if kind=="pod" else m.BLUE)
            z=25 if kind=="pod" else 32
            drum(0,0,11,z,2,WHITE)
            drum(0,0,6,z+2,2,MINT)
            if m.mode: m.rotor(0,0,z+5,9)
            if kind=="kube-service":
                for u,v in [(-18,13),(0,19),(18,9)]: m.cyl(u,v,9,3,7,GOLD)
    else:
        m.box(-16,-13,32,26,7,9,m.TRIM)
        screen(-13,-9,26,16,16)
        for j in range(3): m.line([(-10,1+3*j,17),(9,1+3*j,17)],m.INK)


def render():
    kinds = ['cache-bank','log','analytics','search','chat','object-store','worker','vault',
             'kube-service','pod','virtual-db','firewall','dish','terminal', *cluster.kinds]
    cluster.pod_containers()
    atlas=Image.new("RGBA",(24,len(kinds)*24))
    for row,kind in enumerate(kinds):
        im=Image.new("RGBA",(136,132))
        m.draw=ImageDraw.Draw(im)
        m.origin_y,m.axis_x,m.axis_y=100,24/27,14/27
        m.base()
        if kind in cluster.kinds: cluster.chassis(kind)
        elif kind in ("chat","dish"): radio(kind)
        else: cabinet(kind)
        im.save(m.OUT/(kind+'.png'),optimize=True)
        icon=im.crop(im.getbbox())
        icon.thumbnail((23,23),Image.Resampling.NEAREST)
        atlas.paste(icon,((24-icon.width)//2,row*24+23-icon.height))
    atlas.save(m.OUT/'service-atlas.png',optimize=True)


if __name__=="__main__":
    render()
