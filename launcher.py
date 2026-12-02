"""Start/reuse the archive and voice companion, opening a browser only when ready.

Existing processes are preserved. A companion started while reusing port 8765
continues running after this launcher exits. Child processes have hidden windows
and append their output to project-local logs.
"""
from pathlib import Path
from dataclasses import dataclass
import argparse,json,os,socket,subprocess,sys,time,urllib.error,urllib.request,webbrowser
from urllib.parse import urlparse

ROOT=Path(__file__).resolve().parent
URL='http://127.0.0.1:8765'
VOICE_URL='http://127.0.0.1:8770'
VOICE_SERVICE='ballon-local-voice-companion-v1'

@dataclass
class ServiceState:
    name:str
    ready:bool
    reused:bool=False
    process:object=None
    detail:str=''

def probe(url):
    """Distinguish no listener from a denied or indeterminate connection."""
    try:
        opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(url+'/api/status',timeout=2) as response:
            data=response.read(1_000_001)
            if len(data)>1_000_000:return {'reachable':True,'payload':None}
            try:payload=json.loads(data)
            except (ValueError,UnicodeError):payload=None
            return {'reachable':True,'payload':payload}
    except urllib.error.HTTPError:
        return {'reachable':True,'payload':None}
    except (OSError,urllib.error.URLError) as error:
        cause=getattr(error,'reason',error)
        # Only an explicit refusal establishes that no service is listening.
        # Denial and timeouts also affect existing services and self-loopback.
        if isinstance(cause,ConnectionRefusedError) or getattr(cause,'winerror',None)==10061:
            return {'reachable':False,'payload':None}
        return {'reachable':None,'payload':None,'kind':'timeout' if isinstance(cause,TimeoutError) else 'unavailable','reason':type(cause).__name__+': '+str(cause)}

def port_availability(url):
    """An exclusive bind proves a timed-out local port is unused; never reuse it."""
    address=urlparse(url)
    if address.hostname!='127.0.0.1':
        return {'free':None,'reason':'Only the fixed loopback address may be checked.'}
    try:
        with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as candidate:
            if os.name=='nt':
                candidate.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
            candidate.bind(('127.0.0.1',address.port))
        return {'free':True}
    except OSError as error:
        occupied=isinstance(error,OSError) and (getattr(error,'winerror',None)==10048 or error.errno in (48,98))
        return {'free':False if occupied else None,'reason':str(error)}

def identity(name,payload):
    if not isinstance(payload,dict):return False
    if name=='voice':return payload.get('service')==VOICE_SERVICE
    return payload.get('ok') is True and isinstance(payload.get('players'),int) and 'awards' in payload

def is_ready(name,payload):
    if not identity(name,payload):return False
    if name=='voice':return payload.get('ready') is True and payload.get('modelInstalled') is True
    return True

def spawn_hidden(script,arguments,log_name):
    logs=ROOT/'logs';logs.mkdir(parents=True,exist_ok=True)
    env=dict(os.environ);env['PYTHONIOENCODING']='utf-8'
    with (logs/log_name).open('ab',buffering=0) as log:
        log.write(('\n--- Launcher '+time.strftime('%Y-%m-%d %H:%M:%S')+' ---\n').encode())
        return subprocess.Popen([sys.executable,'-u',str(ROOT/script),*arguments],cwd=str(ROOT),env=env,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))

