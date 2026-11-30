#!/usr/bin/env python3
"""Explicit immutable-image promotion on the existing KOD application VM.

Install as root-owned /usr/local/sbin/kod-release. Never runs schema migrations.
Usage: sudo kod-release WEB_SHA256 WORKER_SHA256 RELEASE_NAME
"""
import datetime
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

assert os.geteuid()==0, 'Run through sudo on the KOD application VM'
assert len(sys.argv)==4, 'Expected web digest, worker digest and release name'
web,worker,label=sys.argv[1:]
assert all(re.fullmatch(r'sha256:[a-f0-9]{64}',x) for x in [web,worker]),'Immutable sha256 digests required'
assert re.fullmatch(r'[A-Za-z0-9_.-]{1,80}',label),'Invalid release name'
os.umask(0o077)
root=Path('/srv/kod');config=root/'compose.json'
assert os.path.ismount(root), 'Encrypted KOD data volume is not mounted'
lock=(root/'.release.lock').open('w');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
previous=json.loads(config.read_text())
assert set(previous['services'])=={'web','worker'},'Unexpected production services'
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
archive=root/'releases'/(stamp+'-'+label);archive.mkdir(parents=True,mode=0o700)
shutil.copy2(config,archive/'compose.json')
env=os.environ.copy();env['DOCKER_CONFIG']=str(root/'secrets/docker')
base=['docker','compose','-f',str(config)]
def run(args):return subprocess.run(args,env=env,check=True,timeout=300)
target=json.loads(json.dumps(previous))
for service,digest in [('web',web),('worker',worker)]:
    old=previous['services'][service]['image']
    assert '@sha256:' in old,'Current image must already be immutable'
    target['services'][service]['image']=old.split('@',1)[0]+'@'+digest
    run(['docker','pull',target['services'][service]['image']])
def save(content):
    temp=root/'compose.pending.json';temp.write_text(json.dumps(content,indent=2)+'\n');temp.chmod(0o600);os.replace(temp,config)
try:
    save(target);run(base+['config','--quiet'])
    run(base+['up','-d','--pull','never','--scale','worker=4','--wait','--wait-timeout','120'])
    run(base+['exec','-T','web','node','-e',"const {PrismaClient}=require('@prisma/client'); const p=new PrismaClient(); p.$queryRawUnsafe('SELECT 1').then(()=>p.$disconnect()).catch(()=>process.exit(1))"])
    time.sleep(3)
    ids=subprocess.check_output(base+['ps','-q'],env=env,text=True).split()
    containers=json.loads(subprocess.check_output(['docker','inspect',*ids],text=True))
    assert len(containers)==5 and all(c['State']['Running'] and c['RestartCount']==0 for c in containers)
except BaseException:
    save(previous)
    run(base+['up','-d','--pull','never','--scale','worker=4','--wait','--wait-timeout','120'])
    raise
record={'at':stamp,'release':label,'actor':os.environ.get('SUDO_USER','root'),'images':{k:v['image'] for k,v in target['services'].items()},'result':'verified','previous_configuration':str(archive/'compose.json')}
with (root/'releases/history.jsonl').open('a') as stream:stream.write(json.dumps(record)+'\n')
print('KOD release promoted; application health, PostgreSQL access and five containers verified')
