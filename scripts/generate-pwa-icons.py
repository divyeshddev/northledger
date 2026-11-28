from PIL import Image, ImageDraw
BG=(10,18,28); INK=(247,243,234)
def make(size, scale):
    S=size*4; im=Image.new('RGB',(S,S),BG); d=ImageDraw.Draw(im)
    # mark lives in a 24-unit box; 'scale' = fraction of canvas it occupies
    box=S*scale; ox=(S-box)/2; u=box/24
    def P(x,y): return (ox+x*u, ox+y*u)
    w=int(1.5*u*1.15)
    d.line([P(5,14),P(12,4),P(19,14)],fill=INK,width=w,joint='curve')
    d.line([P(4,19.5),P(20,19.5)],fill=INK,width=w)
    mid=tuple(int(BG[i]+(INK[i]-BG[i])*0.45) for i in range(3))
    d.line([P(4,16.75),P(20,16.75)],fill=mid,width=w)
    return im.resize((size,size),Image.LANCZOS)
make(192,0.62).save('public/icons/icon-192.png')
make(512,0.62).save('public/icons/icon-512.png')
make(512,0.46).save('public/icons/icon-maskable-512.png')   # inside the 80% safe zone
make(180,0.58).save('public/icons/apple-touch-icon.png')
