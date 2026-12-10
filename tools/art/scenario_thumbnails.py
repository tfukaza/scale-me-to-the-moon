"""Build the scenario picker's pixel thumbnails from the installed catalog."""

import json
import re
import subprocess
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory

from PIL import Image, ImageColor, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'app/static/scenario-thumbnails'
SIZE = (96, 56)


def catalog():
    source = """
        import { recipes } from './app/src/lib/campaign/catalog';
        import { drills } from './app/src/lib/redundancy/scenarios';
        import { menuScenarios } from './app/src/lib/factory/scenario-menu';

        process.stdout.write(JSON.stringify([
            ...menuScenarios.map(({ id }) => ({ id, model: 'scenario' })),
            ...drills.map(({ id, faults }) => ({ id, model: 'failure', faults })),
            ...recipes.map(({ id, model }) => ({ id, model: typeof model === 'string' ? model : model.id })),
        ]));
    """
    version = json.loads((ROOT / 'app/package.json').read_text())['version']
    with TemporaryDirectory() as tmp:
        bundle = Path(tmp) / 'catalog.cjs'
        subprocess.run(
            [str(ROOT / 'app/node_modules/.bin/esbuild'), '--bundle', '--platform=node',
             '--log-level=error', f'--define:__RELEASE_VERSION__={json.dumps(version)}',
             f'--outfile={bundle}'],
            input=source, text=True, cwd=ROOT, check=True,
        )
        return json.loads(subprocess.check_output(['node', bundle], text=True))


# Each family uses a characteristic traffic path and palette.
FAMILIES = {
    'publishing': ('copper', 'branch', ('Users', 'Newspaper', 'Database')),
    'render': ('violet', 'fan', ('Film', 'Cpu', 'Play')),
    'queue': ('mint', 'lane', ('Boxes', 'Layers3', 'Cpu')),
    'scale': ('blue', 'fan', ('Activity', 'Server', 'Server')),
    'activity': ('mint', 'branch', ('Radio', 'Layers3', 'Database')),
    'cluster': ('blue', 'mirror', ('Server', 'Cpu', 'Server')),
    'backbone': ('blue', 'mirror', ('Radio', 'Route', 'Radio')),
    'objects': ('gold', 'branch', ('FileText', 'Boxes', 'Database')),
    'shards': ('mint', 'fan', ('Radio', 'GitBranch', 'Database')),
    'photo-wire': ('violet', 'branch', ('Video', 'Route', 'Boxes')),
    'access': ('mint', 'lane', ('Users', 'ShieldCheck', 'Database')),
    'field': ('gold', 'lane', ('Users', 'Database', 'Check')),
    'eviction': ('copper', 'lane', ('Newspaper', 'Layers3', 'Trash2')),
    'pool': ('mint', 'fan', ('FileText', 'Cable', 'Database')),
    'network': ('blue', 'fan', ('Radio', 'Route', 'Server')),
    'city': ('blue', 'branch', ('Users', 'Workflow', 'Server')),
    'links': ('mint', 'branch', ('Link2', 'GitBranch', 'Database')),
    'guestbook': ('copper', 'lane', ('Pencil', 'BookOpen', 'Server')),
    'edgeRouting': ('blue', 'fan', ('Radio', 'Route', 'Server')),
    'staticAssets': ('gold', 'fan', ('FileText', 'Layers3', 'Radio')),
    'httpIngress': ('green', 'lane', ('Radio', 'ShieldCheck', 'Server')),
    'reporting': ('mint', 'branch', ('Link2', 'Layers3', 'Database')),
    'loadBalancer': ('red', 'fan', ('Radio', 'Activity', 'Server')),
    'sharedCompute': ('violet', 'branch', ('Users', 'Cpu', 'Film')),
    'replication': ('blue', 'mirror', ('Database', 'ArrowRight', 'Database')),
    'privateRender': ('violet', 'lane', ('Film', 'Cpu', 'Boxes')),
    'burst': ('blue', 'lane', ('Radio', 'Cable', 'Server')),
    'gateway': ('green', 'fan', ('Radio', 'ShieldCheck', 'Server')),
    'telemetry': ('green', 'branch', ('Server', 'Activity', 'Radio')),
    'partitioning': ('mint', 'fan', ('Radio', 'GitBranch', 'Layers3')),
    'embeddedDatabase': ('copper', 'lane', ('BookOpen', 'Cpu', 'Database')),
    'databaseStack': ('copper', 'lane', ('Radio', 'Server', 'Database')),
    'blogSchema': ('copper', 'branch', ('Pencil', 'Newspaper', 'Database')),
    'growth': ('blue', 'fan', ('Users', 'Activity', 'Server')),
    'drain': ('green', 'mirror', ('Server', 'ArrowRight', 'Server')),
}

