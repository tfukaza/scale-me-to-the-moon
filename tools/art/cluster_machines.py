"""Orthographic chassis and Pod stamps for the Kubernetes bay."""
from PIL import Image, ImageDraw
import machines as m

kinds = ("node-mount", "node-server", "node-cloud")
pod_base = 14


def chassis(kind):
    m.box(-24, -24, 48, 48, 0, 3, m.TRIM)
    for u in (-20, 20):
        for v in (-20, 20):
            x, y = m.p(u, v, 3)
            m.draw.rectangle((x-1, y-1, x+1, y+1), fill=m.INK)
    if kind == "node-mount":
        return
    if kind == "node-server":
        m.box(-20, -20, 40, 40, 3, 10, m.STEEL)
        for z in (6, 10):
            m.line([(-16,20,z),(15,20,z)], m.INK, 2)
            m.line([(-15,20,z),(-12,20,z)], m.lamp(z), 2)
        for v in range(-14, 16, 4):
            m.line([(20,v,5),(20,v,10)], m.INK, 2)
    else:
        m.box(-18, -18, 36, 36, 3, 3, m.BLUE)
        m.box(-12, -12, 24, 24, 6, 4, ("#d2eded", "#91b8bd", "#668b9c"))
        m.box(-19, -19, 38, 38, 10, 3, ("#e1f4ef", "#adcacb", "#72959e"))
    trim = "#9cf1e4" if kind == "node-cloud" else "#acb8af"
    m.box(-21, -16, 42, 32, pod_base - 1, 1, (trim, m.INK, m.INK))
    m.poly([(-19,-14,pod_base), (19,-14,pod_base), (19,14,pod_base), (-19,14,pod_base)], m.INK)


def pod_container(name, phase, progress):
    image = Image.new("RGBA", (136, 132))
    m.draw = ImageDraw.Draw(image)
    m.origin_y, m.axis_x, m.axis_y = 100, 24/27, 14/27
    web = name == "web"
    starting = phase == "starting"
    palette = ("#82c5f8", "#488bb9", "#326f9a") if web else ("#c59eec", "#9675bf", "#725392")
    if starting:
        palette = ("#d2e6f4", "#89b0c9", "#648da3") if web else ("#e6daef", "#b8a2cb", "#917aa5")
    # Keep the chassis projection and stacking heights used by the floor renderer.
    base = pod_base
    top = base + (14 if starting else 16)
    m.box(-19, -14, 38, 28, base, top - base, palette)
    m.line([(-18, -13, top), (18, -13, top), (18, 13, top)], palette[1])
    for u in (-16, -13, 13, 16):
        m.line([(u, 14, base + 1), (u, 14, top - 1)], palette[2])
    for v in (-11, -7, -3, 1):
        m.line([(19, v, base + 1), (19, v, top - 1)], palette[1])

    # The side badge stays visible on every layer of a stack.
    badge = "#243949" if web else "#382b50"
    light = "#edf7ff" if web else "#fff0ff"
    m.face(-11, 14, base + 1, 22, top - base - 2, badge)
    m.poly([(-11,-8,top), (11,-8,top), (11,6,top), (-11,6,top)], badge)
    if web:
        m.face(-9, 14, base + 3, 18, 8, light)
        m.line([(-9, 14, base + 8), (9, 14, base + 8)], badge)
        m.line([(-6, 14, base + 5), (4, 14, base + 5)], palette[1])
        m.poly([(-9,-6,top), (9,-6,top), (9,4,top), (-9,4,top)], light)
        m.line([(-9, -3, top), (9, -3, top)], badge)
    else:
        m.poly([(-7, 14, base + 2), (-7, 14, top - 2),
                (8, 14, (base + top) / 2)], light)
        m.poly([(-7,-6,top), (-7,4,top), (8,-1,top)], light)

    if starting:
        m.line([(-14, 10, top), (14, 10, top)], badge, 3)
        m.line([(19, -10, base + 4), (19, 11, base + 4)], badge, 2)
        if progress:
            m.line([(-14, 10, top), (-14 + 28 * progress, 10, top)], "#ffd256", 2)
            m.line([(19, -10, base + 4), (19, -10 + 21 * progress, base + 4)], "#ffd256", 2)
    else:
        status = {"ready": "#a5f1bb", "failed": "#ff715e", "draining": "#ffc09b"}[phase]
        m.line([(-15, 12, top), (15, 12, top)], status)
        m.poly([(19, 3, base + 3), (19, 12, base + 3),
                (19, 12, top - 3), (19, 3, top - 3)], badge)
        if phase == "failed":
            m.line([(19, 5, base + 5), (19, 10, top - 5)], status, 2)
            m.line([(19, 5, top - 5), (19, 10, base + 5)], status, 2)
        else:
            m.line([(19, 5, base + 8), (19, 10, base + 8)], status, 2)
    return image.crop((36, 50, 100, 106))


def pod_containers():
    out = m.OUT / "pods"
    out.mkdir(exist_ok=True)
    for name in ("web", "render"):
        for phase in ("starting", "ready", "draining", "failed"):
            pod_container(name, phase, 0).save(out / f"{name}-{phase}.png")
        for step in range(1, 6):
            pod_container(name, "starting", step / 5).save(out / f"{name}-starting-{step}.png")


if __name__ == "__main__":
    pod_containers()
