"""Reproducible local Ballon d'Or archive; Wikimedia provenance is preserved.

python scripts/collect_archive.py --portraits --media
Only downloads public, directly accessible files. Never bypasses a paywall or DRM.
Missing clips and award-year photographs stay explicitly missing.
"""
from pathlib import Path
import argparse, concurrent.futures, hashlib, html, json, re, time, unicodedata
from urllib.parse import quote, unquote, urlsplit
import requests

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT/'data'
MEDIA = ROOT/'public'/'media'
RESEARCH = ROOT/'research'
SOURCE = 'https://www.uefa.com/ballondor/news/0287-195e642735da-0594342b9554-1000--history-of-the-ballon-d-or-all-the-winners/'
KANE_SOURCE = 'https://www.uefa.com/uefachampionsleague/news/02aa-21ec47378e70-b29defb43769-1000--harry-kane-wins-2026-mens-ballon-d-or/'
UA = 'BallonDorClassArchive/1.0 (local educational research; source attribution retained)'

# Facts are independently structured; prose below is original Chinese description.
# years | English name | Wikipedia title | Chinese name | nation | clubs | short story
ROWS = '''1956|Stanley Matthews|Stanley Matthews|斯坦利·马修斯|英格兰|布莱克浦|首届金球奖属于一位41岁的边锋。漫长的职业生涯，让盘带、耐心与自律成为他的标志。
1957,1959|Alfredo Di Stéfano|Alfredo Di Stéfano|阿尔弗雷多·迪斯蒂法诺|西班牙|皇家马德里|皇马早期欧洲冠军时代的核心。他的跑动和组织覆盖全场，让前锋的角色超越了禁区。
1958|Raymond Kopa|Raymond Kopa|雷蒙·科帕|法国|皇家马德里|从法国走向马德里，科帕以细腻的控球连接进攻。1958年世界杯与欧洲赛场共同构成了他的获奖年。
1960|Luis Suárez|Luis Suárez (footballer, born 1935)|路易斯·苏亚雷斯·米拉蒙特斯|西班牙|巴塞罗那|这位西班牙中场以视野和传球成名。这里的苏亚雷斯出生于1935年，与后来的乌拉圭前锋并非同一人。
1961|Omar Sívori|Omar Sívori|奥马尔·西沃里|意大利|尤文图斯|阿根廷出生的左脚攻击手，以盘带和创造力为尤文图斯打开空间，并以意大利球员身份获得金球奖。
1962|Josef Masopust|Josef Masopust|约瑟夫·马索普斯特|捷克斯洛伐克|布拉格杜克拉|他帮助捷克斯洛伐克闯入1962年世界杯决赛。中场的推进与团队协作，成为这段历程的中心。
1963|Lev Yashin|Lev Yashin|列夫·雅辛|苏联|莫斯科迪纳摩|雅辛是男子金球奖历史上首位、截至本档案截止年仍唯一的门将得主。守门员也能成为一座球场的主角。
1964|Denis Law|Denis Law|丹尼斯·劳|苏格兰|曼彻斯特联|苏格兰射手在曼联完成了自己的金球年。敏锐的门前判断，让稍纵即逝的机会变成进球。
1965|Eusébio|Eusébio|尤西比奥|葡萄牙|本菲卡|出生于莫桑比克的尤西比奥，后来成为本菲卡与葡萄牙队的标志。速度与射门力量塑造了黑豹的传奇。
1966|Bobby Charlton|Bobby Charlton|博比·查尔顿|英格兰|曼彻斯特联|1966年英格兰赢得世界杯，查尔顿也捧起金球。远射、组织和坚韧，构成了这位曼联球员的足球语言。
1967|Flórián Albert|Flórián Albert|弗洛里安·阿尔伯特|匈牙利|费伦茨瓦罗斯|这位匈牙利前锋长期效力费伦茨瓦罗斯。优雅的技术与进攻组织，让1967年的金球留在布达佩斯。
1968|George Best|George Best|乔治·贝斯特|北爱尔兰|曼彻斯特联|曼联在1968年赢得欧洲冠军杯，贝斯特同年当选金球。他以盘带中的突然变化给观众留下鲜明记忆。
1969|Gianni Rivera|Gianni Rivera|詹尼·里维拉|意大利|AC米兰|里维拉以传球和节奏感组织米兰的进攻。1969年的欧洲冠军杯与金球奖，是这段创造性中场生涯的坐标。
1970|Gerd Müller|Gerd Müller|盖德·穆勒|西德|拜仁慕尼黑|盖德·穆勒用禁区内的嗅觉定义了射手。1970年世界杯的进球表现，也是他这一年足球记忆的重要部分。
1971,1973,1974|Johan Cruyff|Johan Cruyff|约翰·克鲁伊夫|荷兰|阿贾克斯／巴塞罗那|三座金球见证了从阿贾克斯到巴塞罗那的轨迹。他的移动、空间理解与全攻全守思想持续影响后来者。
1972,1976|Franz Beckenbauer|Franz Beckenbauer|弗朗茨·贝肯鲍尔|西德|拜仁慕尼黑|两次获得金球的后卫，用带球向前与组织能力重新解释自由人角色。防守也能成为进攻的起点。
1975|Oleg Blokhin|Oleg Blokhin|奥列格·布洛欣|苏联|基辅迪纳摩|1975年，布洛欣随基辅迪纳摩在欧洲赛场取得突破。速度与突破让这位苏联前锋赢得金球认可。
1977|Allan Simonsen|Allan Simonsen|阿兰·西蒙森|丹麦|门兴格拉德巴赫|来自丹麦的西蒙森在门兴格拉德巴赫成长为欧洲顶级攻击手。1977年，他成为丹麦首位金球得主。
1978,1979|Kevin Keegan|Kevin Keegan|凯文·基冈|英格兰|汉堡|离开利物浦来到汉堡后，基冈连续两年赢得金球。新的联赛和新的环境，成为职业生涯的另一段高峰。
1980,1981|Karl-Heinz Rummenigge|Karl-Heinz Rummenigge|卡尔-海因茨·鲁梅尼格|西德|拜仁慕尼黑|速度、力量与终结能力让鲁梅尼格连续两年获奖。拜仁前锋的角色，也与当时西德足球的崛起相互交织。
1982|Paolo Rossi|Paolo Rossi|保罗·罗西|意大利|尤文图斯|1982年世界杯的关键进球改变了罗西的故事。他随意大利夺冠，并在同一年获得金球奖。
1983,1984,1985|Michel Platini|Michel Platini|米歇尔·普拉蒂尼|法国|尤文图斯|连续三年的金球属于这位法国中场。传球、定位球和后插上，让组织者同样能够成为决定比赛的得分手。
1986|Igor Belanov|Igor Belanov|伊戈尔·别拉诺夫|苏联|基辅迪纳摩|基辅迪纳摩与苏联国家队的比赛，为别拉诺夫的1986年留下鲜明注脚。他以快速的进攻和射门著称。
1987|Ruud Gullit|Ruud Gullit|路德·古利特|荷兰|PSV埃因霍温／AC米兰|从埃因霍温前往米兰，古利特以力量、技术与多位置能力开拓比赛。他的金球年也是一次重要的职业转折。
1988,1989,1992|Marco van Basten|Marco van Basten|马尔科·范巴斯滕|荷兰|AC米兰|三次获得金球的荷兰前锋，以射门技术和无球移动闻名。1988年欧洲杯决赛的凌空一击，成为经典的足球画面。
1990|Lothar Matthäus|Lothar Matthäus|洛塔尔·马特乌斯|德国|国际米兰|1990年，他作为队长带领西德赢得世界杯。覆盖全场的跑动和组织，让中场成为球队的动力中心。
1991|Jean-Pierre Papin|Jean-Pierre Papin|让-皮埃尔·帕潘|法国|马赛|帕潘在马赛的进球能力赢得了1991年金球。凌空抽射与快速终结，是这位法国射手广为人知的特色。
1993|Roberto Baggio|Roberto Baggio|罗伯托·巴乔|意大利|尤文图斯|巴乔以细腻的触球、盘带和创造性闻名。1993年，他随尤文图斯赢得欧洲联盟杯，并获金球奖。
1994|Hristo Stoichkov|Hristo Stoichkov|赫里斯托·斯托伊奇科夫|保加利亚|巴塞罗那|保加利亚在1994年世界杯闯入四强，斯托伊奇科夫是进攻核心。他的左脚与鲜明个性，也属于巴萨梦之队的记忆。
1995|George Weah|George Weah|乔治·维阿|利比里亚|巴黎圣日耳曼／AC米兰|1995年奖项向效力欧洲的各国球员开放，维阿成为首位非洲金球得主。他从利比里亚走向欧洲足球的中心。
1996|Matthias Sammer|Matthias Sammer|马蒂亚斯·萨默尔|德国|多特蒙德|德国赢得1996年欧洲杯，萨默尔以自由人角色发挥关键作用。他证明了阅读比赛的防守球员同样能赢得最高个人荣誉。
1997,2002|Ronaldo|Ronaldo (Brazilian footballer)|罗纳尔多|巴西|巴塞罗那／国际米兰／皇家马德里|两座金球连接了爆发力惊人的年轻前锋与伤后归来的世界杯冠军。1997与2002，是外星人生涯中不同意义的高峰。
1998|Zinedine Zidane|Zinedine Zidane|齐内丁·齐达内|法国|尤文图斯|1998年世界杯决赛的两个头球，让法国队登顶。效力尤文图斯的齐达内以控球与创造力赢得同年的金球。
1999|Rivaldo|Rivaldo|里瓦尔多|巴西|巴塞罗那|里瓦尔多的左脚兼具创造和终结。1999年，他在巴塞罗那与巴西国家队的表现得到金球奖的认可。
2000|Luís Figo|Luís Figo|路易斯·菲戈|葡萄牙|巴塞罗那／皇家马德里|2000年是菲戈从巴塞罗那转会皇家马德里的一年。他以边路突破、传中和控球节奏赢得金球。
2001|Michael Owen|Michael Owen|迈克尔·欧文|英格兰|利物浦|2001年，欧文随利物浦赢得多项杯赛荣誉。快速启动与冷静终结，使这位年轻前锋成为英格兰新的金球得主。
2003|Pavel Nedvěd|Pavel Nedvěd|帕维尔·内德维德|捷克|尤文图斯|内德维德以不懈跑动、双脚射门和组织能力支撑尤文图斯中场。2003年的金球记录了这位捷克球员的高峰。
2004|Andriy Shevchenko|Andriy Shevchenko|安德烈·舍甫琴科|乌克兰|AC米兰|从基辅走向米兰，舍甫琴科将速度和精准射门带到意甲。2004年，他成为乌克兰的金球得主。
2005|Ronaldinho|Ronaldinho|罗纳尔迪尼奥|巴西|巴塞罗那|笑容、即兴盘带和出其不意的传球，让罗纳尔迪尼奥的比赛充满想象力。2005年金球属于这位巴萨创造者。
2006|Fabio Cannavaro|Fabio Cannavaro|法比奥·卡纳瓦罗|意大利|尤文图斯／皇家马德里|2006年，卡纳瓦罗作为队长随意大利赢得世界杯。防守判断、领导力与团队成绩共同组成了这一年的故事。
2007|Kaká|Kaká|卡卡|巴西|AC米兰|2007年，卡卡帮助米兰夺得欧冠。带球时的大步推进、速度和门前效率，让他登上金球舞台。
2008,2013,2014,2016,2017|Cristiano Ronaldo|Cristiano Ronaldo|克里斯蒂亚诺·罗纳尔多|葡萄牙|曼彻斯特联／皇家马德里|从曼联到皇家马德里，五座金球记录了边锋向终结者的演变。持续训练与进球欲望贯穿他的职业历程。
2009,2010,2011,2012,2015,2019,2021,2023|Lionel Messi|Lionel Messi|利昂内尔·梅西|阿根廷|巴塞罗那／巴黎圣日耳曼／迈阿密国际|八座金球跨越多个足球阶段。从巴塞罗那的组织与进球，到阿根廷国家队的世界杯之旅，荣誉背后是一段漫长的成长。
2018|Luka Modrić|Luka Modrić|卢卡·莫德里奇|克罗地亚|皇家马德里|2018年，克罗地亚首次进入世界杯决赛。莫德里奇将中场的节奏控制、转移和空间感带到了金球奖的中心。
2022|Karim Benzema|Karim Benzema|卡里姆·本泽马|法国|皇家马德里|2022年的欧冠淘汰赛留下了本泽马连续的关键进球。多年积累后，皇马前锋以组织与终结兼备的表现获得金球。
2024|Rodri|Rodri (footballer, born 1996)|罗德里|西班牙|曼彻斯特城|2024年，罗德里随西班牙赢得欧洲杯。他的金球让控场、防守位置和中场稳定性得到特别关注。
2025|Ousmane Dembélé|Ousmane Dembélé|奥斯曼·登贝莱|法国|巴黎圣日耳曼|登贝莱在巴黎圣日耳曼的进攻体系中承担更核心的角色。2025年，他随球队赢得欧冠，并首次获得金球奖。
2026|Harry Kane|Harry Kane|哈里·凯恩|英格兰|拜仁慕尼黑|2026年10月26日，凯恩在伦敦获得个人首座金球，成为继欧文之后再获此奖的英格兰球员。'''