FEATURED = {
    'blog': ('copper', 'fan', ('Users', 'Newspaper', 'FileText')),
    'catalog': ('gold', 'branch', ('ShoppingBag', 'Boxes', 'Coins')),
    'video': ('violet', 'fan', ('Film', 'Cpu', 'Play')),
    'watch-party': ('violet', 'fan', ('Users', 'Radio', 'Video')),
    'transit-alerts': ('mint', 'branch', ('Users', 'Activity', 'Newspaper')),
    'market-day': ('mint', 'branch', ('Users', 'ShieldCheck', 'ShoppingBag')),
    'auction-night': ('gold', 'lane', ('Coins', 'Timer', 'Database')),
    'the-night-shift': ('blue', 'mirror', ('Users', 'ShieldCheck', 'Database')),
    'last-seat': ('gold', 'fan', ('Users', 'Timer', 'Check')),
    'chat-catch-up': ('violet', 'branch', ('Users', 'Radio', 'FileText')),
    'members-preview': ('violet', 'lane', ('Users', 'ShieldCheck', 'Film')),
    'checkout-retries': ('gold', 'branch', ('Wallet', 'RotateCcw', 'Database')),
    'relay': ('red', 'fan', ('Radio', 'Route', 'Server')),
    'archive': ('copper', 'mirror', ('BookOpen', 'Clock3', 'Database')),
    'link-exchange': ('mint', 'fan', ('Link2', 'GitBranch', 'Database')),
    'clickstream': ('mint', 'branch', ('Link2', 'Activity', 'Database')),
    'incidents': ('red', 'fan', ('Server', 'Activity', 'Radio')),
    'scaling': ('blue', 'fan', ('Activity', 'Workflow', 'Server')),
    'queues': ('mint', 'lane', ('Boxes', 'Layers3', 'Cpu')),
    'everything': ('gold', 'mirror', ('Server', 'Workflow', 'Database')),
}

# A scenario's distinguishing control gets its own symbol when the family alone is too broad.
FEATURES = {
    'Timer': 'expiry ttl timing closing deadline',
    'Clock3': 'lag retention',
    'Coins': 'budget reserved',
    'Check': 'ack receipt commit quorum check',
    'RotateCcw': 'replay recover recovery retries redrive restore retry reconnect',
    'X': 'failure loss lose outage failover dead',
    'Pin': 'location',
    'Search': 'search lookup index',
    'ShieldCheck': 'policy ownership firewall ingress',
    'GitBranch': 'routing offset offsets partition key keyed shards shard',
    'Cpu': 'worker workers cpu threads capacity',
    'Boxes': 'buffer queue spool',
    'Activity': 'telemetry autoscaling drain contention',
    'Layers3': 'cache eviction priority',
    'FileText': 'schema rename',
}

PALETTES = {
    'copper': ('#dd9f78', '#774b45', '#8bc4bd'),
    'mint': ('#8dd8c1', '#386861', '#e5ac73'),
    'violet': ('#ceb2df', '#584969', '#e1a780'),
    'gold': ('#f1cc88', '#796044', '#8fbccf'),
    'blue': ('#8ec7e5', '#3c637b', '#c6dca3'),
    'green': ('#bed78e', '#576c45', '#86bfd2'),
    'red': ('#f4aa91', '#7b504f', '#e7cf8d'),
}

