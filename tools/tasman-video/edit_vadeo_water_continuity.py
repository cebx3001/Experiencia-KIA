"""Run the single authorized contextual water-depth edit."""
import json
import os

import produce_trailer_runway as runway
import produce_trailer_caravan as core

OUT = core.ROOT / 'docs/tasman/video/vadeo/aleph-water-continuity'
runway.OUT = core.FOLDER = core.core.OUT = OUT


def main():
    if os.environ.get('GITHUB_ACTIONS') != 'true':
        raise RuntimeError('Run from authorized Actions.')
    if (OUT/'submission.json').exists() or (OUT/'job.json').exists():
        raise RuntimeError('An edit has already been attempted. Never automatically resubmit.')
    balance = runway.api('/organization')['creditBalance']
    core.core.write('budget.json',{'model':'aleph2','seconds':12,'estimated_credits':336,
                                 'available_credits':balance})
    if balance < 336:
        raise RuntimeError('Insufficient credits for the authorized edit.')
    source = OUT/'source-2-14s.mp4'
    guides = [('entry-2s.jpg',0),('deep-7s.jpg',5),('deep-9s.jpg',7),('exit-13.958s.jpg',287/24)]
    for name, seconds in guides:
        if not (OUT/name).is_file():
            raise RuntimeError('Missing approved input image.')
    info=core.stream_info(source)
    video=next(s for s in info['streams'] if s['codec_type']=='video')
    if video['nb_frames']!='288' or (video['width'],video['height'])!=(720,1280):
        raise RuntimeError('The input must be the approved 12-second, 288-frame source.')
    prompt = (OUT/'prompt.txt').read_text().strip()
    body = {'model':'aleph2','videoUri':runway.upload_video(source),
            'promptText':prompt,'keyframes':[{'uri':runway.image_data(OUT/name),'seconds':seconds} for name,seconds in guides],
            'seed':2026121509}
    core.core.write('submission.json',{'model':'aleph2','prompt':prompt,'source_range':[2,14],
        'keyframes':[{'file':name,'seconds':seconds,'sha256':core.core.digest(OUT/name)} for name,seconds in guides],'source_sha256':core.core.digest(source),
        'original_sha256':'7658950e7158763001f098f3087d5f428c04755390694baea024263241e4a7d7'})
    core.checkpoint('Record the single approved Vadeo water edit','submission.json','budget.json')
    task = runway.api('/video_to_video',body)
    core.core.write('job.json',{'id':task['id'],'model':'aleph2'})
    core.checkpoint('Record accepted Vadeo water edit','job.json')
    result = OUT/'Vadeo-Aleph-profundidad-12s.mp4'
    runway.download(task['id'],result)
    core.core.write('output-metadata.json',core.stream_info(result))
    core.core.write('balance-after.json',{'available_credits':runway.api('/organization')['creditBalance']})
    core.checkpoint('Archive completed Vadeo water edit',result.name,'output-metadata.json',
                    'runway-result.json','balance-after.json')


if __name__=='__main__':
    main()
