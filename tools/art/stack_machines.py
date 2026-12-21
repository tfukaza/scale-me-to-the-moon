"""Bake the Trigger, Cron and Pgpool sheets at the same projection and mounting point as the machine sheets
`lunar/bake-release.mjs` renders, with the same 16 poses to a loop.

Writes those three, or only the families named on the command line: `python3 stack_machines.py trigger cron`.
The other families listed here are baked by `lunar/bake-release.mjs`."""
import math
import sys
from PIL import Image, ImageDraw
import machines as m

OUT = m.OUT / "stack"
SEA = ("#b1dad7", "#518c9a", "#34586f")
BLUE = ("#9ac7e1", "#5688b2", "#365576")
RED = ("#f7a389", "#c35c50", "#873a40")
JADE = ("#acdc99", "#629b71", "#39685c")
GOLD = ("#f6d599", "#c39556", "#81664c")
CREAM = "#f3e7c5"
# Asset order matches the rows of the compact build-menu atlas.
FAMILIES = [
    ("nodejs", 13, 4), ("redis", 13, 4), ("postgresql", 14, 4),
    ("postgresql-replica", 14, 4), ("nginx", 13, 4), ("kafka", 0, 1), ("cassandra", 0, 1),
    ("mongodb", 0, 1), ("sqlite", 0, 1), ("rabbitmq", 0, 1), ("s3", 0, 1),
    ("elasticsearch", 0, 1), ("clickhouse", 0, 1), ("ffmpeg", 0, 1),
    ("pgbouncer", 0, 1), ("otel", 0, 1), ("dynamodb", 0, 1),
    ("frr", 13, 4), ("cloudflare", 0, 1), ("nftables", 0, 1),
    ("mysql", 14, 4), ("celery", 0, 1), ("envoy", 0, 1), ("blender", 0, 1),
    ("trigger", 0, 1), ("cron", 0, 1), ("pgpool", 0, 1),
]


def pixel_panel(points, fill, edge=m.INK):
    m.draw.polygon(points, fill, outline=edge)


def postgres(top, replica):
    # Cast elephant head above the disk pack. The standby carries a receiving dish.
    x, y = m.p(0, 0, top + 6)
    pal = SEA if replica else BLUE
    for side in (-1, 1):
        ear = [(x+side*a, y+b) for a, b in [(3,-7),(10,-12),(18,-9),(18,0),(14,7),(7,5)]]
        pixel_panel(ear, pal[1])
    pixel_panel([(x-9,y-6),(x-5,y-11),(x+6,y-11),(x+11,y-4),
                 (x+8,y+5),(x+6,y+7),(x-5,y+7),(x-9,y+3)], pal[0])
    bend = [0,1,2,3,2,1][m.step] if m.mode == "active" else 0
    trunk = [(x+1,y+2),(x+1,y+11),(x+5,y+14),(x+10+bend,y+13),(x+12+bend,y+8)]
    m.draw.line(trunk, m.INK, width=6)
    m.draw.line(trunk, pal[1], width=3)
    for dx in (-5, 5):
        m.draw.rectangle((x+dx-1,y-3,x+dx+1,y-1), fill=m.INK)
    if replica:
        m.line([(10,-18,top),(10,-18,top+24)], m.INK, 4)
        dx, dy = m.p(10,-18,top+21)
        pixel_panel([(dx-11,dy-2),(dx+9,dy-12),(dx+8,dy-3),(dx+3,dy+3),(dx-4,dy+4)], CREAM)
        m.draw.line([(dx,dy),(dx-4,dy-9)],m.INK,2)
        if m.mode == "active":
            radius = 4 + m.step
            m.draw.arc((dx-radius, dy-12-radius, dx+radius, dy-12+radius), 140, 210, CREAM, 2)
        m.draw.point((dx+1,dy-6), m.lamp(0))