PATHS = {
    'lane': ((16, 29), (47, 29), (78, 29)),
    'fan': ((17, 29), (45, 29), (77, 16), (77, 41)),
    'branch': ((16, 17), (48, 29), (79, 30), (16, 41)),
    'mirror': ((18, 32), (47, 21), (78, 32)),
}


def render_spec(entry):
    scenario_id = entry['id']
    model = entry['model']
    if scenario_id in FEATURED:
        return FEATURED[scenario_id]
    if model == 'failure':
        faults = entry['faults']
        endpoint = 'Database' if faults[0] == 'writer' else 'Radio' if faults[0] in ('site', 'ingress') else 'Server'
        center = 'Activity' if scenario_id == 'probe-timing' else 'Cpu' if scenario_id == 'survivor-capacity' else 'Route'
        return 'red', 'mirror' if 'site' in faults else 'fan', (endpoint, center, endpoint)

    palette, path, motifs = FAMILIES[model]
    words = set(re.findall(r'[a-z]+', scenario_id.lower()))
    feature = next((icon for icon, keys in FEATURES.items() if words.intersection(keys.split())), motifs[2])
    return palette, path, (motifs[0], motifs[1], feature)


def paint_glyph(draw, glyphs, icon, x, y, scale, color):
    for row, mask in enumerate(glyphs[icon]):
        for column in range(7):
            if mask & (64 >> column):
                u, v = x + column * scale, y + row * scale
                draw.rectangle((u, v, u + scale - 1, v + scale - 1), fill=color)


