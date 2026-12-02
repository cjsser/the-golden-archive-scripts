from pathlib import Path
import json,re

ROOT=Path(r'D:\codingclassfinal\ballondor')
BIOS='''stanley-matthews|The first Ballon d’Or went to a 41-year-old winger. A remarkably long career made close control, patience and discipline central to the Matthews story.
alfredo-di-stefano|At the heart of Real Madrid’s early European success, Di Stéfano covered the whole pitch. His movement and playmaking extended the centre-forward’s role far beyond the penalty area.
raymond-kopa|From France to Madrid, Kopa connected attacks with delicate control. The 1958 World Cup and European club football both shaped his award-winning year.
luis-suarez|The Spanish midfielder became known for vision and passing. Born in 1935, this Luis Suárez is a different person from the later Uruguayan striker.
omar-sivori|An Argentine-born, left-footed attacker, Sívori opened space for Juventus through dribbling and invention. He received the award while representing Italy.
josef-masopust|Masopust helped Czechoslovakia reach the 1962 World Cup final. Midfield progression and teamwork were central to his journey.
lev-yashin|Yashin was the first goalkeeper to win the men’s Ballon d’Or and remains the only one through this archive’s cutoff year. His story puts the goalkeeper at the centre of the stadium.
denis-law|The Scottish striker’s Ballon d’Or year came at Manchester United. Sharp anticipation allowed him to turn fleeting opportunities into goals.
eusebio|Born in Mozambique, Eusébio became an icon of Benfica and Portugal. Speed and powerful finishing helped shape the legend of the Black Panther.
bobby-charlton|England won the World Cup in 1966, and Charlton received the Ballon d’Or that year. Long-range shooting, playmaking and resilience shaped his football at Manchester United.
florian-albert|The Hungarian forward spent his club career at Ferencváros. Elegant technique and attacking intelligence brought the 1967 Ballon d’Or to Budapest.
george-best|Manchester United won the European Cup in 1968, and Best won that year’s Ballon d’Or. His sudden changes of direction made dribbling an unforgettable spectacle.
gianni-rivera|Rivera orchestrated Milan’s attack through passing and a feel for tempo. The 1969 European Cup and Ballon d’Or mark a high point in his creative midfield career.
gerd-muller|Müller defined goalscoring through his instincts inside the penalty area. His prolific 1970 World Cup was another important part of his Ballon d’Or year.
johan-cruyff|Three Ballon d’Or awards trace a journey from Ajax to Barcelona. His movement, understanding of space and association with Total Football influenced generations of players.
franz-beckenbauer|The two-time winner reinterpreted the libero role through forward carries and playmaking. For Beckenbauer, defence could be the starting point of an attack.
oleg-blokhin|Dynamo Kyiv’s European breakthrough helped frame Blokhin’s 1975 season. Speed and direct attacking made the Soviet forward a Ballon d’Or winner.
allan-simonsen|Simonsen developed into a leading European attacker at Borussia Mönchengladbach. In 1977, he became Denmark’s first Ballon d’Or winner.
kevin-keegan|After moving from Liverpool to Hamburg, Keegan won the award in consecutive years. A new league and a new environment became another peak in his career.
karl-heinz-rummenigge|Pace, strength and finishing brought Rummenigge back-to-back awards. His role at Bayern also connected with the success of West German football.
paolo-rossi|Decisive goals at the 1982 World Cup transformed Rossi’s story. He became a world champion with Italy and won the Ballon d’Or in the same year.
michel-platini|Three consecutive Ballon d’Or awards recognised the French midfielder. Passing, set pieces and late runs made the playmaker a decisive scorer as well.
igor-belanov|Dynamo Kyiv and the Soviet national team provided the setting for Belanov’s 1986 season. Fast attacks and forceful finishing were prominent in his game.
ruud-gullit|Gullit moved from PSV to Milan in his Ballon d’Or year. His strength, technique and positional versatility expanded what an attacking player could do.
marco-van-basten|The three-time Dutch winner was known for shooting technique and intelligent movement. His volley in the 1988 European Championship final became an enduring football image.
lothar-matthaus|Matthäus captained West Germany to the 1990 World Cup. His running range and organisation made midfield the team’s driving force.
jean-pierre-papin|Papin’s goals for Marseille earned the 1991 Ballon d’Or. Volleys and rapid finishing became signatures of the French striker.
roberto-baggio|Baggio became known for delicate touches, dribbling and creativity. In 1993, he won the UEFA Cup with Juventus and received the Ballon d’Or.
hristo-stoichkov|Bulgaria reached the 1994 World Cup semi-finals with Stoichkov as an attacking leader. His left foot and forceful personality also belonged to Barcelona’s Dream Team era.
george-weah|In 1995, eligibility opened to players of every nationality at European clubs. Weah became the first African winner, after a journey from Liberia to European football’s centre.
matthias-sammer|Germany won EURO 1996 with Sammer playing a key libero role. His award recognised the influence of a defender who could read and organise the game.
ronaldo|Two Ballon d’Or awards connect an explosively quick young striker with a World Cup champion returning from injury. The 1997 and 2002 awards represent different peaks in Ronaldo’s career.
zinedine-zidane|Two headed goals in the 1998 World Cup final helped France become champions. The Juventus midfielder’s control and invention also brought that year’s Ballon d’Or.
rivaldo|Rivaldo’s left foot combined creativity with finishing. His performances for Barcelona and Brazil were recognised by the 1999 Ballon d’Or.
luis-figo|Figo moved from Barcelona to Real Madrid in 2000. Wing play, crossing and control of tempo helped him win that year’s award.
michael-owen|Owen helped Liverpool win several cup competitions in 2001. Fast acceleration and composed finishing made the young striker England’s next Ballon d’Or winner.
pavel-nedved|Relentless running, two-footed shooting and playmaking supported Juventus’s midfield. The 2003 award marked a career high for the Czech player.
andriy-shevchenko|From Kyiv to Milan, Shevchenko brought pace and precise finishing to Serie A. In 2004, he became a Ballon d’Or winner representing Ukraine.
ronaldinho|A smile, improvised dribbling and unexpected passes made Ronaldinho’s football feel full of possibility. The 2005 award recognised Barcelona’s creative attacker.
fabio-cannavaro|Cannavaro captained Italy to the 2006 World Cup. Defensive judgement, leadership and collective success together formed his Ballon d’Or story.
kaka|Kaká helped Milan win the Champions League in 2007. Long, fast carries and efficient finishing took the Brazilian playmaker to the Ballon d’Or stage.
cristiano-ronaldo|Five Ballon d’Or awards span Manchester United and Real Madrid. They trace the evolution of a winger into a prolific finisher, supported by sustained training and a desire to score.
lionel-messi|Eight Ballon d’Or awards span several chapters of football. From Barcelona’s combinations and goals to Argentina’s World Cup journey, the honours sit within a long story of growth.
luka-modric|Croatia reached its first World Cup final in 2018. Modrić’s control of tempo, changes of play and understanding of space brought the midfielder to the centre of the Ballon d’Or story.
karim-benzema|Benzema scored a series of decisive goals in the 2022 Champions League knockouts. Years of development culminated in an award recognising both playmaking and finishing.
rodri|Rodri won EURO 2024 with Spain. His Ballon d’Or drew attention to control, defensive positioning and the stability a midfielder can give a team.
ousmane-dembele|Dembélé took a more central attacking role at Paris Saint-Germain. He won the Champions League with the club in 2025 and received his first Ballon d’Or.
harry-kane|Kane received his first Ballon d’Or in London on 26 October 2026. The Bayern forward became the first English winner since Michael Owen.'''
BIOS=dict(row.split('|',1) for row in BIOS.splitlines())
COUNTRIES=dict(row.split('|') for row in '''英格兰|England
西班牙|Spain
法国|France
意大利|Italy
捷克斯洛伐克|Czechoslovakia
苏联|Soviet Union
苏格兰|Scotland
葡萄牙|Portugal
匈牙利|Hungary
北爱尔兰|Northern Ireland
西德|West Germany
荷兰|Netherlands
丹麦|Denmark
德国|Germany
保加利亚|Bulgaria
利比里亚|Liberia
巴西|Brazil
捷克|Czech Republic
乌克兰|Ukraine
阿根廷|Argentina
克罗地亚|Croatia'''.splitlines())
CLUBS=dict(row.split('|') for row in '''布莱克浦|Blackpool
皇家马德里|Real Madrid
巴塞罗那|Barcelona
尤文图斯|Juventus
布拉格杜克拉|Dukla Prague
莫斯科迪纳摩|Dynamo Moscow
曼彻斯特联|Manchester United
本菲卡|Benfica
费伦茨瓦罗斯|Ferencváros
AC米兰|AC Milan
拜仁慕尼黑|Bayern Munich
阿贾克斯|Ajax
基辅迪纳摩|Dynamo Kyiv
门兴格拉德巴赫|Borussia Mönchengladbach
汉堡|Hamburg
PSV埃因霍温|PSV Eindhoven
国际米兰|Inter Milan
马赛|Marseille
巴黎圣日耳曼|Paris Saint-Germain
多特蒙德|Borussia Dortmund
利物浦|Liverpool
迈阿密国际|Inter Miami
曼彻斯特城|Manchester City'''.splitlines())

