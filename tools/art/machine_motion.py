"""Bake idle, active and overloaded poses from the original isometric artwork."""
from PIL import Image, ImageDraw
import machines as m
import service_machines as service

def build():
    output = m.OUT / "motion"
    output.mkdir(exist_ok=True)
    for path in sorted(m.OUT.glob("*.png")):
        name = path.stem
        kind, _, tier = name.rpartition("-")
        if not tier.isdigit():
            kind, tier = name, 1
        if name in {"overload", "mark"} or name.startswith("footprint-") or name.endswith("-atlas"):
            continue
        with Image.open(path) as base:
            w,h = base.size
        sheet = Image.new("RGBA",(w*6,h*3))
        for row,m.mode in enumerate(("idle","active","overloaded")):
            for m.step in range(6):
                if kind in ("client","balance","app","primary","replica","cache","router"):
                    pose = m.render(kind,int(tier))
                else:
                    pose = Image.new("RGBA",(w,h))
                    m.draw = ImageDraw.Draw(pose)
                    m.origin_y,m.axis_x,m.axis_y = 100,24/27,14/27
                    m.base()
                    if kind in service.cluster.kinds: service.cluster.chassis(kind)
                    elif kind in ("chat","dish"): service.radio(kind)
                    else: service.cabinet(kind)
                sheet.paste(pose,(w*m.step,h*row))
        sheet.save(output/path.name,optimize=True)
    m.mode = None

if __name__ == "__main__":
    build()