CLUB_BY_YEAR = {
 'Johan Cruyff':{1971:'阿贾克斯',1973:'阿贾克斯／巴塞罗那',1974:'巴塞罗那'},
 'Ronaldo':{1997:'巴塞罗那／国际米兰',2002:'国际米兰／皇家马德里'},
 'Cristiano Ronaldo':{2008:'曼彻斯特联',2013:'皇家马德里',2014:'皇家马德里',2016:'皇家马德里',2017:'皇家马德里'},
 'Lionel Messi':{2009:'巴塞罗那',2010:'巴塞罗那',2011:'巴塞罗那',2012:'巴塞罗那',2015:'巴塞罗那',2019:'巴塞罗那',2021:'巴塞罗那／巴黎圣日耳曼',2023:'巴黎圣日耳曼／迈阿密国际'},
}

def slug(s):
    return re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()).strip('-')

def plain(s): return re.sub('<[^>]*>','',html.unescape(s or '')).strip()

def session():
    from requests.adapters import HTTPAdapter
    from urllib3.util.retry import Retry
    s=requests.Session();s.headers.update({'User-Agent':UA})
    s.mount('https://',HTTPAdapter(max_retries=Retry(total=5,backoff_factor=3,status_forcelist=[429,500,502,503,504],respect_retry_after_header=True)))
    return s