def paint_station(draw, glyphs, icon, point, body, glow, is_hero=False):
    x, y = point
    width, height = (13, 11) if is_hero else (9, 7)
    base = ((x - width, y - height), (x - width + 4, y - height - 3),
            (x + width - 4, y - height - 3), (x + width, y - height),
            (x + width, y + height), (x + width - 4, y + height + 3),
            (x - width + 4, y + height + 3), (x - width, y + height))
    draw.polygon([(px + 2, py + 3) for px, py in base], fill='#0b141d')
    draw.polygon(base, fill='#182736', outline=body)
    draw.line((x - width + 4, y - height - 3, x + width - 4, y - height - 3), fill=glow)
    draw.point((x - width + 2, y - 1), fill=glow)
    draw.point((x + width - 2, y + 1), fill=glow)
    scale = 2 if is_hero else 1
    paint_glyph(draw, glyphs, icon, x - (7 * scale) // 2, y - (7 * scale) // 2, scale, glow)


def paint(entry, glyphs):
    palette, path, icons = render_spec(entry)
    glow, body, secondary = PALETTES[palette]
    rng = Random(entry['id'])
    image = Image.new('RGB', SIZE, '#101d29')
    draw = ImageDraw.Draw(image)

    for y in range(SIZE[1]):
        draw.line((0, y, SIZE[0], y), fill=(15 + y // 8, 25 + y // 5, 38 + y // 7))
    for _ in range(19):
        draw.point((rng.randrange(2, 94), rng.randrange(2, 46)), fill=rng.choice(('#304653', '#49606b', '#637380')))
    moon_x, moon_y = rng.randrange(69, 87), rng.randrange(9, 17)
    draw.ellipse((moon_x - 10, moon_y - 10, moon_x + 10, moon_y + 10), fill='#263945')
    draw.arc((moon_x - 10, moon_y - 10, moon_x + 10, moon_y + 10), 174, 271, fill='#455968')
    draw.polygon(((0, 50), (47, 38), (95, 49), (95, 55), (0, 55)), fill='#233943')
    draw.line(((0, 50), (47, 38), (95, 49)), fill='#3d545e')
    for x in range(3, 94, 6):
        draw.line((x, 52, x + 2, 52), fill='#38505a')

    points = PATHS[path]
    center = points[1]
    for point in (points[0], *points[2:]):
        x, y = point
        elbow = (x + center[0]) // 2
        route = ((x, y), (elbow, y), (elbow, center[1]), center)
        draw.line(route, fill=body, width=3)
        draw.line(route, fill=secondary, width=1)
        draw.rectangle((elbow - 1, y - 1, elbow + 1, y + 1), fill=glow)

    paint_station(draw, glyphs, icons[0], points[0], body, secondary)
    paint_station(draw, glyphs, icons[2], points[2], body, secondary)
    if len(points) == 4:
        spare = 'X' if entry['model'] == 'failure' or entry['id'] == 'relay' else icons[0 if path == 'branch' else 2]
        paint_station(draw, glyphs, spare, points[3], body, glow)
    paint_station(draw, glyphs, icons[1], center, body, glow, is_hero=True)

    # Small signal marks on the deck follow the scenario seed, keeping related scenes distinguishable.
    footer = ImageColor.getrgb(secondary)
    for x in rng.sample(range(6, 90, 5), 4):
        draw.line((x, 52, x + 1, 52), fill=footer)
    return image


def paint_workshop():
    """A mortarboard sprite lit against the lunar floor."""
    image = Image.new('RGB', (192, 112))
    draw = ImageDraw.Draw(image)
    for y in range(112):
        draw.line((0, y, 191, y), fill=(15 + y // 16, 25 + y // 10, 38 + y // 14))
    rng = Random('workshop-cap')
    for _ in range(36):
        draw.point((rng.randrange(192), rng.randrange(85)), fill=rng.choice(('#304653', '#49606b', '#637380')))
    draw.ellipse((146, 8, 177, 39), fill='#263945')
    draw.arc((146, 8, 177, 39), 174, 271, fill='#455968', width=2)
    floor = [(0, 101), (98, 78), (191, 99)]
    draw.polygon(floor + [(191, 111), (0, 111)], fill='#233943')
    draw.line(floor, fill='#3d545e', width=2)
    for x in range(7, 191, 10):
        draw.line((x, 105, x + 4, 105), fill='#38505a')
    draw.ellipse((49, 78, 147, 98), fill='#101d29')
    draw.polygon([(58, 43), (133, 43), (133, 73), (123, 83), (95, 92),
                  (68, 82), (58, 73)], fill='#39485d', outline='#0b141d', width=3)
    draw.polygon([(95, 54), (131, 48), (131, 73), (122, 81), (95, 89)], fill='#273445')
    draw.line((61, 72, 69, 79, 95, 88), fill='#637786', width=2)
    draw.polygon([(28, 44), (94, 17), (162, 43), (162, 49), (96, 77), (28, 50)],
                 fill='#1b2937', outline='#0b141d', width=3)
    draw.polygon([(31, 44), (94, 18), (158, 43), (96, 71)], fill='#536679')
    draw.polygon([(94, 18), (158, 43), (96, 71), (96, 46)], fill='#42546a')
    draw.line((32, 43, 94, 18, 157, 42), fill='#92a9b1', width=2)
    draw.line((95, 42, 133, 53, 141, 58, 141, 77), fill='#a8694d', width=6)
    draw.line((95, 41, 134, 52, 141, 57, 141, 77), fill='#e9bc7d', width=3)
    draw.polygon([(139, 73), (145, 73), (149, 87), (145, 92), (137, 90)],
                 fill='#dd9f78', outline='#774b45', width=2)
    draw.line((142, 76, 142, 89), fill='#f1cb91', width=2)
    draw.ellipse((90, 37, 101, 44), fill='#e9bc7d', outline='#a8694d')
    return image


def main():
    source = ROOT / 'app/src/lib/factory/pixel-glyphs.ts'
    glyphs = {name: [int(n.strip()) for n in values.split(',')]
              for name, values in re.findall(r'^\s*(\w+): \[([\d, ]+)\]', source.read_text(), re.M)}
    entries = catalog()
    ids = {entry['id'] for entry in entries}
    if len(ids) != len(entries) or not all(re.fullmatch(r'[a-zA-Z0-9-]+', name) for name in ids):
        raise ValueError('Thumbnail IDs must be unique and safe as filenames.')
    OUT.mkdir(exist_ok=True)
    for entry in entries:
        paint(entry, glyphs).save(OUT / (entry['id'] + '.png'), optimize=True)
    paint_workshop().save(OUT / 'workshop-cap.png', optimize=True)
    print(f'Rendered {len(entries) + 1} thumbnails in {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
