"""Run the single authorized contextual water-depth edit."""
import json
import os

import produce_trailer_runway as runway
import produce_trailer_caravan as core

OUT = core.ROOT / 'docs/tasman/video/vadeo/aleph-water-level'
runway.OUT = core.FOLDER = core.core.OUT = OUT


def main():
    if os.environ.get('GITHUB_ACTIONS') != 'true':
        raise RuntimeError('Run from authorized Actions.')
    if (OUT/'submission.json').exists() or (OUT/'job.json').exists():
        raise RuntimeError('An edit has already been attempted. Never automatically resubmit.')
    balance = runway.api('/organization')['creditBalance']
    core.core.write('budget.json',{'model':'aleph2','seconds':9,'estimated_credits':252,
                                 'available_credits':balance})
    if balance < 252:
        raise RuntimeError('Insufficient credits for the authorized edit.')
    source = OUT/'source-4-13s.mp4'
    guide = OUT/'keyframe-7s.jpg'
    prompt = (OUT/'prompt.txt').read_text().strip()
    body = {'model':'aleph2','videoUri':runway.upload_video(source),
            'promptText':prompt,'keyframes':[{'uri':runway.image_data(guide),'seconds':3}],
            'seed':2026121507}
    core.core.write('submission.json',{'model':'aleph2','prompt':prompt,'source_range':[4,13],
        'keyframe_original_time':7,'keyframe_edit_time':3,'source_sha256':core.core.digest(source),
        'guide_sha256':core.core.digest(guide),'original_sha256':'7658950e7158763001f098f3087d5f428c04755390694baea024263241e4a7d7'})
    core.checkpoint('Record the single approved Vadeo water edit','submission.json','budget.json')
    task = runway.api('/video_to_video',body)
    core.core.write('job.json',{'id':task['id'],'model':'aleph2'})
    core.checkpoint('Record accepted Vadeo water edit','job.json')
    result = OUT/'Vadeo-Aleph-edicion-9s.mp4'
    runway.download(task['id'],result)
    core.core.write('output-metadata.json',core.stream_info(result))
    core.core.write('balance-after.json',{'available_credits':runway.api('/organization')['creditBalance']})
    core.checkpoint('Archive completed Vadeo water edit',result.name,'output-metadata.json',
                    'runway-result.json','balance-after.json')


if __name__=='__main__':
    main()
