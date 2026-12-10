"""Paint the six 16px control glyphs used alongside the machine sprites."""
from pathlib import Path
from PIL import Image, ImageDraw

atlas = Image.new('RGBA', (6 * 16, 16))
ink, cream, brass, grey = '#172126', '#f3e7c7', '#e9af73', '#a2ada0'
def glyph():
    tile = Image.new('RGBA', (16, 16))
    return tile, ImageDraw.Draw(tile)
def save(slot, tile):
    atlas.paste(tile, (16 * slot, 0))

tile, d = glyph()
d.polygon([(2,1),(2,13),(5,10),(8,15),(10,14),(8,9),(14,9)], fill=cream, outline=ink)
d.line([(3,10),(3,3),(10,8)], fill='#fff9dc')
save(0, tile)

tile, d = glyph()
d.line([(4,6),(3,8),(3,12),(5,14),(9,14),(11,12),(11,10)], fill=ink, width=3)
d.line([(4,6),(3,9),(3,12),(5,14),(9,14),(11,12),(11,10)], fill='#a7c3aa', width=1)
for x,y in ((2,1),(9,5)):
    d.rectangle((x,y+1,x+5,y+6), fill=brass, outline=ink)
    d.rectangle((x+1,y,x+4,y+2), fill=cream)
    d.point((x+2,y),fill=grey)
save(1, tile)

tile,d = glyph()
d.polygon([(2,8),(4,9),(4,3),(6,3),(6,1),(8,1),(8,2),(10,2),(10,4),(13,4),(13,10),(11,13),(11,15),(5,15),(5,13),(1,9)], fill='#d8c9a9', outline=ink)
d.line((6,4,6,7),fill=grey)
d.line((9,4,9,7),fill=grey)
d.line((6,13,11,13),fill=brass)
save(2,tile)

tile,d = glyph()
d.rectangle((2,2,13,14), fill=ink)
d.rectangle((3,2,12,12), fill='#ccd0b3')
d.rectangle((5,1,10,3), fill=brass)
for y in (5,8,10): d.line((5,y,10 if y!=10 else 8,y), fill='#647774')
save(3,tile)

tile,d = glyph()
d.polygon([(0,6),(6,1),(6,4),(11,4),(14,7),(14,11),(11,14),(7,14),(7,11),(10,11),(11,10),(11,8),(10,7),(6,7),(6,10)], fill=brass, outline=ink)
d.line((6,5,10,5),fill=cream)
save(4,tile)

tile,d = glyph()
d.rectangle((1,2,14,12),fill='#9faea0',outline=ink)
d.rectangle((3,4,12,10),fill='#293d3c')
d.line([(3,8),(5,8),(7,5),(9,9),(10,7),(12,7)],fill='#a9d9ac')
d.rectangle((6,13,9,13),fill=grey)
d.line((4,14,11,14),fill=grey)
save(5,tile)
atlas.save(Path(__file__).resolve().parents[2]/'app/static/toolbelt.png')
