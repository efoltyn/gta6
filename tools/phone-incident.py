"""Match interrupted games to nearby Apple .ips reports on this Mac or a paired iPhone.
Run with the same private folder as phone-logs.mjs. No external dependencies.
python3 tools/phone-incident.py <folder> [--phone | --device ID] [--import-dir folder]
Raw phone reports are temporary. Never upload them or record unrelated process names.
"""
import argparse
from datetime import datetime, timedelta
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

FAMILY = re.compile(r'^(?:com\.apple\.)?(JetsamEvent|WebKit[.\-](?:WebContent|GPU|Networking)|WebContent|MobileSafari|Safari|WebApp|SafariViewService)(?:[.\-]|$)',re.I)
DATE = re.compile(r'(\d{4}-\d{2}-\d{2}-\d{6})')
SLACK = 90  # Match by timestamp inside each report. Filename dates merely narrow the transfer.


def interrupted(rows):
    return sorted(set(r['t'] for r in rows if r.get('event')=='boot' and r.get('a')==0
                      and r.get('b')==1 and r.get('d') in (1,2) and r.get('previous')))


def candidate(name, times):
    if not name.endswith(('.ips','.ips.synced')) or not FAMILY.match(name):
        return False
    stamp = DATE.search(name)
    if not stamp:
        return False
    try:
        dt = datetime.strptime(stamp[1], '%Y-%m-%d-%H%M%S')
    except ValueError:
        return False
    return any(abs(dt-datetime.fromtimestamp(ms/1000)) < timedelta(minutes=5) for ms in times)


def token(s):
    # No app lists, exception strings, paths, URLs, or stack contents in the output.
    return s if isinstance(s,str) and re.fullmatch(r'[a-zA-Z0-9_\-.]{1,64}',s) else None


def browser(name):
    m = FAMILY.match(name or '')
    return m[1] if m and m[1].lower()!='jetsamevent' else None


def inspect_report(path, times):
    raw = path.read_text(encoding='utf-8-sig').lstrip()
    header, end = json.JSONDecoder().raw_decode(raw)
    body = json.loads(raw[end:]) if raw[end:].strip() else header
    ts = body.get('captureTime') or body.get('date') or header.get('timestamp')
    if not ts:
        return
    # Apple writes e.g. 2026-12-30 17:42:39.650 -0500.
    compact = re.sub(r'\s*([+-]\d{2}):?(\d{2})$', r'\1:\2', ts.strip())
    at = datetime.fromisoformat(compact.replace('Z','+00:00')).timestamp()
    game = min(times, key=lambda t:abs(t/1000-at))
    if abs(at-game/1000)>SLACK:
        return
    match = dict(boot=datetime.fromtimestamp(game/1000).astimezone().isoformat(),
                 deltaSeconds=round(at-game/1000,3))
    if 'processes' in body:
        page = body.get('memoryStatus',{}).get('pageSize') or body.get('pageSize')
        affected=[]
        for p in body['processes']:
            role = browser(p.get('name'))
            if not role or not p.get('reason'):
                continue
            row = dict(process=role,reason=token(p['reason']))
            if isinstance(page,int) and isinstance(p.get('rpages'),int):
                row['residentMiB'] = round(page*p['rpages']/1048576,1)
            affected.append(row)
        return dict(match,kind='jetsam',browserVictims=affected)
    role = browser(body.get('procName') or header.get('app_name') or header.get('name'))
    if role:
        term=body.get('termination') or {}
        return dict(match,kind='crash',process=role,namespace=token(term.get('namespace')),
                    code=token(str(term['code'])) if 'code' in term else None,
                    exception=token((body.get('exception') or {}).get('type')))


def apple(*args):
    result = subprocess.run(['xcrun','devicectl',*args,'--timeout','12','--json-output','-'],
                            stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=20)
    data=json.loads(result.stdout)
    if result.returncode or 'error' in data:
        raise RuntimeError('Apple file service unavailable, code '+str(data.get('error',{}).get('code')))
    return data['result']


def device_id():
    phones=[d for d in apple('list','devices')['devices']
            if d['hardwareProperties'].get('deviceType')=='iPhone']
    if len(phones)!=1:
        raise RuntimeError('Select the paired iPhone using --device')
    return phones[0]['identifier']


def fetch(phone, times, tmp):
    options=['--device',phone,'--domain-type','systemCrashLogs']
    files=apple('device','info','files',*options)['files']
    count=0
    for item in files:
        name=item.get('name','')
        if Path(name).name!=name or not candidate(name,times):
            continue
        apple('device','copy','from',*options,'--source',name,'--destination',str(tmp/name))
        count+=1
    return count


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('archive',type=Path)
    cli.add_argument('--import-dir',type=Path)
    cli.add_argument('--device')
    cli.add_argument('--phone',action='store_true')
    opts=cli.parse_args()
    times=interrupted(json.loads((opts.archive/'recent.json').read_text()))
    out={'interruptedBoots':[datetime.fromtimestamp(t/1000).astimezone().isoformat() for t in times],
         'status':'local only','matches':[],'parseFailures':0}
    with TemporaryDirectory() as tmp:
        roots=[Path(tmp),Path.home()/'Library/Logs/CrashReporter/MobileDevice',
               Path.home()/'Library/Developer/Xcode/iOS Device Logs']
        if opts.import_dir:
            roots.append(opts.import_dir)
        if times and (opts.phone or opts.device):
            try:
                out['copied']=fetch(opts.device or device_id(),times,Path(tmp))
                out['status']='phone checked'
            except (RuntimeError,KeyError,ValueError,OSError,AttributeError,TypeError,subprocess.TimeoutExpired) as e:
                out['status']=str(e) if isinstance(e,RuntimeError) else 'phone check failed: '+type(e).__name__
        for root in roots:
            if not root.is_dir() or not times:
                continue
            for path in root.rglob('*.ips*'):
                if path.is_symlink() or not candidate(path.name,times):
                    continue
                try:
                    match=inspect_report(path,times)
                    if match and match not in out['matches']:
                        out['matches'].append(match)
                except (ValueError,TypeError,OSError,AttributeError):
                    out['parseFailures']+=1
    print(json.dumps(out,indent=2))


if __name__=='__main__':
    main()
