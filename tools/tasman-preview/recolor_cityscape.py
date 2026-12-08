"""Isolate exterior paint from an existing Tasman video or cinematic spin."""
from argparse import ArgumentParser
from pathlib import Path
import json
import subprocess

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent
SCENES = ('intro', 'xtrek', 'vadeo', 'storm', 'cargo', 'trailer', 'interior')
SAMPLES = {
    'intro': (.42, 6, 11, 15.65, 19.9), 'xtrek': (2.9, 4.5, 8.0, 10.25, 15.55),
    'vadeo': (1.55, 4, 7.75, 10.5, 16.4), 'storm': (1.08, 3.5, 7.7, 11, 16.5),
    'cargo': (1.7, 3.042, 4.5, 8.35, 9.6, 12.2, 13.55, 15.5),
    'trailer': (3.3, 6.5, 9.65, 12, 15.1), 'interior': (1.7, 2.6, 3.55, 4.2, 9, 16.5, 17.45)
}


def smooth(low, high, data):
    p = np.clip((data - low) / (high - low), 0, 1)
    return p*p*(3-2*p)


class OnnxVehicleMask:
    def __init__(self, weights):
        import onnxruntime as ort
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(weights),sess_options=options,
                                            providers=['CPUExecutionProvider'])
        self.input = self.session.get_inputs()[0].name
        self.size = self.session.get_inputs()[0].shape[-1]

    def mask(self, rgb, anchor):
        height,width = rgb.shape[:2]
        scale = self.size/max(width,height)
        small_w,small_h = round(width*scale),round(height*scale)
        pad_x,pad_y = (self.size-small_w)//2,(self.size-small_h)//2
        canvas = np.full((self.size,self.size,3),114,np.uint8)
        canvas[pad_y:pad_y+small_h,pad_x:pad_x+small_w] = cv2.resize(rgb,(small_w,small_h))
        features, prototypes = self.session.run(None,{
            self.input: np.ascontiguousarray(canvas.transpose(2,0,1)[None],dtype=np.float32)/255,
        })
        detections = features[0].T
        confidence = detections[:,[6,9,11]].max(axis=1)
        possible = detections[confidence > .075]
        if not possible.size:
            return None
        certainty = confidence[confidence > .075]
        center = (possible[:,0]-pad_x)/small_w
        area = np.maximum(0,possible[:,2]*possible[:,3])/(self.size*self.size)
        selected = possible[np.argmax(certainty+.25*np.sqrt(area)-1.1*abs(center-anchor))]
        channels,mh,mw = prototypes[0].shape
        layer = (selected[-channels:] @ prototypes[0].reshape(channels,-1)).reshape(mh,mw)
        x,y,w,h = selected[:4]
        x0,x1 = ((x-w/2)*mw/self.size,(x+w/2)*mw/self.size)
        y0,y1 = ((y-h/2)*mh/self.size,(y+h/2)*mh/self.size)
        inside = ((np.arange(mw) >= x0) & (np.arange(mw) < x1))[None,:] & (
            (np.arange(mh) >= y0) & (np.arange(mh) < y1))[:,None]
        mask = np.uint8((layer>0)&inside)*255
        upscaled = cv2.resize(mask,(self.size,self.size),interpolation=cv2.INTER_LINEAR)
        return cv2.resize(upscaled[pad_y:pad_y+small_h,pad_x:pad_x+small_w],
                          (width,height),interpolation=cv2.INTER_LINEAR)


def model_from(weights):
    if Path(weights).suffix == '.onnx':
        return OnnxVehicleMask(weights)
    import torch
    from ultralytics import YOLO
    torch.set_num_threads(1)
    return YOLO(weights)


def scene_area(scene, time):
    if scene == 'interior':
        if 4.17 <= time <= 15.89:
            return None
        return (0, .28, 1, .65) if time < 1.77 or time > 18.25 else (0, 0, 1, 1)
    if scene == 'intro':
        return (0, 0, 1, .61) if time < 1.75 else (0, .35, 1, .595)
    if scene == 'trailer':
        return (.38 if 8.45 < time < 17.2 else 0, .34, 1, .65)
    return (0, .29, 1, .70)