def lid(art, top):
    x, y = m.p(0, 0, top)
    phase = m.step if m.mode else 0
    if art.startswith("postgresql"):
        postgres(top, art.endswith("replica"))
    elif art == "redis":
        # Keys travel across the top slab as the cache serves lookups.
        for i, (u,v) in enumerate([(-11,-6),(3,-7),(-2,7)]):
            shade = CREAM if i == (phase // 2) else RED[1]
            m.poly([(u-4,v,top),(u,v-5,top),(u+4,v,top),(u,v+5,top)], shade)
        m.line([(6,6,top),(15,6,top)], CREAM, 2)
        m.face(-16 + 5*phase,19,top-2,5,2,m.lamp(0))
    elif art == "nodejs":
        # An upright hexagonal event loop with a travelling packet.
        ring = [(x-17,y-18),(x,y-27),(x+17,y-18),(x+17,y-3),(x,y+6),(x-17,y-3)]
        pixel_panel(ring, JADE[0])
        pixel_panel([(x+(a-x)*0.66,y-10+(b-y+10)*0.65) for a,b in ring], m.STEEL[2])
        m.draw.line([(x-7,y-6),(x-7,y-15),(x+6,y-6),(x+6,y-15)], CREAM, 2)
        a,b = ring[phase]
        m.draw.rectangle((a-2,b-2,a+2,b+2), fill=m.lamp(0), outline=m.INK)
    elif art == "nginx":
        # One input branches into two illuminated output horns.
        for side in (-1, 1):
            points = [(0,13,top),(0,2,top+4),(side*14,-6,top+11),(side*14,-10,top+17)]
            m.line(points, m.INK, 8)
            m.line(points, JADE[0], 5)
            m.cyl(side*14,-10,top+16,5,4,JADE)
            m.cyl(side*14,-10,top+20,3,1,(CREAM if phase//3 == (side+1)//2 else JADE[2],)*3)
    elif art == "kafka":
        # Threaded tape reels trace the append-only log.
        centers = [(x-14,y-13),(x+14,y-13)]
        m.draw.line([(x-14,y-23),(x+14,y-23),(x+19,y-4),(x-17,y-4)], GOLD[0], 3)
        for cx,cy in centers:
            m.draw.ellipse((cx-12,cy-12,cx+12,cy+12), GOLD[0], outline=m.INK)
            m.draw.ellipse((cx-9,cy-9,cx+9,cy+9), GOLD[1], outline=m.INK)
            for i in range(3):
                angle = 2*math.pi*i/3 + phase*math.pi/9
                px,py = round(cx+6*math.cos(angle)), round(cy+6*math.sin(angle))
                m.draw.rectangle((px-2,py-2,px+1,py+1), fill=m.STEEL[2])
            m.draw.point((cx,cy), CREAM)
    elif art == "cassandra":
        # A wide-column reader sweeps its lens along the row.
        eye = [(x-24,y-9),(x-11,y-19),(x+3,y-22),(x+15,y-18),(x+24,y-11),
               (x+14,y-4),(x+1,y),(x-12,y-1)]
        pixel_panel(eye, SEA[0])
        cx,cy = x+[-5,-2,2,5,2,-2][phase], y-11
        m.draw.ellipse((cx-8,cy-8,cx+8,cy+8), fill=SEA[1], outline=m.INK)
        m.draw.ellipse((cx-4,cy-4,cx+4,cy+4), fill=m.INK)
        m.draw.rectangle((cx-2,cy-4,cx,cy-2), fill=CREAM)

    elif art == "rabbitmq":
        # Twin orange intake chutes and an envelope moving down the longer ear.
        for u,h in [(-13,29),(5,21)]:
            m.box(u,-7,9,9,top,h,m.ORANGE)
            m.face(u+2,2,top+3,5,h-6,RED[2])
        m.face(-11,2,top+23-3*phase,5,3,CREAM)
    elif art == "mongodb":
        sway = [-2,-1,0,1,2,0][phase]
        pixel_panel([(x,y+2),(x-12,y-11),(x-13,y-22),(x+sway,y-40),
                     (x+12,y-24),(x+12,y-12),(x+4,y)], JADE[0])
        m.draw.line([(x,y+6),(x+1,y-14),(x+sway,y-34)], JADE[2], 3)
        m.draw.line([(x+1,y-12),(x+8,y-21)],JADE[1],2)
    elif art == "sqlite":
        # A single file and a feather nib writing across the open page.
        m.box(-18,-13,36,26,top,4,("white","#c4c8b8","#7e8d90"))
        for j in range(3): m.line([(-12,-7+j*5,top+5),(1,-7+j*5,top+5)],BLUE[1])
        u = x+phase-3
        pixel_panel([(u-3,y+1),(u+4,y-20),(u+19,y-33),(u+15,y-17),(u+6,y-8)], BLUE[0])
        m.draw.line([(u-5,y+5),(u+13,y-22)], BLUE[2],2)
    elif art == "s3":
        # Cargo passes over the open rim of a steel storage bucket.
        m.cyl(0,0,top,14,5,m.GREEN)
        m.cyl(0,0,top+5,18,13,m.GREEN)
        m.cyl(0,0,top+18,21,4,m.GREEN)
        m.cyl(0,0,top+22,16,1,m.STEEL)
        m.box(-5,-4,11,8,top+23+(5-phase)*2,7,GOLD)
    elif art == "elasticsearch":
        # The search head sweeps three index shelves.
        for j,pal in enumerate([BLUE,GOLD,SEA]):
            m.box(-19,-10,39,20,top+7*j,5,pal)
        pivot = x-12 + 4*phase
        m.draw.ellipse((pivot-7,y-24,pivot+7,y-10),fill=m.STEEL[2],outline=CREAM,width=2)
        m.draw.line([(pivot+5,y-11),(pivot+11,y-5)],CREAM,3)
    elif art == "clickhouse":
        for j in range(5):
            h = [16,26,31,22,12][j]
            m.box(-18+8*j,-3,5,7,top,h,GOLD)
            m.face(-18+8*j,4,top+2+(phase+j)%5*2,5,2,CREAM)
    elif art == "ffmpeg":
        # The encoder advances film through a sprocket and a gate.
        m.box(-18,-8,36,12,top,19,JADE)
        for j in range(5):
            m.face(-16+j*7,4,top+3,5,12,JADE[2] if (phase+j)%3 else CREAM)
        for j in range(7):
            m.face(-17+j*5,4,top+16,2,2,CREAM)
        m.fan(0,-3,top+20,8)
    elif art == "pgbouncer":
        # A shared manifold admits connections through three sockets.
        for j in range(3):
            u = -14+j*14
            m.cyl(u,0,top,6,13,m.TRIM)
            m.cyl(u,0,top+13,5,2,(CREAM if j==phase//2 else BLUE[2],)*3)
        m.line([(-14,5,top+5),(14,5,top+5)], BLUE[0],3)
    elif art == "otel":
        # Three telemetry feeds converge on a beacon.
        for u,v in [(-15,-8),(14,-8),(0,16)]:
            m.line([(u,v,top),(0,0,top+9)],GOLD[0],3)
        m.box(-3,-3,6,6,top,25,BLUE)
        m.cyl(0,0,top+25,4,3,(m.lamp(0),)*3)
    elif art == "dynamodb":
        # Partition towers sit at different depths around one keyed inlet.
        for j,(u,v,h) in enumerate([(-11,-11,28),(10,-9,21),(-1,11,15)]):
            m.box(u-6,v-5,12,10,top,h,m.PURPLE)
            for lane in range(3):
                m.face(u-4,v+5,top+3+4*lane,8,2,CREAM if (phase+j)%3==lane else m.PURPLE[2])

    elif art == "frr":
        # Four directional ports fan out from a router's compass rose.
        for j,(du,dv) in enumerate([(-1,0),(0,-1),(1,0),(0,1)]):
            tip = (du*20,dv*20,top+2)
            m.line([(du*4,dv*4,top+2),tip], BLUE[0],3)
            m.poly([tip,(du*12+dv*4,dv*12-du*4,top+2),(du*12-dv*4,dv*12+du*4,top+2)],
                   CREAM if j == phase%4 else BLUE[1])
        m.cyl(0,0,top+2,5,3,BLUE)
    elif art == "cloudflare":
        # An edge cache lights a passing request under its cloud radome.
        for dx,dy,r in [(-13,-10,10),(0,-16,15),(15,-9,9)]:
            m.draw.ellipse((x+dx-r,y+dy-r,x+dx+r,y+dy+r),fill=m.ORANGE[0])
        m.draw.rectangle((x-22,y-9,x+23,y-1),fill=m.ORANGE[0])
        m.draw.line([(x-19,y-6),(x-11+5*phase,y-6)],CREAM,2)
    elif art == "nftables":
        # Packets cross a gated opening in a brick filter.
        for j in range(3):
            for k in range(3):
                if j != 1 or k == 2:
                    m.box(-19+j*13,-4,12,8,top+k*7,7,RED)
        m.box(-2,8-phase*3,4,4,top+3,4,JADE)

    elif art == "mysql":
        # A dolphin breaches the disk pack in a six-pose arc.
        lift = [0,2,4,5,3,1][phase]
        y -= lift
        points = [(-23,-2),(-15,-8),(-8,-17),(0,-21),(-2,-27),(6,-24),
                  (10,-21),(17,-19),(21,-15),(27,-14),(26,-11),(19,-11),
                  (10,-12),(6,-7),(4,-10),(-7,-8),(-16,-2),(-20,1),(-25,3)]
        pixel_panel([(x+a,y+b) for a,b in points], BLUE[0])
        m.draw.point((x+17,y-16), m.INK)
    elif art == "celery":
        # Three worker lanes draw jobs off a common belt.
        for j in range(3):
            u = -13+j*12
            m.box(u,-7,6,10,top,16+4*j,JADE)
            m.box(u-2,-7,10,9,top+16+4*j,5,JADE)
        m.box(-18,7,36,8,top,3,m.TRIM)
        m.box(-16+5*phase,8,4,6,top+3,4,GOLD)
    elif art == "envoy":
        # Two proxy fins pass a packet across the central gate.
        for dx,dy in [(-14,3),(6,-5)]:
            pixel_panel([(x+dx-7,y+dy-21),(x+dx,y+dy-25),(x+dx+12,y+dy-13),
                         (x+dx,y+dy),(x+dx-6,y+dy-3),(x+dx+3,y+dy-13)],m.PURPLE[0])
        m.box(-14+phase*5,5,4,4,top+1,3,GOLD)
    elif art == "blender":
        # A render node: a lit sphere in an orbit ring above a frame that fills bucket by bucket.
        m.box(-18,-8,36,12,top,10,m.STEEL)
        for j in range(6):
            m.face(-16+j*6,4,top+3,5,5,m.ORANGE[0] if j <= phase else m.STEEL[2])
        cx, cy = m.p(0,-2,top+26)
        m.draw.ellipse((cx-17,cy-7,cx+17,cy+7),outline=m.ORANGE[0],width=3)
        m.draw.ellipse((cx-8,cy-8,cx+8,cy+8),fill=BLUE[1],outline=m.INK)
        m.draw.ellipse((cx-5,cy-6,cx,cy-1),fill=BLUE[0])
        m.draw.arc((cx-17,cy-7,cx+17,cy+7),200,340,m.ORANGE[0],3)
    elif art == "trigger":
        # A relay: a change arriving on the event line pulls the armature onto the contact, and the contact
        # lamp flashes as the statement goes out.
        m.box(-16,-12,20,24,top,6,RED)
        m.cyl(-6,0,top+6,6,12,m.STEEL)
        m.cyl(-6,0,top+18,6,2,(CREAM,)*3)
        pull = round(keyed([0,3,5,5,3,1])) if m.mode else 0
        m.box(10,-3,6,6,top,16,m.TRIM)
        arm = [(-12,0,top+24),(-6,0,top+25-pull),(14,0,top+24-pull)]
        m.line(arm, m.INK, 4)
        m.line(arm, CREAM, 2)
        lit = bool(m.mode) and pull >= 3
        m.cyl(13,0,top+16,3,2,(m.lamp(0) if lit else RED[2],)*3)
        m.face(-14,12,top+2,6,2,m.lamp(1))
    elif art == "pgpool":
        # A data router: one query inlet and a diverter flap that swings each query to one of two outlet pipes.
        m.cyl(0,10,top,5,12,m.TRIM)
        for side in (-1, 1):
            pipe = [(0,2,top+12),(side*14,-6,top+12),(side*14,-12,top+12)]
            m.line(pipe, m.INK, 7)
            m.line(pipe, BLUE[0], 4)
            m.cyl(side*14,-12,top+6,5,7,BLUE)
        swing = round(9*keyed([-1,-1,0,1,1,0])) if m.mode else -9
        m.line([(0,2,top+14),(swing,-4,top+18)], m.INK, 4)
        m.line([(0,2,top+14),(swing,-4,top+18)], CREAM, 2)
        m.cyl(0,2,top+13,3,3,(m.lamp(0),)*3)
    elif art == "cron":
        # A cream clock dial on a brass case: its hand sweeps round, and the bell lamp rings when it comes up on the hour.
        m.box(-12,-6,24,12,top,4,GOLD)
        m.box(-3,-2,6,4,top+4,6,GOLD)
        cx, cy = m.p(0,0,top+26)
        m.draw.ellipse((cx-15,cy-15,cx+15,cy+15), fill=GOLD[1], outline=m.INK)
        m.draw.ellipse((cx-12,cy-12,cx+12,cy+12), fill=CREAM, outline=m.INK)
        for i in range(12):
            angle = math.pi*i/6
            m.draw.point((round(cx+10*math.sin(angle)), round(cy-10*math.cos(angle))), m.INK)
        angle = math.pi*beat/3 if m.mode else 0
        m.draw.line([(cx,cy),(round(cx+9*math.sin(angle)),round(cy-9*math.cos(angle)))], m.INK, 2)
        m.draw.line([(cx,cy),(cx,cy-6)], RED[2], 2)
        bell = m.lamp(0) if m.mode != "active" or beat < 1 else GOLD[2]
        m.draw.ellipse((cx-4,cy-21,cx+4,cy-15), fill=bell, outline=m.INK)


def pose(art, tier, pitch):
    rise = (tier-1)*pitch
    im = Image.new("RGBA", (136,132+rise))
    m.origin_y, m.axis_x, m.axis_y = 100+rise, 24/27, 14/27
    m.draw = ImageDraw.Draw(im)
    m.base()
    for i in range(tier):
        z = 7 + i*pitch
        if art == "redis":
            for layer in range(3):
                # Overhanging red memory wafers with dark air gaps.
                m.box(-18,-17,36,34,z+4*layer,2,m.STEEL)
                m.box(-21,-19,42,38,z+4*layer+2,2,RED)
        elif art.startswith("postgresql") or art == "mysql":
            pal = SEA if art.endswith("replica") else GOLD if art == "mysql" else BLUE
            m.cyl(0,0,z,23,4,m.STEEL)
            m.cyl(0,0,z+4,23,10,pal)
            m.face(-2,22,z+7,6,2,m.lamp(i))
        else:
            pal = {"nodejs":JADE, "nginx":m.STEEL, "kafka":GOLD, "cassandra":SEA, "trigger":RED, "cron":GOLD, "pgpool":BLUE}.get(art, m.STEEL)
            m.box(-21,-17,42,34,z,12,pal)
            m.face(-17,17,z+3,31,6,m.STEEL[2])
            for j in range(5):
                m.face(-14+6*j,17,z+5,3,2,m.lamp(j))
    lid(art, 7+rise+(14 if art.startswith("postgresql") or art == "mysql" else 12))
    return im


# Poses in a work or overload loop: one to a frame of the floor's 30 fps clock (`machineLoop` in the app's
# `floor/animation/clip.ts`). A machine is keyed on six beats; `beat` is how far through them a pose is.
LOOP = 16
beat = 0.0


def keyed(keys):
    """The value between the keys of the six beats at `beat`."""
    at = int(beat)
    return keys[at] + (keys[(at+1) % len(keys)] - keys[at]) * (beat - at)


def build(only=()):
    """The floor loads only the animated sheets: a row each for the machine at rest, at work and overloaded."""
    global beat
    (OUT / "motion").mkdir(parents=True, exist_ok=True)
    for art,pitch,count in FAMILIES:
        if art not in (only or {"trigger", "cron", "pgpool"}):
            continue
        for tier in range(1,count+1):
            name = art + (f"-{tier}" if tier>1 else "") + ".png"
            m.mode, m.step, beat = None, 0, 0.0
            w,h = pose(art,tier,pitch).size
            sheet = Image.new("RGBA",(w*LOOP,h*3))
            for state,m.mode in enumerate(("idle","active","overloaded")):
                for k in range(LOOP if state else 1):
                    # Lamps and the older keyed parts change on the beat. The moving parts follow it between beats.
                    beat = k*6/LOOP
                    m.step = int(beat)
                    sheet.paste(pose(art,tier,pitch), (k*w,state*h))
            sheet.save(OUT/"motion"/name, optimize=True)


if __name__ == "__main__":
    build(set(sys.argv[1:]))
