"""Download public official MP4 features, prepare short clips, retain provenance.

Run in the authorised executor:
  python collect_official_video.py
The result is staged under research/official_video. Inspect contact-sheet.jpg,
then run `python collect_official_video.py --install` to merge verified clips.
No authentication, DRM removal, or third-party mirrors are used.
"""
from pathlib import Path
import argparse,hashlib,html,json,re,shutil,subprocess,sys,time
import requests,cv2,imageio_ffmpeg
from PIL import Image,ImageOps,ImageDraw

ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'research'
STAGE=BASE/'official_video'
SOURCES=[
 ('luka-modric','modric-2018',2018,'Luka Modrić · Ballon d’Or season highlights','https://www.laliga.com/en-GB/videos/2018-12-03_18-44-12_modric-balon-de-oro-hd-1-mp4'),
 ('lionel-messi','messi-2019',2019,'Lionel Messi · A season in one minute','https://www.laliga.com/es-GB/videos/la-temporada-de-messi-en-un-minuto'),
 ('cristiano-ronaldo','cristiano-2017',2017,'Cristiano Ronaldo · 2017 player-of-the-year highlights','https://www.laliga.com/en-GB/videos/cristiano-ronaldo-named-the-best-mens-player-2017'),
 ('ronaldinho','ronaldinho-clasico-2005',2005,'Ronaldinho · El Clásico goal, 2005/06','https://www.laliga.com/en-GB/videos/yqXDjrPGMVo'),
 ('ronaldo','ronaldo-legends',2019,'Ronaldo Nazário · LaLiga Legends','https://www.laliga.com/en-US/videos/rm03zc10_w0'),
 ('karim-benzema','benzema-2022',2022,'Karim Benzema · Celebrating the Ballon d’Or with a goal','https://www.laliga.com/videos/benzema-celebra-con-un-gol-su-ballon-dor'),
 ('lionel-messi','messi-five-2019',2019,'Lionel Messi · Barcelona score five','https://www.laliga.com/en-GB/videos/messi-shines-as-barca-hit-five'),
]

def duration(p):
    cap=cv2.VideoCapture(str(p));fps=cap.get(cv2.CAP_PROP_FPS);count=cap.get(cv2.CAP_PROP_FRAME_COUNT);cap.release()
    return count/fps if fps else 0

