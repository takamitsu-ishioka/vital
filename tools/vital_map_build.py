"""The map of vital as one SVG on stdout. See vital_map_build.sh. Not to be run by itself."""
import re, sys
from pathlib import Path

ROOT = Path(sys.argv[1])
# Written by hand: what each thing is, in a few words. Everything else about it is read from the repository.
SAYS = {"link": "バンドと話す手順", "hichain": "バンドの認証", "huawei": "通信の形", "records": "記録の読み方", "stress": "自動ストレスの開始", "box": "暗号と署名",
        "clinic": "気づきの規則", "inbox": "受け取り・保存", "qr": "招待の QR コード"}
PHONE = {"band": "患者", "band_dev": "開発者"}
PC = {"clinic": "患者の一覧", "live": "1 人の記録・今の心拍"}
ORDER = ["link", "hichain", "clinic", "inbox", "huawei", "records", "stress", "qr", "box"]

def uses(pages): # the scripts that these pages load
    return {n for p in pages for n in re.findall(r'<script src="([a-z_]+)\.js', (ROOT / "web" / (p + ".html")).read_text(encoding="utf8"))}

def same(what, there, known):
    if there != known: sys.exit(f"vital_map_build: {what}: without a description {sorted(there - known)}, described but not there {sorted(known - there)}. Next: correct vital_map_build.py")

same("pages", {p.stem for p in (ROOT / "web").glob("*.html")}, set(PHONE) | set(PC))
same("scripts", {p.stem for p in (ROOT / "web").glob("*.js")}, set(SAYS))
phone, pc = uses(PHONE), uses(PC)
same("scripts in the pages", phone | pc, set(SAYS))
for f in ("server/vital_box.py", "app/bluetooth.js", "app/vital_app_build.sh", "tests", "tools"):
    if not (ROOT / f).exists(): sys.exit(f"vital_map_build: {f} is not there. Next: correct vital_map_build.py")
if max(len(phone), len(pc)) > 6: sys.exit("vital_map_build: more than 6 parts in one place. Next: make room in vital_map_build.py")