def seed():
    players=[]; records=[]
    for row in ROWS.splitlines():
        years,name,wiki,zh,country,clubs,story=row.split('|')
        years=list(map(int,years.split(','))); pid=slug(name)
        awards=[{'year':y,'club':CLUB_BY_YEAR.get(name,{}).get(y,clubs),'source': KANE_SOURCE if y==2026 else SOURCE} for y in years]
        p={'id':pid,'name':name,'nameZh':zh,'wikiTitle':wiki,'country':country,'years':years,'clubs':clubs.split('／'),'awards':awards,'bio':story,'story':story,'source':KANE_SOURCE if years[0]==2026 else SOURCE,'sources':[SOURCE,'https://en.wikipedia.org/wiki/'+quote(wiki.replace(' ','_'))],'portrait':None,'images':[],'videos':[],'audio':[], 'availability':{'portrait':'pending','awardImages':'missing','clubYearImages':'missing','video':'missing','originalVoice':'missing','reconstruction3d':'missing'},'missingNotes':{'awardImages':'尚未取得与获奖年份、颁奖场景相符且可本地使用的照片。','clubYearImages':'仅收录日期、俱乐部与获奖年份能够核实的比赛照片。','video':'尚未取得可本地保存的30–60秒真实比赛或高光片段。','originalVoice':'尚未取得可核实说话人身份的10–15秒本人原声。','reconstruction3d':'未使用肖像替代真实三维扫描；模型处理状态由独立分析流水线提供。'}}
        players.append(p)
        records.extend({'year':a['year'],'playerId':pid,'name':name,'nameZh':zh,'country':country,'club':a['club'],'source':a['source']} for a in awards)
    records.append({'year':2020,'status':'cancelled','nameZh':'因疫情取消','source':SOURCE})
    return {'meta':{'title':'金球奖 · 当我们记住那个瞬间','scope':'男子金球奖','firstYear':1956,'lastYear':2026,'asOf':'2026-11-05','playerCount':len(players),'awardCount':len(records)-1,'sources':[SOURCE,KANE_SOURCE,'https://fcbayern.com/en/news/2026/10/fc-bayern-congratulates-harry-kane-on-ballon-dor'],'notes':['2020年金球奖取消，无获奖者。','同一获奖年度发生转会时保留两个俱乐部；2022年起评奖改为赛季制。','肖像、获奖瞬间、获奖年俱乐部比赛照分别标注；不可互相替代。','档案中的缺失字段不会由生成内容冒充补齐。']},'players':players,'records':sorted(records,key=lambda r:r['year'])}