def prepare():
    for d in ['originals','clips','posters']: (STAGE/d).mkdir(parents=True,exist_ok=True)
    s=requests.Session();s.headers['User-Agent']='BallonDorClassArchive/1.0 (local educational archive; original source and rights retained)'
    rows=[];tiles=[]
    for pid,cid,year,title,page in SOURCES:
        item={'playerId':pid,'id':cid,'source':page,'title':title,'year':year}
        try:
            original=STAGE/'originals'/(cid+'.mp4')
            if cid=='modric-2018' and (ROOT/'research/originals/modric-laliga-2018.mp4').exists():
                shutil.copyfile(ROOT/'research/originals/modric-laliga-2018.mp4',original)
                media='https://assets.laliga.com/assets/streaming/2018-12-03_18-44-12_modric-balon-de-oro-hd--1-.mp4'
            else:
                r=s.get(page,timeout=35);r.raise_for_status()
                text=html.unescape(r.text.replace('\\/','/'))
                urls=list(dict.fromkeys(re.findall(r'https://assets\.laliga\.com/[^\s<>"\\]+\.mp4',text)))
                if len(urls)!=1:raise ValueError('No unique public MP4 in official page; candidates='+str(len(urls)))
                media=urls[0]
                if not original.exists():
                    with s.get(media,stream=True,timeout=90) as response:
                        response.raise_for_status()
                        with original.open('wb') as f:
                            for chunk in response.iter_content(1024*1024):f.write(chunk)
            d=duration(original)
            if d<30:raise ValueError('Source is shorter than 30 seconds: '+str(round(d,2)))
            target_duration=35 if cid=='modric-2018' else min(d,45)
            output=STAGE/'clips'/(cid+'.mp4')
            subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-y','-i',str(original),'-t',str(target_duration),'-vf','scale=min(1280\\,iw):-2','-c:v','libx264','-preset','fast','-crf','21','-c:a','aac','-b:a','128k','-movflags','+faststart',str(output)],capture_output=True,check=True)
            cap=cv2.VideoCapture(str(output));row=Image.new('RGB',(1200,210),'#eee');draw=ImageDraw.Draw(row);draw.text((8,8),cid,fill='black')
            for n,t in enumerate([4,target_duration*.35,target_duration*.6,target_duration*.85]):
                cap.set(cv2.CAP_PROP_POS_MSEC,t*1000);ok,frame=cap.read()
                if ok:
                    im=Image.fromarray(cv2.cvtColor(frame,cv2.COLOR_BGR2RGB));im=ImageOps.contain(im,(300,170));row.paste(im,(n*300,32))
                    if n==1:im.save(STAGE/'posters'/(cid+'.jpg'))
            cap.release();tiles.append(row)
            item.update(status='ready',file=str(output),posterFile=str(STAGE/'posters'/(cid+'.jpg')),originalUrl=media,duration=round(duration(output),3),originalDuration=round(d,3),clipStart=0,sha256=hashlib.sha256(output.read_bytes()).hexdigest(),kind='video',author='LALIGA',license='All rights reserved by LALIGA and original rights holders; local research excerpt',licenseUrl=page,note='Authentic official football footage, excerpted locally. Release year is not asserted as the capture year of every shot. Commentary or music is not represented as the player’s own voice.')
            item['contentType']='match_highlights'
            if cid=='figo-archive-2015':
                item.update(contentType='interview',note='Authentic official on-camera archive quiz with Luís Figo, excerpted locally. This is an interview feature, not match footage. The source contains original Spanish-language speech and captions; the archive catalogue is in English.')
            print('READY',cid,item['duration'],flush=True)
        except Exception as e:item.update(status='missing',reason=str(e)[:400]);print('MISSING',cid,str(e)[:180],flush=True)
        rows.append(item);(STAGE/'manifest.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2),encoding='utf-8');time.sleep(1)
    if tiles:
        sheet=Image.new('RGB',(1200,210*len(tiles)),'white')
        for n,tile in enumerate(tiles):sheet.paste(tile,(0,n*210))
        sheet.save(STAGE/'contact-sheet.jpg')

def install():
    rows=json.loads((STAGE/'manifest.json').read_text(encoding='utf-8'));path=ROOT/'data/archive.json';a=json.loads(path.read_text(encoding='utf-8'));players={p['id']:p for p in a['players']}
    for r in rows:
        if r['status']!='ready':continue
        dest=ROOT/'public/media/video'/Path(r['file']).name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(r['file'],dest)
        poster=ROOT/'public/media/video'/Path(r['posterFile']).name;shutil.copyfile(r['posterFile'],poster)
        asset={k:v for k,v in r.items() if k not in ['playerId','file','posterFile']};asset.update(url='/media/video/'+dest.name,poster='/media/video/'+poster.name)
        p=players[r['playerId']];p['videos']=[v for v in p['videos'] if v['id']!=r['id']]+[asset];p['availability']['video']='partial';p['missingNotes']['video']='Verified local official video excerpts are available. The full career and every award year are not covered.'
    a['meta']['localCounts'].update(videos=sum(len(p['videos']) for p in a['players']),audio=sum(len(p['audio']) for p in a['players']))
    temp=path.with_suffix('.media.tmp');temp.write_text(json.dumps(a,ensure_ascii=False,indent=2),encoding='utf-8');temp.replace(path)
    research=ROOT/'research'/(STAGE.name+'_manifest.json');research.write_text(json.dumps(rows,ensure_ascii=False,indent=2),encoding='utf-8')
    print('Installed videos:',a['meta']['localCounts']['videos'])

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--install',action='store_true');args=parser.parse_args()
    install() if args.install else prepare()