def ensure_service(name,timeout=15):
    url=VOICE_URL if name=='voice' else URL
    observed=probe(url);payload=observed['payload']
    if observed['reachable'] is None:
        availability=port_availability(url) if observed.get('kind')=='timeout' else {'free':None}
        if availability['free'] is not True:
            return ServiceState(name,False,detail=f"Cannot verify {url}: {observed.get('reason','connection unavailable')}. The port is occupied or could not be verified as free. No process was started or stopped. {availability.get('reason','')}")
        print(f'{url} health check timed out, but an exclusive port check confirms it is unused. Starting the local {name} service.',flush=True)
    if observed['reachable']:
        if not identity(name,payload):
            return ServiceState(name,False,True,detail=f'{url} is occupied by another service; it was left unchanged.')
        if is_ready(name,payload):return ServiceState(name,True,True,detail=f'Reusing {name} service at {url}.')
        return ServiceState(name,False,True,detail='The existing voice companion is running but its model or reference catalogue is not ready. Generic archive-guide speech remains available.')
    script='voice_server.py' if name=='voice' else 'server.py'
    if not (ROOT/script).is_file():return ServiceState(name,False,detail=f'{script} is missing; no existing process was changed.')
    if name=='voice' and not (ROOT/'ml/voice_reconstruction/models/openvoice-v2/checkpoint.pth').is_file():
        return ServiceState(name,False,detail='The local reconstruction model is not installed. Generic archive-guide speech remains available.')
    arguments=['--project',str(ROOT),'--port','8770'] if name=='voice' else []
    try:process=spawn_hidden(script,arguments,'voice-companion.log' if name=='voice' else 'archive-server.log')
    except OSError as error:return ServiceState(name,False,detail=f'Could not start {name}: {error}')
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        observed=probe(url);payload=observed['payload']
        if is_ready(name,payload):return ServiceState(name,True,False,process,f'Started {name} service at {url}.')
        if process.poll() is not None:
            # Another launcher may have won a startup race. Never stop it.
            observed=probe(url)
            if is_ready(name,observed['payload']):return ServiceState(name,True,True,detail=f'Reusing {name} service started by another launcher.')
            return ServiceState(name,False,False,process,f'The {name} process exited. See logs/{"voice-companion.log" if name=="voice" else "archive-server.log"}.')
        time.sleep(.25)
    return ServiceState(name,False,False,process,f'The {name} service did not become ready in {timeout} seconds. See project logs; no process was stopped.')

def check_status():
    output={}
    for name,url in [('archive',URL),('voice',VOICE_URL)]:
        observed=probe(url)
        output[name]={'url':url,'reachable':observed['reachable'],'identityMatches':identity(name,observed['payload']),'ready':is_ready(name,observed['payload'])}
        if observed.get('reason'):output[name]['connectionIssue']=observed['reason']
    print(json.dumps(output,indent=2))
    return 0 if all(item['ready'] for item in output.values()) else 1

def main(argv=None):
    parser=argparse.ArgumentParser()
    parser.add_argument('--no-browser',action='store_true',help='Start/reuse services without opening a browser.')
    parser.add_argument('--detach',action='store_true',help='Return after readiness; leave started services running.')
    parser.add_argument('--check',action='store_true',help='Read service status only; do not start processes or open a browser.')
    args=parser.parse_args(argv)
    if args.check:return check_status()
    archive=ensure_service('archive');print(archive.detail,flush=True)
    log_startup(archive)
    if not archive.ready:return 1
    voice=ensure_service('voice');print(voice.detail,flush=True)
    log_startup(archive,voice)
    if not args.no_browser:webbrowser.open(URL)
    # Crucially, reusing the main server does not enter cleanup that could kill
    # a newly started companion. It remains available after launcher exit.
    if archive.reused or args.detach:return 0
    try:
        archive.process.wait()
    except KeyboardInterrupt:
        print('\nStopping only services started by this launcher.',flush=True)
        for state in (archive,voice):
            if not state.reused and state.process is not None and state.process.poll() is None:
                state.process.terminate()
                try:state.process.wait(timeout=5)
                except subprocess.TimeoutExpired:pass
    return 0

def log_startup(*states):
    """Keep a small support record even when the launcher window is closed."""
    try:
        logs=ROOT/'logs';logs.mkdir(parents=True,exist_ok=True)
        report={'checkedAt':time.strftime('%Y-%m-%d %H:%M:%S'),'python':sys.executable,'services':[{'name':s.name,'ready':s.ready,'reused':s.reused,'detail':s.detail,'pid':getattr(s.process,'pid',None)} for s in states]}
        (logs/'launcher-status.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    except OSError:
        pass

if __name__=='__main__':raise SystemExit(main())
