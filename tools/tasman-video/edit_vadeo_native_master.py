"""Run the single authorized full native-master Aleph edit."""
import json
import os

import produce_trailer_runway as runway
import produce_trailer_caravan as core

OUT = core.ROOT / 'docs/tasman/video/vadeo/aleph-native-master'
runway.OUT = core.FOLDER = core.core.OUT = OUT


def main():
    if os.environ.get('GITHUB_ACTIONS') != 'true':
        raise RuntimeError('Run from authorized Actions.')
    if (OUT/'submission.json').exists() or (OUT/'job.json').exists():
        raise RuntimeError('An edit has already been attempted. Never automatically resubmit.')
    source = OUT.parent / 'vadeo-source.mp4'
    master_hash = '08e4d084e051ccbb092e58cf214a58b48a0b783a46de810535915fef5db40754'
    if core.core.digest(source) != master_hash:
        raise RuntimeError('Original Vadeo master hash mismatch.')
    balance = runway.api('/organization')['creditBalance']
    core.core.write('budget.json', {'model': 'aleph2', 'nominal_seconds': 12,
                                   'estimated_credits': 336, 'available_credits': balance})
    if balance < 364:
        raise RuntimeError('Insufficient balance for the full native master including its final frame.')
    prompt = (OUT / 'prompt.txt').read_text().rstrip('\n')
    body = {'model': 'aleph2', 'videoUri': runway.upload_video(source), 'promptText': prompt}
    core.core.write('submission.json', {'model': 'aleph2', 'prompt': prompt, 'source_sha256': master_hash,
                                       'source': source.name, 'conditioning_keyframes': 0})
    core.checkpoint('Record the single approved Vadeo water edit','submission.json','budget.json')
    task = runway.api('/video_to_video',body)
    core.core.write('job.json',{'id':task['id'],'model':'aleph2'})
    core.checkpoint('Record accepted Vadeo water edit','job.json')
    result = OUT/'Vadeo-Aleph-master-completo.mp4'
    runway.download(task['id'],result)
    core.core.write('output-metadata.json',core.stream_info(result))
    core.core.write('balance-after.json',{'available_credits':runway.api('/organization')['creditBalance']})
    core.checkpoint('Archive completed Vadeo water edit',result.name,'output-metadata.json',
                    'runway-result.json','balance-after.json')


if __name__=='__main__':
    main()
