"""One bounded second pass against different official archive pages."""
import sys
import collect_official_video as base
base.STAGE=base.BASE/'official_video_extra'
base.SOURCES=[
 ('karim-benzema','benzema-clasico-2017',2017,'Karim Benzema and Luis Suárez · El Clásico comparison','https://www.laliga.com/en-GB/videos/el-clasico-uno-x-uno-benzema-vs-luis-suarez'),
 ('karim-benzema','benzema-neto-2017',2017,'Karim Benzema · A chance saved by Neto','https://www.laliga.com/en-GB/videos/neto-keeps-out-benzema-in-this-weeks-dontcrackunderpressuremoment'),
 ('luis-figo','figo-archive-2015',2015,'Luís Figo · Archive quiz feature','https://www.laliga.com/en-GB/videos/quiz-figo'),
]
if __name__=='__main__':
 base.install() if '--install' in sys.argv else base.prepare()
