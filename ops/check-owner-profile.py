"""Exercise the exact config builder with synthetic grants, never live credentials."""
from pathlib import Path
import tempfile, subprocess, json, sys
src=Path(__file__).with_name('enable-coding.sh').read_text()
code=src.split("<<'PY'\n")[1].split('\nPY')[0].replace('/run/kmj-kristi-agent/agent.json','agent.json')
with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    cfg=dict(id='kmj-kristi-kmj-elite',gateway='https://kmjtechno.com',tenant='01a0f7db-cb5b-7093-b964-acd4f673bbd7',token='test',projects=[dict(id='kmj-kristi',root=d,writable=True,gates={})])
    grant=dict(agent={k:cfg[k] for k in ['id','tenant','token']},projects=[{'id':'kmj-kristi'}],permissions=['read','write','execute'])
    (root/'grant.json').write_text(json.dumps(grant))
    def build():
        for name in ['agent.json','development.json']:
            (root/name).write_text(json.dumps(cfg))
        return subprocess.run([sys.executable,'-I','-c',code,d,d,'/usr/bin/node','a'*40],cwd=d,capture_output=True)
    result=build()
    assert result.returncode==0,result.stderr
    project=json.loads(result.stdout)['projects'][0]
    worker=project['autopilotCodingWorker']
    assert not worker['localProcessingApproved'] and not worker['cloudProxyApproved']
    assert worker['inferenceRoute']=='native-verified-free-cloud-only'
    recipe=worker['recipes']['owner_answers']
    assert recipe['paths']==recipe['contextPaths']==['assistant.js']
    assert recipe['approvedSourceHead']=='a'*40
    assert project['gates'][recipe['verifyGate']]['args']==['--check','assistant.js']
    cfg['projects'][0]['autopilotCodingWorker']={}
    assert build().returncode!=0
    cfg['projects'][0].pop('autopilotCodingWorker')
    cfg['id']='other'
    assert build().returncode!=0
print('OWNER_PROFILE_FIXTURES_PASS')
