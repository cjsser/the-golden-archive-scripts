import sys
from pathlib import Path
from urllib.parse import urlparse,unquote
from http.server import ThreadingHTTPServer
ROOT=Path('D:/codingclassfinal/ballondor')
STAGE=Path(__file__).resolve().parent.parent/'public'
sys.path.insert(0,str(ROOT))
import server
class Preview(server.Handler):
 def translate_path(self,path):
  relative=unquote(urlparse(path).path).lstrip('/') or 'index.html'
  local=(STAGE/relative).resolve()
  if local.is_relative_to(STAGE) and local.is_file(): return str(local)
  return super().translate_path(path)
print('Preview http://127.0.0.1:8775',flush=True)
ThreadingHTTPServer(('127.0.0.1',8775),Preview).serve_forever()