def parts(x, w, step, names):
    for i, n in enumerate(sorted(names, key=ORDER.index)): part(x + i % 2 * step, 692 + i // 2 * 68, w, n + ".js", SAYS[n], n in phone and n in pc)

o=[]; G,GF,GR,GRF,B,BF="#0b7a43","#e3f5ea","#7b8480","#f1f3f2","#2456b8","#e8effc"
def box(x,y,w,h,stroke,fill,sw=2,dash="",r=12): o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {"stroke-dasharray="+chr(34)+dash+chr(34) if dash else ""}/>')
def t(x,y,s,size=20,c="#1c2421",b=False,a="start"): o.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{c}" text-anchor="{a}" {"font-weight="+chr(34)+"700"+chr(34) if b else ""}>{s}</text>')
def part(x,y,w,name,what,shared=False,h=58,dash=""):
    box(x,y,w,h,G,"#fff",1.5,dash,8); t(x+12,y+24,name+(" ★" if shared else ""),19,G,True); t(x+12,y+47,what,16)
def gray(x,y,w,h,a,b=""):
    box(x,y,w,h,GR,"#fff",1.5,"",8); t(x+12,y+25,a,18,"#4a524e",True); b and t(x+12,y+48,b,16,"#4a524e")
def arrow(d,c="#1c2421",both=False,dash=""): o.append(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="3" marker-end="url(#e{c[1:]})" {"marker-start="+chr(34)+"url(#s"+c[1:]+")"+chr(34) if both else ""} {"stroke-dasharray="+chr(34)+dash+chr(34) if dash else ""}/>')
def label(x,y,s,c="#1c2421",a="middle",size=17):
    w=sum(size if ord(k)>255 else size*.56 for k in s)+12; x0=x-w/2 if a=="middle" else x-6
    o.append(f'<rect x="{x0}" y="{y-size}" width="{w}" height="{size+8}" fill="#fff"/>'); t(x,y,s,size,c,True,a)
t(30,48,"JibunDevVital（vital）の全体と、責務の境界",34,b=True)
for x,c,f,s,d,w in[(30,G,"#fff","JibunDevVital = 参照実装",'9 6',3),(400,GR,GRF,"ほかの人・物の責務",'',2),(720,B,BF,"JibunDev = 開発主体",'',3)]:
    box(x,68,40,28,c,f,w,d,6); t(x+52,90,s,20)
t(1370,90,"★ = スマホと PC で同じ部品",16,G,True,"end")
# whose duty: the one thing to be read even if nothing else is
box(20,120,1360,104,G,GF,6); t(44,162,"【責務分界】 JibunDevVital は、すべて参照実装である。",28,G,True); t(44,202,"サーバーも、スマホも、病院の PC も、ユーザー（病院）が自分で立て、自分で運用する。改変は自由（AGPL-3.0 の範囲で）。",20,b=True)
o.append('<g transform="translate(0,124)">')
# broad
box(20,120,1360,1010,"#1c2421","#fff",3,"14 8",18); t(44,156,"vital（広義）= 患者の記録が医師に届くまでの、動いている仕組み全体",24,b=True)
gray(60,186,460,66,"バンド（HUAWEI Band 11）","測る・表示する・精度 … メーカーの責務"); 
gray(880,186,470,66,"病院の人（医師・看護師）","見て判断する。機種と使い方を決める")
# devices
for x,w,n,s in[(60,460,"スマホ（Android）","持ち主 = 患者"),(560,280,"サーバー","持ち主 = 病院"),(880,470,"病院の PC","持ち主 = 病院")]:
    box(x,350,w,750,GR,GRF,2); t(x+16,382,n,23,b=True); t(x+w-16,382,s,16,"#4a524e",a="end")
# phone
gray(76,398,428,58,"Android・Chrome","Bluetooth、画面、保存場所")
box(76,472,428,520,G,"#fff",3,"9 6")
t(92,502,"入口（使う人ごとに 1 つ）",17,G,True)
for i,(n,what) in enumerate(PHONE.items()): part(90+i*206,512,196,n+".html",what)
box(90,580,402,72,G,"#fff",1.5,"",8); t(102,606,"Android アプリ",19,G,True); t(102,632,"band.html を包む Java の薄い層 + bluetooth.js",16)
t(92,682,"部品",17,G,True)
parts(90, 196, 206, phone)
t(92,922,"押したときだけ送る。名前は送らない",17); t(92,950,"開発者のページからは、どこにも送らない",17)
gray(76,1008,428,76,"患者のデータ","測った値・バンドの合鍵・署名の鍵")
# server
gray(576,398,248,58,"Linux・Caddy","HTTPS、ファイルを配る")
box(576,472,248,520,G,"#fff",3,"9 6"); t(592,502,"入口",17,G,True)
part(590,512,220,"web/ のページ","画面と部品を配る"); t(592,682,"部品",17,G,True)
part(590,692,220,"vital_box.py","箱を預かる・渡す"); 
for i,s in enumerate(["鍵も名前も値も","知らない。","書けるのは、","合言葉を持つ","スマホと PC だけ"]): t(592,790+i*27,s,17)
gray(576,1008,248,76,"暗号の箱","サーバーには読めない形")
# pc
gray(896,398,438,58,"Windows・Chrome","画面、保存場所")
box(896,472,438,520,G,"#fff",3,"9 6"); t(912,502,"入口",17,G,True)
for i,(n,what) in enumerate(PC.items()): part(910+i*210,512,202,n+".html",what)
t(912,682,"部品",17,G,True)
parts(910, 202, 210, pc)
t(912,922,"数えたことだけを出す",17); t(912,950,"病名は出さない。言うのは人",17)
gray(896,1008,438,76,"患者のデータ","記録・読むための秘密鍵・人とバンドの対応表")
# flow
arrow("M290,254 V346",both=True); label(300,310,"Bluetooth",a="start")
arrow("M1100,350 V322 H430 V346"); label(760,328,"招待（QR コード）")
arrow("M1160,346 V256"); label(1170,310,"見る",a="start")
arrow("M508,600 H572"); arrow("M828,600 H892"); label(700,607,"暗号にした記録",size=18)
# jibundev
box(20,1190,1360,290,GR,"#fff",2,"4 6",18); t(44,1224,"作る場",24,b=True); box(40,1238,304,232,B,BF,4); t(192,1262,"JibunDev（玉ねぎ）= 開発主体",18,B,True,"middle"); t(716,1226,"作る・確かめる・配る。動いている vital からは呼ばれない",19,b=True)
def blue(x,y,w,h,a,b): box(x,y,w,h,B,"#fff",1.5,"",8); t(x+12,y+26,a,19,B,True); t(x+12,y+50,b,16)
for r,fill,name in((96,"#d3e0f8","PLATON"),(73,"#b9cef3","Ghost"),(50,"#9ab8ec","LLint"),(27,"#7ba1e4","世界")):
    o.append(f'<circle cx="192" cy="1369" r="{r}" fill="{fill}" stroke="{B}" stroke-width="1.5"/>'); t(192,1369-r+17 if r>27 else 1366,name,14,"#12306e",True,"middle")
t(192,1383,"モデル",14,"#12306e",True,"middle")
arrow("M292,1440 H368",B); t(320,1428,"開発",16,B,True,"middle")
box(372,1246,640,216,G,"#fff",3,"9 6"); t(390,1276,"vital のリポジトリの中の、作るときだけ使う部分",18,G,True)
part(390,1290,194,"tests/","偽のバンドで検査"); part(594,1290,194,"tools/","サーバーの用意"); part(798,1290,198,"vital_app_build.sh","アプリの組み立て")
t(390,1382,"患者にも病院にも届かない。書き換えたい人だけが使う。",17); t(390,1410,"（AGPL-3.0。JibunDev でなくても、Linux があれば使える）",17)
gray(1040,1246,314,64,"Gadgetbridge","読んで学んだ相手（AGPL-3.0）"); gray(1040,1322,314,64,"Android SDK・JDK","アプリを組み立てる道具"); 
blue(1040,1398,314,64,"山田 + Claude Code","決める人と、作る相棒")
arrow("M700,1244 V1088",B); label(712,1162,"見本のサーバーに配置",B,"start"); arrow("M480,1244 V1160 H290 V1104",B); t(276,1165,"アプリを渡す",17,B,True,"end")
o.append("</g>")
defs="".join(f'<marker id="e{c}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0L10,5L0,10z" fill="#{c}"/></marker><marker id="s{c}" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M10,0L0,5L10,10z" fill="#{c}"/></marker>' for c in("1c2421","2456b8"))
svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 1624" width="1400" height="1624" font-family="\'Yu Gothic UI\',\'Noto Sans JP\',\'Noto Sans CJK JP\',sans-serif"><defs>{defs}</defs><rect width="1400" height="1624" fill="#fff"/>{"".join(o)}</svg>'
sys.stdout.reconfigure(encoding="utf8"); print(svg)
