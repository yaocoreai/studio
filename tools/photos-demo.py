"""Render three original silent clips into a new album. Requires Pillow and FFmpeg."""
import math, random, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw
from math import sin, cos, pi

def color(a,b,t):
    return tuple(round(x+(y-x)*t) for x,y in zip(a,b))

def render(path,w,h,kind):
    rng=random.Random(76)
    sky=Image.new('RGB',(w,h))
    draw=ImageDraw.Draw(sky)
    top,bottom=[((72,54,113),(255,182,112)),((9,17,54),(70,191,186)),((242,219,207),(253,239,211))][kind]
    for y in range(h):
        draw.line((0,y,w,y),color(top,bottom,min(1,y/(h*.65))))
    stars=[(rng.randrange(w),rng.randrange(int(.65*h)),rng.random()*6) for _ in range(130)]
    codec=['-c:v','libvpx','-b:v','1800k','-deadline','good','-cpu-used','4'] if kind==2 else ['-c:v','libx264','-preset','veryfast','-crf','19','-movflags','+faststart']
    command=['ffmpeg','-loglevel','error','-n','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-r','24','-i','-','-an',*codec,'-pix_fmt','yuv420p',str(path)]
    with subprocess.Popen(command,stdin=subprocess.PIPE) as proc:
        for frame in range(144):
            a=frame*pi/72
            img=sky.copy()
            d=ImageDraw.Draw(img)
            def orb(x,y,r,c):
                d.ellipse((x-r,y-r,x+r,y+r),fill=c)
            if kind==0:
                x=w*.63
                orb(x,h*.47+12*sin(a),h*.17,'#fff0b4')
                for j in range(3):
                    pts=[(i,h*(.51+.055*j+.08*sin(i*.006+j)+.025*cos(i*.014+j)+.01*sin(i*.028))) for i in range(0,w+5,4)]
                    d.polygon(pts+[(w,h),(0,h)],['#cb7273','#924e69','#54365d'][j])
                for y in range(int(.65*h),h):
                    u=(y/h-.65)/.35
                    d.line((0,y,w,y),color((241,137,104),(48,40,89),u))
                    if y%6<3:
                        p=x+sin(y*10+a*2)*55*u+16*cos(a+y)
                        r=90*(1-u)+27*sin(y*1.3+a)
                        d.line((p-r,y,p+r,y),'#ffd397')
                for j in range(5):
                    bx=((.12+.048*j+frame/144)*1.3%1.3-.15)*w
                    by=h*(.29+.04*cos(j*2)+.022*sin(a+j))
                    dy=9*sin(a*5+j)
                    d.line((bx-15,by-dy,bx,by+4,bx+15,by-dy),'#352947',3)
            elif kind==1:
                for x,y,p in stars:
                    orb(x,y,1.3+sin(a+p),'#dbfffa')
                orb(.62*w,.26*h,78,'#fff5cb')
                for j in range(4):
                    pts=[(x,h*(.54+.11*j+.088*sin(x*.008+j*2+.18*sin(a))+.024*cos(x*.017+j))) for x in range(0,w+4,3)]
                    d.polygon(pts+[(w,h),(0,h)],['#308892','#23617a','#183a56','#0e2039'][j])
                for j in range(38):
                    orb((j*73+25*cos(a+j))%w,h*(.65+.3*((j*17)%39)/39)+32*sin(a+j),3+2*cos(a+j),'#ffdf94')
            else:
                for ring in range(5,0,-1):
                    for j in range(12):
                        t=j*pi/6+a*(-1)**ring
                        r=ring*65+14*sin(a*3+ring)
                        orb(w/2+r*cos(t),h/2+r*sin(t),13+ring*4+5*cos(a*4+j),['#202d51','#f5944c','#047b80','#d54450','#655495'][ring-1])
                orb(w/2,h/2,32+10*sin(a*3),'#e5463e')
            proc.stdin.write(img.tobytes())
        proc.stdin.close()
        if proc.wait(): raise RuntimeError(path)

if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    for kind,(name,w,h) in enumerate([('Sunset Flight.mp4',1280,720),('Mountain Fireflies.mp4',720,1280),('Orbit.webm',800,800)]):
        if not (out/name).exists(): render(out/name,w,h,kind)