def save(obj):
    from archive_english import english_archive
    english_archive(obj)
    DATA.mkdir(parents=True,exist_ok=True)
    tmp=DATA/'archive.tmp.json';tmp.write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8'); tmp.replace(DATA/'archive.json')

def image_info(s,title,width=1000):
    r=s.get('https://commons.wikimedia.org/w/api.php',params={'action':'query','format':'json','titles':title,'prop':'imageinfo','iiprop':'url|extmetadata|size|mime','iiurlwidth':width},timeout=35);r.raise_for_status()
    page=next(iter(r.json().get('query',{}).get('pages',{}).values()),{})
    return (page.get('imageinfo') or [None])[0]

def download(s,url,path):
    if path.exists() and path.stat().st_size>1000:return
    r=s.get(url,timeout=60);r.raise_for_status()
    if len(r.content)<1000: raise ValueError('Download was unexpectedly small')
    path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(r.content)

def portrait(player):
    s=session(); pid=player['id']
    r=s.get('https://en.wikipedia.org/api/rest_v1/page/summary/'+quote(player['wikiTitle'].replace(' ','_')),timeout=35);r.raise_for_status();summary=r.json()
    original=summary.get('originalimage',{}).get('source')
    if not original:raise ValueError('No Wikipedia image')
    title='File:'+unquote(urlsplit(original).path.rsplit('/',1)[-1]);info=image_info(s,title)
    if not info:raise ValueError('No Commons licence metadata')
    meta=info.get('extmetadata',{})
    get=lambda x:plain(meta.get(x,{}).get('value',''))
    licence=get('LicenseShortName')
    if not licence:raise ValueError('Missing licence')
    url=info.get('thumburl') or info['url'];ext='.png' if 'png' in info.get('mime','') else '.jpg'
    dest=MEDIA/'portraits'/(pid+ext);download(s,url,dest)
    date=get('DateTimeOriginal') or get('DateTime'); year=(re.search(r'\b(18|19|20)\d{2}\b',date) or [None])[0]
    asset={'id':pid+'_portrait','url':'/media/portraits/'+dest.name,'title':player['nameZh']+' · 人物资料照','kind':'portrait','year':int(year) if year else None,'date':date,'source':info.get('descriptionurl','https://commons.wikimedia.org/wiki/'+quote(title)),'originalUrl':info['url'],'license':licence,'licenseUrl':get('LicenseUrl'),'author':get('Artist'),'description':get('ImageDescription'),'status':'ready','note':'人物资料照；并不表示获奖当年的颁奖或俱乐部比赛现场。','width':info.get('thumbwidth',info.get('width')),'height':info.get('thumbheight',info.get('height')),'sha256':hashlib.sha256(dest.read_bytes()).hexdigest()}
    return asset

