"""Offline phone interruption correlation tests. Uses fabricated reports only."""
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import runpy

p = runpy.run_path(str(Path(__file__).with_name("phone-incident.py")))
boot = int(datetime.fromisoformat("2026-12-30T17:42:39.656-05:00").timestamp()*1000)
event = dict(t=boot, event='boot', a=0, b=1, d=2, previous=123)
times = p['interrupted']([event, event, dict(event, t=1, previous=0), dict(event, t=2, b=0)])
assert times == [boot]
stamp = datetime.fromtimestamp(boot/1000).strftime("%Y-%m-%d-%H%M%S")
assert p['candidate']('JetsamEvent-'+stamp+'.ips',times)
assert p['candidate']('com.apple.WebKit.WebContent-'+stamp+'.ips.synced',times)
assert not p['candidate']('OtherApp-'+stamp+'.ips',times)
assert not p['candidate']('JetsamEvent-2020-01-01-123456.ips',times)
with TemporaryDirectory() as folder:
    f = Path(folder)/'event.ips'
    def report(body):
        f.write_text(json.dumps({"timestamp":"2026-12-30 17:42:39.000 -0500"})+'\n'+json.dumps(body))
        return p['inspect_report'](f,times)
    data = dict(largestProcess='WebContent',memoryStatus=dict(pageSize=16384),processes=[
        dict(name='WebContent',rpages=120000),dict(name='OtherApp',reason='per-process-limit')])
    assert report(data)['browserVictims'] == []
    data['processes'].append(dict(name='com.apple.WebKit.WebContent',rpages=65536,reason='highwater'))
    hit = report(data)
    assert hit['browserVictims'] == [dict(process='WebKit.WebContent',residentMiB=1024,reason='highwater')]
    assert hit['deltaSeconds']==-0.656 and 'OtherApp' not in json.dumps(hit)
    hit = report(dict(procName='MobileSafari',exception=dict(type='EXC_BAD_ACCESS'),
                      termination=dict(namespace='SIGNAL',code=11),threadName="Private"))
    assert hit['process']=='MobileSafari' and hit['code']=='11' and 'Private' not in json.dumps(hit)
    assert report(dict(data,date='2026-12-30T22:44:10.000Z')) is None
    assert report(dict(procName="OtherApp")) is None
print('Apple timezones, report matching, memory victim attribution and privacy passed')