def club(value):return ' / '.join(CLUBS.get(v,v) for v in value.split('／'))
def english_archive(a):
    a['meta'].update(title='BALLON D’OR · Beyond the moment',scope="Men’s Ballon d’Or")
    a['meta']['notes']=['The 2020 award was cancelled; there is no winner for that year.','Both clubs are retained when a player transferred within an award year. From 2022, assessment is season-based.','Reference portraits, award ceremonies and award-year club photographs are separately labelled.','Missing material is never silently replaced with generated media.','Coverage was verified through 5 November 2026, including Harry Kane’s 2026 award.']
    default_notes={'awardImages':'No verified local award-ceremony photograph is available for this player.','clubYearImages':'No verified award-year club photograph is available for this player.','video':'No verified local 30–60 second match or career-highlight clip is available for this player.','originalVoice':'No verified 10–15 second recording of this player’s own voice is available.','reconstruction3d':'Single-image depth reliefs are artistic reconstructions, not complete 3D scans. Processing status comes from the analysis pipeline.'}
    for p in a['players']:
        p['country']=COUNTRIES.get(p['country'],p['country']);p['clubs']=[club(v) for v in p['clubs']];p['bio']=p['story']=BIOS.get(p['id'],p['bio'])
        for aw in p.get('awards',[]):aw['club']=club(aw['club'])
        p['missingNotes']={**default_notes,**{k:v for k,v in p.get('missingNotes',{}).items() if k not in default_notes and not re.search('[\u4e00-\u9fff]',str(v))}}
        assets=p.get('images',[])+p.get('videos',[])+p.get('audio',[])
        if p.get('portraitAsset'):assets.append(p['portraitAsset'])
        for x in assets:
            if x.get('id')=='lionel-messi_club_2009':x['subjectPoint']=[0.67,0.54]
            kind=x.get('kind');year=x.get('awardYear') or x.get('year');prefix=p['name']+(' · '+str(year) if year else '')
            labels={'portrait':'reference portrait','club':'award-year club photograph','award':'Ballon d’Or ceremony','award_graphic':'official award announcement graphic','trophy':'museum trophy photograph'}
            if kind in labels:x['title']=prefix+' · '+labels[kind]
            if x.get('description') and not x.get('sourceDescription'):x['sourceDescription']=x['description']
            if kind in labels:x['description']=x['title']
            if kind=='portrait':x['note']='Reference portrait. This is not an award-year club photograph or an award-ceremony image.'
            elif kind=='club':x['note']='Club photograph from a verified award year. See the original archive for the date and match context.'
            elif kind=='trophy':x['note']='Museum photograph of the physical trophy. Its capture date differs from the award year; this is not an award-ceremony photograph.'
            elif kind in ['award','award_graphic']:
                x['note']='Local research copy of a publicly accessible official report. No open redistribution licence is asserted.'+(' This is a composed announcement graphic, not a single ceremony photograph.' if kind=='award_graphic' else '')
                x['license']='All rights reserved by the original rights holder; local research copy';x['author']='Official publication; original photographer / agency credited by the source'
            if 'subjectPointNote' in x:x['subjectPointNote']='Curator-marked normalised subject point used to select a segmentation instance. This is not face-identity recognition.'
        if any(x.get('kind')=='club' for x in p.get('images',[])):p['missingNotes']['clubYearImages']='Some verified award-year club photographs are present; not all award years are covered.'
        if any(x.get('kind')=='award' for x in p.get('images',[])):p['missingNotes']['awardImages']='A verified ceremony photograph is present. Refer to its source and rights statement.'
        if p.get('videos'):p['missingNotes']['video']='Verified local video is present; coverage remains incomplete.'
        if p.get('audio'):p['missingNotes']['originalVoice']='See individual clips for verified speaker identity, recording context and duration.'
    for r in a.get('records',[]):
        if r.get('club'):r['club']=club(r['club'])
        if r.get('country'):r['country']=COUNTRIES.get(r['country'],r['country'])
        if r.get('status')=='cancelled':r['name']='Award cancelled';r['reason']='The 2020 Ballon d’Or was cancelled because of the disruption caused by the COVID-19 pandemic.'
    return a

def main():
    p=ROOT/'data'/'archive.json';a=english_archive(json.loads(p.read_text(encoding='utf-8')))
    t=p.with_suffix('.english.tmp');t.write_text(json.dumps(a,ensure_ascii=False,indent=2),encoding='utf-8');t.replace(p)
    # Keep future collection runs in English, including freshly seeded data.
    own=ROOT/'scripts'/'archive_english.py';own.write_text(Path(__file__).read_text(encoding='utf-8').replace("",''),encoding='utf-8')
    collector=ROOT/'scripts'/'collect_archive.py';s=collector.read_text(encoding='utf-8')
    if 'from archive_english import english_archive' not in s:s=s.replace('def save(obj):','def save(obj):\n    from archive_english import english_archive\n    english_archive(obj)')
    collector.write_text(s,encoding='utf-8')
    print('English migration complete:',len(a['players']),'players;',sum(len(p['images']) for p in a['players']),'images preserved')