def segment_scene(model, rgb, scene, time):
    h, w = rgb.shape[:2]
    region = scene_area(scene, time)
    empty = np.zeros((h//4, w//4), np.uint8)
    if region is None:
        return empty
    left, top, right, bottom = [round(n * bound) for n, bound in zip((w,h,w,h),region)]
    if scene in ('intro','interior'):
        result = empty.copy()
        result[top//4:bottom//4, left//4:right//4] = 255
        return result
    if isinstance(model,OnnxVehicleMask):
        center = (.63 if scene == 'trailer' and 8 < time < 17.4 else .5)*w
        result = model.mask(rgb[top:bottom,left:right], (center-left)/(right-left))
        if result is None:
            return empty
        output = np.zeros((h,w),np.uint8)
        output[top:bottom,left:right] = result
        return cv2.resize(output,(w//4,h//4),interpolation=cv2.INTER_AREA)
    frame = np.ascontiguousarray(rgb[top:bottom,left:right,::-1])
    prediction = model.predict(frame, imgsz=320, conf=.075, iou=.45, max_det=8,
                               classes=[2, 5, 7], retina_masks=True, device='cpu', verbose=False)[0]
    if prediction.masks is None:
        return empty
    boxes = prediction.boxes.xyxy.cpu().numpy()
    scores = prediction.boxes.conf.cpu().numpy()
    masks = prediction.masks.data.cpu().numpy()
    centers = (boxes[:,0] + boxes[:,2])/2 + left
    # The truck occupies the center of frame. For towing reject the second vehicle-like shape at left.
    distance = abs(centers/w - (.63 if scene == 'trailer' and 8 < time < 17.4 else .5))
    areas = (boxes[:,2]-boxes[:,0])*(boxes[:,3]-boxes[:,1])
    chosen = np.argmax(scores + .25*np.sqrt(areas/(w*h)) - 1.1*distance)
    output = np.zeros((h,w),np.uint8)
    output[top:bottom,left:right] = masks[chosen]*255
    return cv2.resize(output,(w//4,h//4),interpolation=cv2.INTER_AREA)


def exclusion(scene,t, x,y):
    if scene == 'intro' and t >= 1.75:
        return 1 - smooth(.557,.592,y)
    if scene == 'cargo' and 8.57 < t < 13.70:
        # Trace the carton silhouette separately from the roof behind it.
        ts = (8.57,8.85,9.2,9.6,10,10.5,10.92,11.3,11.7,12.2,13.4,13.70)
        tops = (.390,.385,.385,.392,.473,.476,.475,.475,.394,.406,.397,.397)
        bottoms = (.500,.505,.502,.517,.546,.548,.549,.548,.548,.555,.548,.548)
        upper = np.interp(t,ts,tops)
        lower = np.interp(t,ts,bottoms)
        h,w = y.size,x.size
        mask = np.zeros((h,w),np.uint8)
        def carton(top, bottom):
            vertices = ((.173,top+.024),(.365,top),(.475,top+.017),
                        (.461,bottom-.023),(.324,bottom),(.173,bottom-.021))
            points = np.rint(np.array(vertices)*[w,h]).astype(np.int32)
            cv2.fillConvexPoly(mask,points,255)
        carton(upper,lower)
        if 10.65 < t < 11.74:
            top = np.interp(t,(10.65,10.92,11.30,11.74),(.368,.361,.367,.402))
            carton(top,top+.114)
        return 1 - cv2.GaussianBlur(mask,(7,7),1.6).astype(np.float32)/255
    return 1


def paint_rgb(rgb, area, scene, time, gains):
    h,w = rgb.shape[:2]
    if not np.any(area):
        return rgb, np.zeros((h,w),np.float32)
    # Keep RGB selection continuous to avoid threshold chatter through the original motion blur.
    # Positive green excess belongs to the already-approved holograms and vegetation.
    footprint = cv2.resize(area,(w,h),interpolation=cv2.INTER_LINEAR)
    silhouette = smooth(42,180,footprint.astype(np.float32))
    pix = rgb.astype(np.float32)
    r,g,b = pix.transpose(2,0,1)
    y = .299*r+.587*g+.114*b
    warmth = r-b
    balanced = (g-b)/np.maximum(warmth,1)
    paint_hue = smooth(.18,.43,balanced)
    if scene == 'storm' and 4.1 < time < 14.1:
        # Wet-route lighting pushes beige paint into a neutral rose cast.
        # Let red-biased panels qualify without selecting neutral headlights or blue glass.
        night = smooth(4.1,4.8,time)*(1-smooth(13.65,14.1,time))
        paint_hue = np.maximum(paint_hue,night*smooth(-1,0,balanced)*smooth(2,10,r-g))
    alpha = (smooth(5,14,warmth)*paint_hue*
             smooth(24,66,y)*(1-smooth(78,115,warmth)))
    night_route = scene == 'storm' and 3.9 < time < 18.1
    if night_route:
        # Retain glass and neutral specular points. Recover low-chroma body panels adjacent to confirmed paint.
        spatial_support = cv2.dilate(alpha*silhouette,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(31,31)))
        cold = (smooth(70,103,y)*(1-smooth(168,226,y))*smooth(-4,5,warmth)*
                smooth(-2,5,r-g)*spatial_support)
        profile = smooth(3.9,4.6,time)*(1-smooth(17.6,18.1,time))
        xx = np.arange(w)[None,:]/w
        yy = np.arange(h)[:,None]/h
        door_zone = smooth(.461,.485,yy)*(1-smooth(.544,.558,yy))*(1-smooth(.60,.68,xx))
        # Build the matte from smooth fields, avoiding block-sized changes
        # inherited from near-neutral chroma in the compressed source.
        soft_y = cv2.GaussianBlur(y,(15,15),3.2)
        soft_rg = cv2.GaussianBlur(r-g,(19,19),4.0)
        soft_bg = cv2.GaussianBlur(b-g,(19,19),4.0)
        neutral_door = (door_zone*smooth(42,65,soft_y)*(1-smooth(135,195,soft_y))*
                        smooth(-8,2,soft_rg)*(1-smooth(7,23,soft_bg)))
        alpha = np.maximum(alpha,np.maximum(cold,neutral_door)*profile)
        regularized = cv2.GaussianBlur(alpha,(17,17),3.6)
        alpha = alpha + (regularized-alpha)*profile*door_zone
    cargo_glow = scene == 'cargo' and (time < 5.4 or 14.2 < time < 19)
    if cargo_glow:
        yy = np.arange(h)[:,None]/h
        panel_edge = smooth(.446,.485,yy)*(1-smooth(.561,.584,yy))
        nearby_paint = cv2.dilate(alpha*silhouette,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(27,27)))
        soft_rg = cv2.GaussianBlur(r-g,(15,15),3.0)
        soft_warmth = cv2.GaussianBlur(warmth,(11,11),2.4)
        reflected_paint = (nearby_paint*panel_edge*smooth(34,82,y)*smooth(-6,10,soft_warmth)*
                           smooth(-12,4,soft_rg)*(1-smooth(195,235,y)))
        alpha = np.maximum(alpha,reflected_paint)
        smoothed = cv2.GaussianBlur(alpha,(15,15),3.0)
        alpha += (smoothed-alpha)*panel_edge*.8
    alpha = cv2.GaussianBlur(alpha,(3,3),.52)*silhouette
    protect_green = smooth(-2.5,8,r-g)
    if night_route:
        preserve_emission = 1-smooth(4,18,g-r)
        regularized = smooth(-7,4,soft_rg)*preserve_emission
        protect_green += (regularized-protect_green)*profile*door_zone
    if cargo_glow:
        soft_protection = (1-smooth(5,18,g-r))*smooth(-12,5,soft_rg)
        protect_green += (soft_protection-protect_green)*panel_edge
    protection = protect_green * (1-smooth(236,252,y))
    alpha *= protection
    x = np.arange(w)[None,:]/w
    yy = np.arange(h)[:,None]/h
    alpha *= exclusion(scene,time,x,yy)
    highlights = smooth(155,245,y)[...,None]
    # The diffuse component takes the green paint; retain a larger fraction of the original white specular component.
    shaded_gains = np.array(gains,np.float32)[None,None,:]
    reflected = pix*(shaded_gains + (.98-shaded_gains)*.76*highlights)
    mixed = pix + (reflected-pix)*alpha[...,None]
    return np.rint(mixed).clip(0,255).astype(np.uint8),alpha


def decoder(path):
    return subprocess.Popen(['ffmpeg','-v','error','-threads','1','-i',str(path),'-an','-threads','1',
                             '-pix_fmt','yuv420p','-f','rawvideo','-'],stdout=subprocess.PIPE)


def render_video(args):
    source = args.source/'media'/f'{args.scene}.mp4'
    args.output.mkdir(parents=True,exist_ok=True)
    w,h = 720,1280
    frame_size = w*h*3//2
    cache = args.source.parent/'masks'/f'{args.scene}.npz'
    cache.parent.mkdir(exist_ok=True)
    if args.mode == 'sample':
        model = model_from(args.weights) if args.scene not in ('intro','interior') else None
        for sec in SAMPLES[args.scene]:
            data = subprocess.check_output(['ffmpeg','-v','error','-threads','1','-ss',str(sec),'-i',str(source),
                                            '-frames:v','1','-threads','1','-pix_fmt','rgb24','-f','rawvideo','-'])
            rgb = np.frombuffer(data,np.uint8).reshape(h,w,3)
            mask = segment_scene(model,rgb,args.scene,sec)
            value,alpha = paint_rgb(rgb,mask,args.scene,sec,args.gains)
            preview = np.hstack([rgb,value,np.repeat(np.uint8(alpha*255)[...,None],3,axis=-1)])
            cv2.imwrite(str(args.output/f'{args.scene}-{sec:g}.jpg'),
                        cv2.resize(preview[h//3:int(h*.67),:,:][:,:,::-1],(1080,215)))
        return
    if args.mode == 'mask':
        model = model_from(args.weights) if args.scene not in ('intro','interior') else None
        values = []
        stride = 4 if args.scene not in ('intro', 'interior') else 1
        empty = np.zeros((h//4,w//4),np.uint8)
        with decoder(source) as reader:
            while data := reader.stdout.read(frame_size):
                if len(data)!=frame_size: raise ValueError('short video frame')
                number = len(values)
                if number and number % 120 == 0:
                    print(args.scene, number, 'frames analyzed', flush=True)
                if number % stride:
                    values.append(empty)
                    continue
                rgb = cv2.cvtColor(np.frombuffer(data,np.uint8).reshape(h*3//2,w),cv2.COLOR_YUV2RGB_I420)
                values.append(segment_scene(model,rgb,args.scene,number/24))
            if reader.wait(): raise RuntimeError('decoder failed')
        valid = np.array([bool(mask.any()) for mask in values])
        if args.scene not in ('intro','interior'):
            found = np.flatnonzero(valid)
            if len(found)<len(values)*.5/stride:
                raise RuntimeError(f'{args.scene}: only {len(found)}/{len(values)} matched')
            for index in np.flatnonzero(~valid):
                position = int(np.searchsorted(found,index))
                preceding = found[max(0,position-1)]
                following = found[min(position,len(found)-1)]
                if preceding < index < following and following-preceding <= 24:
                    fraction = float((index-preceding)/(following-preceding))
                    values[index] = cv2.addWeighted(values[preceding],1-fraction,values[following],fraction,0)
                else:
                    closest = min((preceding,following),key=lambda frame:abs(frame-index))
                    if abs(closest-index) <= 12:
                        values[index] = values[closest]
        np.savez_compressed(cache, masks=values, valid=valid)
        print(args.scene,len(values),int(valid.sum()),flush=True)
        return
    masks = np.load(cache)['masks']
    intro_filters = (
        ['-vf', "hqdn3d=1.8:2.8:3.6:4.5:enable='between(t,13.55,17.35)'"]
        if args.scene == 'intro' else []
    )
    command = ['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p','-s',f'{w}x{h}',
               '-framerate','24','-i','-','-i',str(source),'-map','0:v:0','-map','1:a:0',
               *intro_filters,'-c:v','libx264','-threads','2','-preset','fast','-crf','16',
               '-c:a','copy','-movflags','+faststart',str(args.output/source.name)]
    counts = []
    with decoder(source) as reader, subprocess.Popen(command,stdin=subprocess.PIPE) as writer:
        while data := reader.stdout.read(frame_size):
            if len(data)!=frame_size: raise ValueError('short video frame')
            frame = np.frombuffer(data,np.uint8).copy()
            rgb = cv2.cvtColor(frame.reshape(h*3//2,w),cv2.COLOR_YUV2RGB_I420)
            yuv,alpha=paint_rgb(rgb,masks[len(counts)],args.scene,len(counts)/24,args.gains)
            selected = np.r_[alpha.ravel()>.004, np.tile(
                cv2.resize(alpha,(w//2,h//2),interpolation=cv2.INTER_AREA).ravel()>.075,2)]
            outgoing = cv2.cvtColor(yuv,cv2.COLOR_RGB2YUV_I420).ravel()
            frame[selected] = outgoing[selected]
            writer.stdin.write(frame.tobytes())
            counts.append(int(np.count_nonzero(alpha>.5)))
        writer.stdin.close()
        if reader.wait() or writer.wait(): raise RuntimeError('video conversion failed')
    assert len(counts)==len(masks) and any(counts)
    print(json.dumps({'scene':args.scene,'frames':len(counts),'changed_frames':sum(n>0 for n in counts),
                      'selection_pixels':sum(counts)}))


def render_spin(args):
    target = args.output/'scan-frames'
    target.mkdir(parents=True,exist_ok=True)
    for path in sorted((args.source/'spin/scan-frames').glob('*.webp')):
        from PIL import Image
        rgb = np.asarray(Image.open(path).convert('RGB'))
        h,w = rgb.shape[:2]
        area = np.full((h//4,w//4),255,np.uint8)
        area[int(.85*h/4):,:] = 0
        value,_ = paint_rgb(rgb,area,'spin',0,args.gains)
        Image.fromarray(value).save(target/path.name,'WEBP',quality=96,method=4)


if __name__=='__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('mode',choices=['sample','mask','render','spin'])
    parser.add_argument('scene',choices=(*SCENES,'spin'))
    parser.add_argument('--source',type=Path,default=ROOT/'source')
    parser.add_argument('--output',type=Path,default=ROOT/'render')
    parser.add_argument('--weights',type=Path,default=ROOT/'yolo11n-seg.pt')
    parser.add_argument('--gains',type=float,nargs=3,default=(.53,.66,.72))
    args=parser.parse_args()
    cv2.setNumThreads(1)
    render_spin(args) if args.mode=='spin' else render_video(args)