def portraits_bulk(archive):
    """Batch metadata requests to respect the Wikimedia API rate limits."""
    s=session(); missing=[p for p in archive['players'] if not p.get('portrait')]
    if not missing:return
    r=s.get('https://en.wikipedia.org/w/api.php',params={'action':'query','format':'json','titles':'|'.join(p['wikiTitle'] for p in missing),'prop':'pageimages','piprop':'original','redirects':1},timeout=45);r.raise_for_status()
    raw=r.json();(RESEARCH/'wikipedia_portrait_metadata.json').write_text(json.dumps(raw,ensure_ascii=False,indent=2),encoding='utf-8')
    redirects={x['from']:x['to'] for x in raw.get('query',{}).get('redirects',[])}
    pages={x['title']:x for x in raw.get('query',{}).get('pages',{}).values()}
    titles={}
    fallback={'stanley-matthews':'File:Stanley Matthews 1962 (crop).jpg'}
    for p in missing:
        wiki=redirects.get(p['wikiTitle'],p['wikiTitle']);original=pages.get(wiki,{}).get('original',{}).get('source')
        if original:titles[p['id']]='File:'+unquote(urlsplit(original).path.rsplit('/',1)[-1])
        elif p['id'] in fallback:titles[p['id']]=fallback[p['id']]
    r=s.get('https://commons.wikimedia.org/w/api.php',params={'action':'query','format':'json','titles':'|'.join(titles.values()),'prop':'imageinfo','iiprop':'url|extmetadata|size|mime','iiurlwidth':960},timeout=45);r.raise_for_status()
    raw=r.json();(RESEARCH/'commons_portrait_metadata.json').write_text(json.dumps(raw,ensure_ascii=False,indent=2),encoding='utf-8')
    normalized={x['from']:x['to'] for x in raw.get('query',{}).get('normalized',[])}
    infos={p['title']:(p.get('imageinfo') or [None])[0] for p in raw.get('query',{}).get('pages',{}).values()}
    for p in missing:
        try:
            title=titles.get(p['id'],'');info=infos.get(normalized.get(title,title))
            if not info:raise ValueError('No Commons portrait metadata')
            meta=info.get('extmetadata',{});get=lambda x:plain(meta.get(x,{}).get('value',''))
            licence=get('LicenseShortName')
            if not licence:raise ValueError('No licence')
            ext='.png' if 'png' in info.get('mime','') else '.jpg';dest=MEDIA/'portraits'/(p['id']+ext)
            download(s,info.get('thumburl') or info['url'],dest)
            date=get('DateTimeOriginal');year=(re.search(r'\b(18|19|20)\d{2}\b',date) or [None])[0]
            a={'id':p['id']+'_portrait','url':'/media/portraits/'+dest.name,'title':p['nameZh']+' · 人物资料照','kind':'portrait','year':int(year) if year else None,'date':date,'source':info.get('descriptionurl'),'originalUrl':info['url'],'license':licence,'licenseUrl':get('LicenseUrl'),'author':get('Artist'),'description':get('ImageDescription'),'status':'ready','note':'人物资料照；并不表示获奖当年的颁奖或俱乐部比赛现场。','sha256':hashlib.sha256(dest.read_bytes()).hexdigest()}
            p['portrait']=a['url'];p['portraitAsset']=a;p['images']=[x for x in p['images'] if x.get('kind')!='portrait']+[a];p['availability']['portrait']='ready';p['missingNotes'].pop('portrait',None);print('OK',p['id'],flush=True)
        except Exception as e:p['availability']['portrait']='missing';p['missingNotes']['portrait']=str(e);print('ERR',p['id'],str(e)[:200],flush=True)
        save(archive)
        time.sleep(1)

