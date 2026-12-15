"""One authorized Seedance 2.5 render using independent image references."""
import json
import os
from pathlib import Path
import subprocess

import produce_trailer_runway as runway
import produce_trailer_caravan as trailer

OUT = trailer.ROOT / 'docs/tasman/video/trailer/seedance-runway-caravan'
runway.OUT = trailer.FOLDER = trailer.core.OUT = OUT


def main():
    if os.environ.get('GITHUB_ACTIONS') != 'true':
        raise RuntimeError('Use the authorized Actions job.')
    manifest = json.loads((OUT / 'references.json').read_text())
    refs = [OUT / item['file'] for item in manifest]
    for path, item in zip(refs, manifest):
        if trailer.core.digest(path) != item['sha256']:
            raise RuntimeError('Reference hash mismatch.')
    if (OUT / 'job.json').exists() or (OUT / 'submission.json').exists():
        raise RuntimeError('This single-generation job has already been attempted.')
    balance = runway.api('/organization')['creditBalance']
    trailer.core.write('budget.json', {'model':'seedance2_5','duration':10,'estimated_credits':300,
                                      'estimated_usd':3,'available_credits':balance})
    if balance < 300:
        raise RuntimeError('Insufficient credits for the single 720p render.')
    body = {'model':'seedance2_5','duration':10,'ratio':'1280:720','seed':2026111506,'audio':True,
            'promptText':(OUT / 'prompt.txt').read_text(),
            'references':[{'uri':runway.image_data(path)} for path in refs]}
    trailer.core.write('submission.json', {'model':body['model'],'duration':10,'ratio':body['ratio'],
                       'seed':body['seed'],'promptText':body['promptText'],'references':manifest})
    trailer.checkpoint('Record the single authorized Seedance Runway submission','submission.json','budget.json')
    response = runway.api('/text_to_video',body)
    trailer.core.write('job.json',{'id':response['id'],'model':body['model']})
    trailer.checkpoint('Record the accepted Seedance Runway task','job.json')
    output = OUT / 'Tasman-Caravan-Seedance-10s.mp4'
    runway.download(response['id'], output)
    trailer.core.write('native-metadata.json',trailer.stream_info(output))
    trailer.checkpoint('Archive the single Seedance Runway render',output.name,'native-metadata.json','runway-result.json')


if __name__ == '__main__':
    main()
