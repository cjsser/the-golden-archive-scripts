"""Minimal stdio MCP adapter. No API keys or network exposed beyond localhost."""
import sys,json,urllib.request,urllib.parse
BASE='http://127.0.0.1:8765'
TOOLS=[{'name':'search_archive','description':'Search the local Ballon d’Or archive in Chinese or English','inputSchema':{'type':'object','properties':{'query':{'type':'string'}},'required':['query']}},{'name':'select_exhibit','description':'Select a player, decade and solid/point-cloud display for the connected Blender museum','inputSchema':{'type':'object','properties':{'selectedPlayer':{'type':'string'},'mode':{'type':'string','enum':['solid','points']},'decade':{'type':'string'},'rotation':{'type':'number'}}}},{'name':'read_exhibition_status','description':'Read downloaded media and real model analysis counts','inputSchema':{'type':'object','properties':{}}}]
def request(path,body=None):
    req=urllib.request.Request(BASE+path,data=json.dumps(body).encode() if body is not None else None,headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=120) as r:return json.load(r)
def main():
    for line in sys.stdin:
        message={}
        try:
            message=json.loads(line); mid=message.get('id'); method=message.get('method'); params=message.get('params',{})
            if mid is None:continue
            if method=='initialize': result={'protocolVersion':'2024-11-05','capabilities':{'tools':{}},'serverInfo':{'name':'ballon-dor-local-archive','version':'1.0.0'}}
            elif method=='ping':result={}
            elif method=='tools/list':result={'tools':TOOLS}
            elif method=='tools/call':
                name=params['name']; args=params.get('arguments',{})
                if name=='search_archive':value=request('/api/search?q='+urllib.parse.quote(args.get('query','')))
                elif name=='select_exhibit':value=request('/api/stage',args)
                elif name=='read_exhibition_status':value=request('/api/status')
                else:raise ValueError('Unknown tool')
                result={'content':[{'type':'text','text':json.dumps(value,ensure_ascii=False)}]}
            else:
                print(json.dumps({'jsonrpc':'2.0','id':mid,'error':{'code':-32601,'message':'Method not found'}}),flush=True);continue
            print(json.dumps({'jsonrpc':'2.0','id':mid,'result':result},ensure_ascii=False),flush=True)
        except Exception as ex:
            if message.get('id') is not None:print(json.dumps({'jsonrpc':'2.0','id':message['id'],'error':{'code':-32603,'message':str(ex)}}),flush=True)
if __name__=='__main__':main()
