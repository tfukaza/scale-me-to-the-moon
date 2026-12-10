"""Compose the title illustration from the playable factory's machine sprites."""
from pathlib import Path
from orbital import render as render_orbital
from PIL import Image, ImageDraw
from deck import deck
from earth_fiber import sprites as fiber_sprites, ANCHOR, TAIL_LEFT

out = Path(__file__).resolve().parents[2] / 'app/static'
render_orbital()
im = Image.new('RGBA', (760, 520))
draw = ImageDraw.Draw(im)
def pos(x,y,z=0):
    return round(376+(x-y)*.87),round(135+(x+y)*.5-z)
def face(points,col,edge=None):
    draw.polygon([pos(*p) for p in points], fill=col, outline=edge)
def line(points,col,width=1):
    draw.line([pos(*p) for p in points],fill=col,width=width)
def block(x,y,w,d,z,h,top,left,right):
    face([(x,y+d,z),(x+w,y+d,z),(x+w,y+d,z+h),(x,y+d,z+h)],left)
    face([(x+w,y,z),(x+w,y+d,z),(x+w,y+d,z+h),(x+w,y,z+h)],right)
    face([(x,y,z+h),(x+w,y,z+h),(x+w,y+d,z+h),(x,y+d,z+h)],top,'#303e40')

# Suspended service deck, with utility bays and lit access slots around its rim.
block(-20,-24,396,332,-28,28,'#4a5957','#384749','#2f3c40')
for n in range(16):
    u=-15+n*24
    line([(u,308,-26),(u,308,-3)],'#53615c')
    line([(u+5,308,-11),(u+13,308,-11)],'#dfa364',2)
for n in range(13):
    v=-19+n*25
    line([(376,v,-26),(376,v,-3)],'#50605e')
    line([(376,v+4,-11),(376,v+12,-11)],'#85978a',2)
im.alpha_composite(deck(im.size, lambda x,y: pos(x,y,1), (-20,-24,376,308), 24))
for v in (8,278):
    for u in range(3,347,16):
        line([(u,v,2),(u+8,v,2)],'#ceae76',2)
nodes = [(-20,142,'client'),(120,188,'balance'),(225,244,'app'),(230,103,'app'),
         (313,168,'primary'),(311,45,'cache')]
for a,b in ((0,1),(1,2),(1,3),(2,4),(3,4),(3,5)):
    x,y,_=nodes[a]; u,v,_=nodes[b]; mid=(u+x)/2
    path=[(x,y,3),(mid,y,3),(mid,v,3),(u,v,3)]
    for color,width in [('#303c3c',6),('#82908a',4),('#354949',2)]: line(path,color,width)
    line([(mid,(v+y)/2,3),(mid,(v+y)/2+5,3)],'#ffd799',2)
def panels(u,v):
    for j in range(2):
        for i in range(3):
            x,y=u+i*24,v+j*21
            block(x+8,y+6,3,3,1,10,'#80908c','#425153','#374346')
            block(x,y,22,19,11,2,'#526e7a','#95aaa4','#394b53')
            for k in (6,12,18): line([(x+k,y,13),(x+k,y+19,13)],'#789390')
panels(6,27)
for x,y,k in sorted(nodes,key=lambda n:n[0]+n[1]):
    img=Image.open(out/'machines'/f'{k}.png')
    px,py=pos(x,y,3)
    im.alpha_composite(img,(px-68,py-100))
# Compose the title with the very same orthographic bend and repeat as the map.
bounds = im.getbbox()
head, drop = fiber_sprites()
px, py = pos(-20,142,3)
x, y = px-ANCHOR[0], py-ANCHOR[1]
back = Image.new('RGBA', (im.width, bounds[3]+drop.height))
back.alpha_composite(head,(x,y))
for top in range(y+head.height, back.height, drop.height):
    back.alpha_composite(drop,(x+TAIL_LEFT,top))
back.alpha_composite(im)
station = back.crop(bounds)
tail = back.crop((bounds[0],bounds[3],bounds[2],bounds[3]+drop.height))
for image, name, small in [(station,'factory-floor','station-small'), (tail,'fiber-tail','fiber-tail-small')]:
    image.save(out/(name+'.png'), optimize=True)
    image.resize((image.width//2,image.height//2), Image.Resampling.NEAREST).save(out/(small+'.png'), optimize=True)