def search_files(s,query,limit=8):
    r=s.get('https://commons.wikimedia.org/w/api.php',params={'action':'query','format':'json','generator':'search','gsrsearch':query,'gsrnamespace':6,'gsrlimit':limit,'prop':'imageinfo','iiprop':'url|extmetadata|size|mime','iiurlwidth':1000},timeout=35);r.raise_for_status()
    return list(r.json().get('query',{}).get('pages',{}).values())

CURATED_IMAGES = [
 ('johan-cruyff',1971,'club','克鲁伊夫 · 阿贾克斯对阵德累斯顿迪纳摩','File:Ajax tegen Dynamo Dresden 2-0, Europa Cup I , Cruijff in actie, rechts Van Dijk, Bestanddeelnr 924-9371.jpg'),
 ('lionel-messi',2009,'club','梅西 · 巴塞罗那对阵努曼西亚','File:FC Barcelona vs CD Numancia 2009-01-24 (3234505488).jpg'),
 ('cristiano-ronaldo',2014,'club','C罗 · 皇家马德里对阵卢多戈雷茨','File:Ronaldo vs Ludogorets (51101071755).jpg'),
 ('ronaldinho',2005,'club','罗纳尔迪尼奥 · 巴塞罗那角球瞬间','File:Ronaldinho corner.jpg'),
 ('kaka',2007,'club','卡卡 · AC米兰在莫斯科','File:Kaka in Moscow 2007.jpg'),
 ('luis-figo',2000,'trophy','菲戈的2000年金球 · 奖杯档案',"File:FigoBallond'Or2000.jpg"),
 ('lionel-messi',2010,'trophy','梅西的2010年金球 · 巴萨博物馆','File:FIFA Ballon d\'Or 2010 – Barcelona Museum.jpg'),
]

