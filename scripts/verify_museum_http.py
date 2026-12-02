"""Exercise the updated real HTTP handler on an ephemeral, owned test server."""
from pathlib import Path
import hashlib,json,sys,threading,urllib.request,types
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))

def main():
    module=types.ModuleType('museum_test_server');module.__file__=str(ROOT/'server.py')
    source=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'server.py'
    exec(source.read_text('utf-8'),module.__dict__)
    server=module.ThreadingHTTPServer(('127.0.0.1',0),module.Handler)
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    origin='http://127.0.0.1:'+str(server.server_port)
    catalogue=json.loads((ROOT/'public/data/museum-narratives.json').read_text('utf-8'))
    questions={'journey':'Tell me about your winning journey','clubs':'Which clubs did you represent?', 'earlyLife':'Tell me about your childhood','technique':'How can I study your football technique?'}
    count=0
    try:
        for pid,p in catalogue['players'].items():
            for topic,question in questions.items():
                request=urllib.request.Request(origin+'/api/chat',data=json.dumps({'playerId':pid,'question':question}).encode(),headers={'Content-Type':'application/json','Origin':origin})
                with urllib.request.urlopen(request,timeout=5) as response:result=json.load(response)
                assert result['answer']==p['topics'][topic]['answer'] and result['topic']==topic
                assert result['syntheticVoice'] and result['audioUrl']==p['topics'][topic]['voice']['url']
                audio_request=urllib.request.Request(origin+result['audioUrl'],headers={'Range':'bytes=0-43'})
                with urllib.request.urlopen(audio_request,timeout=5) as audio:
                    assert audio.status==206 and audio.read().startswith(b'RIFF')
                count+=1
        with urllib.request.urlopen(origin+'/data/museum-narratives.json',timeout=5) as response:
            assert json.load(response)['meta']['narrationsReady']==192
    finally:server.shutdown();server.server_close();thread.join(timeout=3)
    report={'answers':count,'matchingAudioRangeRequests':count,'allPassed':True,'server':'Isolated ephemeral instance of final server.py; existing user server not stopped.'}
    (ROOT/'research/first-person-voices-2026-11-08/http-verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps(report))

if __name__=='__main__':main()