def curated_images(archive):
    s=session();players={p['id']:p for p in archive['players']}
    r=s.get('https://commons.wikimedia.org/w/api.php',params={'action':'query','format':'json','titles':'|'.join(c[4] for c in CURATED_IMAGES),'prop':'imageinfo','iiprop':'url|extmetadata|size|mime','iiurlwidth':1280},timeout=45);r.raise_for_status();raw=r.json()
    (RESEARCH/'curated_image_metadata.json').write_text(json.dumps(raw,ensure_ascii=False,indent=2),encoding='utf-8')
    infos={p['title']:(p.get('imageinfo') or [None])[0] for p in raw.get('query',{}).get('pages',{}).values()}
    for pid,year,kind,title,file in CURATED_IMAGES:
        try:
            info=infos.get(file)
            if not info:raise ValueError('No metadata: '+file)
            meta=info.get('extmetadata',{});get=lambda x:plain(meta.get(x,{}).get('value',''));aid=pid+'_'+kind+'_'+str(year)
            dest=MEDIA/kind/(aid+'.jpg');download(s,info.get('thumburl') or info['url'],dest)
            a={'id':aid,'url':'/media/'+kind+'/'+dest.name,'title':title,'kind':kind,'year':year,'awardYear':year,'date':get('DateTimeOriginal'),'source':info['descriptionurl'],'originalUrl':info['url'],'license':get('LicenseShortName'),'licenseUrl':get('LicenseUrl'),'author':get('Artist'),'description':get('ImageDescription'),'status':'ready','note':'获奖年俱乐部比赛照片，日期与场景见原始档案。' if kind=='club' else '博物馆中的实物奖杯；拍摄日期与奖项年份不同，并非颁奖现场。','sha256':hashlib.sha256(dest.read_bytes()).hexdigest()}
            points={'cristiano-ronaldo':[0.46,0.62],'johan-cruyff':[0.48,0.50],'lionel-messi':[0.46,0.60],'kaka':[0.54,0.50],'ronaldinho':[0.44,0.55]}
            if kind=='club':a['subjectPoint']=points[pid];a['subjectPointNote']='策展人工标注主体位置，用于选择分割实例；不是人脸身份识别。'
            p=players[pid];p['images']=[x for x in p['images'] if x['id']!=aid]+[a]
            if kind=='club':p['availability']['clubYearImages']='partial';p['missingNotes']['clubYearImages']='已收录经核对的部分获奖年俱乐部比赛照，尚未覆盖该人物所有获奖年份。'
            print('CURATED',aid,flush=True);save(archive)
        except Exception as e:print('CURATED ERR',pid,str(e)[:180],flush=True)
        time.sleep(1)
    # Images from official award reporting retain their original, non-open rights.
    metadata=RESEARCH/'official_award_images.json'
    if metadata.exists():
        years={'rodri':2024,'ousmane-dembele':2025,'harry-kane':2026,'lionel-messi':2023,'luka-modric':2018}
        for pid,record in json.loads(metadata.read_text(encoding='utf-8')).items():
            dest=MEDIA/'awards'/(pid+'.jpg')
            if not dest.exists():continue
            kind='award_graphic' if pid=='lionel-messi' else 'award';year=years[pid];aid=pid+'_'+kind+'_'+str(year)
            a={'id':aid,'url':'/media/awards/'+dest.name,'title':players[pid]['nameZh']+' · '+str(year)+('年获奖官方海报' if kind=='award_graphic' else '年金球颁奖瞬间'),'kind':kind,'year':year,'source':record['source'],'originalUrl':record['image'],'license':'原权利人保留版权 · 本地研究存档','licenseUrl':record['source'],'author':'官方报道图片，版权归原摄影师／机构；详见来源页','description':record['title'],'status':'ready','note':'公开报道图片的本地研究副本；未获得开放再分发许可。'+('此图为官方合成海报，并非单张颁奖现场照片。' if kind=='award_graphic' else ''),'sha256':hashlib.sha256(dest.read_bytes()).hexdigest()}
            p=players[pid];p['images']=[x for x in p['images'] if x['id']!=aid]+[a]
            if kind=='award':p['availability']['awardImages']='partial';p['missingNotes']['awardImages']='已有部分真实颁奖照片；请遵守来源版权说明。'
        save(archive)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--portraits',action='store_true');parser.add_argument('--media',action='store_true');parser.add_argument('--curated-images',action='store_true');parser.add_argument('--seed',action='store_true');parser.add_argument('--workers',type=int,default=1);args=parser.parse_args()
    for p in [DATA,MEDIA,RESEARCH]:p.mkdir(parents=True,exist_ok=True)
    archive=seed() if args.seed or not (DATA/'archive.json').exists() else json.loads((DATA/'archive.json').read_text(encoding='utf-8'))
    save(archive);print('Seed:',len(archive['players']),'players',archive['meta']['awardCount'],'awards',flush=True)
    if args.portraits:
        portraits_bulk(archive)
    if args.curated_images:curated_images(archive)
    if args.media:
        results={};s=session()
        for p in archive['players']:
            try:
                results[p['id']]={'video':search_files(s,'filetype:video "'+p['name']+'"',6),'award':search_files(s,'filetype:bitmap "'+p['name']+'" "Ballon"',5)}
                print('SEARCH',p['id'],len(results[p['id']]['video']),len(results[p['id']]['award']),flush=True)
            except Exception as e:results[p['id']]={'error':str(e)}
            (RESEARCH/'commons_candidates.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8');time.sleep(.2)
    counts={'players':len(archive['players']),'portraits':sum(bool(p.get('portrait')) for p in archive['players']),'images':sum(len(p['images']) for p in archive['players']),'videos':sum(len(p['videos']) for p in archive['players']),'audio':sum(len(p['audio']) for p in archive['players'])}
    archive['meta']['localCounts']=counts;save(archive);print(json.dumps(counts),flush=True)

if __name__=='__main__':main()
