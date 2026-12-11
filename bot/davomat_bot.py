"""
Davomat AI qo'ng'iroq boti (bepul)
==================================
Davomat saytidan (Google Sheets) bugun kim kelmaganini o'qiydi va o'quvchi hamda
ota-onasiga sizning Telegram akkauntingizdan OVOZLI QO'NG'IROQ qiladi:
  1) matn sun'iy intellekt ovozida o'qiladi (Microsoft Edge TTS, o'zbekcha, bepul);
  2) qo'ng'iroq ko'tarilsa — xabar eshittiriladi, javobi 15 soniya yozib olinadi
     va sizga («Saqlangan xabarlar»ga) yuboriladi;
  3) ko'tarilmasa / rad etilsa — o'sha odamga ovozli xabar + matn qoldiriladi;
  4) Telegrami yo'q bo'lsa — (sozlamada yoqilgan bo'lsa) USB'dagi Xiaomi orqali SIM qo'ng'iroq;
  5) natija saytning «📋 Qo'ng'iroqlar» bo'limiga va sizga Telegramda hisobot bo'lib keladi.

Qaysi guruh, soat nechada, kimga, nima deyiladi — saytdagi «📞 Telefon raqamlar → 🤖 Bot sozlamasi»dan.
Ishga tushirish: README.md
"""
import asyncio
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
CFG_FILE = HERE / 'config.json'
DONE_FILE = HERE / 'bajarilgan.json'
AUDIO_DIR = HERE / 'audio'
TZ = dt.timezone(dt.timedelta(hours=5))          # Asia/Tashkent
OVOZ = 'uz-UZ-SardorNeural'                       # yoki uz-UZ-MadinaNeural (ayol ovozi)
JAVOB_SONIYA = 15                                 # xabardan keyin javobni necha soniya yozib olish


def now():
    return dt.datetime.now(TZ)


def log(*a):
    print(now().strftime('%H:%M:%S'), *a, flush=True)


# ------------------------------------------------------------------ sozlama
def load_cfg():
    if not CFG_FILE.exists():
        shutil.copy(HERE / 'config.example.json', CFG_FILE)
        print("config.json yaratildi — ichini to'ldirib, botni qayta ishga tushiring.")
        sys.exit(1)
    return json.loads(CFG_FILE.read_text(encoding='utf-8'))


CFG = load_cfg()


# ------------------------------------------------------------------ Davomat API
class Api:
    def __init__(self, url, login, parol):
        self.url, self.login, self.parol, self.token = url, login, parol, None

    def call(self, action, **data):
        if not self.token and action != 'login':
            self.token = self.call('login', login=self.login, parol=self.parol)['token']
        body = json.dumps(dict(data, action=action, token=self.token or '')).encode()
        for urinish in range(3):
            try:
                req = urllib.request.Request(self.url, data=body, method='POST', headers={'Content-Type': 'text/plain'})
                with urllib.request.urlopen(req, timeout=90) as r:
                    j = json.loads(r.read().decode('utf-8'))
                break
            except Exception as e:                   # Google band bo'lsa HTML qaytaradi
                if urinish == 2:
                    raise RuntimeError(f'{action}: server javob bermadi ({e})')
                time.sleep(3)
        if not j.get('ok'):
            if j.get('error') == 'AUTH' and action != 'login':
                self.token = None
                return self.call(action, **data)
            raise RuntimeError(f"{action}: {j.get('error')}")
        return j


API = Api(CFG['api_url'], CFG['login'], CFG['parol'])

# ------------------------------------------------------------------ yordamchilar
KL = dict(zip('абвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ',
              ['a', 'b', 'v', 'g', 'd', 'e', 'yo', 'j', 'z', 'i', 'y', 'k', 'l', 'm', 'n', 'o', 'p', 'r', 's', 't', 'u', 'f', 'x', 's',
               'ch', 'sh', 'sh', '', 'i', '', 'e', 'yu', 'ya', 'o', 'q', 'g', 'h']))


def w_norm(w):
    s = ''.join(KL.get(c, c) for c in w.lower())
    return re.sub(r'[^a-z]', '', s).replace('kh', 'x').replace('h', 'x')


def key2(name):
    return ' '.join(w_norm(w) for w in str(name).split()[:2])


def base_g(g):
    return str(g).strip().split()[0]


OY = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
SON = {'I': 'birinchi', 'II': 'ikkinchi', 'III': 'uchinchi', '1': 'birinchi', '2': 'ikkinchi', '3': 'uchinchi', '4': "to'rtinchi", '5': 'beshinchi', '6': 'oltinchi'}


def para_matn(paralar):
    nom = [SON.get(p, p) for p in paralar]
    if len(nom) == 1:
        return nom[0] + ' para'
    return ', '.join(nom[:-1]) + ' va ' + nom[-1] + ' para'


def ism_qisqa(name):
    return ' '.join(str(name).split()[:2])           # Familiya Ism


def matn_tayyorla(shablon, name, guruh, paralar, sana):
    d = dt.date.fromisoformat(sana)
    return (shablon.replace('{ism}', ism_qisqa(name)).replace('{guruh}', guruh.replace('-', ' ')).replace('{para}', para_matn(paralar))
            .replace('{sana}', f'{d.day}-{OY[d.month - 1]}'))


def done_load():
    try:
        return json.loads(DONE_FILE.read_text(encoding='utf-8'))
    except Exception:
        return {}


def done_save(d):
    bugun = now().date().isoformat()
    d = {k: v for k, v in d.items() if k >= (now().date() - dt.timedelta(days=7)).isoformat() or k == bugun}
    DONE_FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')


def ffmpeg():
    f = shutil.which('ffmpeg')
    if not f:
        raise RuntimeError("ffmpeg topilmadi — README'dagi 1-qadamni bajaring")
    return f


async def tts(text, mp3):
    import edge_tts
    await edge_tts.Communicate(text, OVOZ, rate='-8%').save(str(mp3))


def to_ogg(mp3):
    ogg = mp3.with_suffix('.ogg')
    subprocess.run([ffmpeg(), '-y', '-loglevel', 'error', '-i', str(mp3), '-c:a', 'libopus', '-b:a', '48k', str(ogg)], check=True)
    return ogg


def davomiylik(mp3):
    try:
        out = subprocess.run([ffmpeg(), '-i', str(mp3)], capture_output=True, text=True).stderr
        h, m, s = re.search(r'Duration: (\d+):(\d+):([\d.]+)', out).groups()
        return int(h) * 3600 + int(m) * 60 + float(s)
    except Exception:
        return 25.0


# ------------------------------------------------------------------ SIM (Xiaomi, adb) — tajriba
def adb(*a, timeout=20):
    exe = CFG.get('adb') or shutil.which('adb') or 'adb'
    return subprocess.run([exe, *a], capture_output=True, text=True, timeout=timeout).stdout


async def sim_qongiroq(tel, mp3, uzunlik):
    """Telefondan raqam teriladi; ko'tarilsa — ovoz telefon karnayidan eshittiriladi (Avto-karnay yoqilgan bo'lishi kerak)."""
    if 'device' not in adb('get-state'):
        return 'xato', 'Telefon USB orqali ulanmagan'
    adb('push', str(mp3), '/sdcard/Download/davomat_bot.mp3')
    adb('shell', 'am', 'start', '-a', 'android.intent.action.CALL', '-d', 'tel:' + tel)
    for _ in range(45):                                # 45 soniya kutamiz
        await asyncio.sleep(1)
        st = adb('shell', 'dumpsys', 'telecom')
        if re.search(r'state[=:]\s*ACTIVE', st):
            await asyncio.sleep(1.5)
            adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', 'file:///sdcard/Download/davomat_bot.mp3', '-t', 'audio/mpeg')
            await asyncio.sleep(uzunlik + 2)
            adb('shell', 'input', 'keyevent', 'KEYCODE_ENDCALL')
            return "ko'tardi", 'SIM orqali xabar eshittirildi'
        if not re.search(r'state[=:]\s*(DIALING|CONNECTING|ACTIVE|NEW|SELECT_PHONE_ACCOUNT)', st):
            break
    adb('shell', 'input', 'keyevent', 'KEYCODE_ENDCALL')
    return "ko'tarmadi", 'SIM qo\'ng\'iroq javobsiz'


# ------------------------------------------------------------------ Telegram
class Tg:
    def __init__(self):
        from pyrogram import Client
        from pytgcalls import PyTgCalls, filters
        from pytgcalls.types import StreamEnded
        self.app = Client(str(HERE / 'sessiya'), api_id=int(CFG['tg_api_id']), api_hash=CFG['tg_api_hash'])
        self.calls = PyTgCalls(self.app)
        self.tugadi = {}

        @self.calls.on_update(filters.stream_end())
        async def _end(_, upd: StreamEnded):
            ev = self.tugadi.get(upd.chat_id)
            if ev and upd.stream_type == StreamEnded.Type.AUDIO:
                ev.set()

    async def start(self):
        await self.calls.start()            # birinchi marta: telefon raqam va kodni so'raydi
        me = await self.app.get_me()
        log('Telegram:', me.first_name, me.phone_number)

    async def user_of(self, tel, nom):
        from pyrogram.types import InputPhoneContact
        r = await self.app.import_contacts([InputPhoneContact(tel, nom[:60])])
        return r.users[0].id if r.users else None

    async def qongiroq(self, uid, mp3, uzunlik):
        from pytgcalls.types import MediaStream, CallConfig, RecordStream
        from pytgcalls import exceptions as ex
        ev = asyncio.Event()
        self.tugadi[uid] = ev
        javob = AUDIO_DIR / f'javob_{uid}_{int(time.time())}.mp3'
        try:
            await self.calls.play(uid, MediaStream(str(mp3), video_flags=MediaStream.Flags.IGNORE), config=CallConfig(timeout=40))
        except (ex.TimedOutAnswer,) as e:
            return "ko'tarmadi", None
        except ex.CallDeclined:
            return 'rad etdi', None
        except ex.CallBusy:
            return 'band', None
        except Exception as e:
            return 'xato', f'{type(e).__name__}: {e}'
        try:
            try:
                await self.calls.record(uid, RecordStream(audio=str(javob)))
            except Exception:
                javob = None
            try:
                await asyncio.wait_for(ev.wait(), timeout=uzunlik + 20)
            except asyncio.TimeoutError:
                pass
            await asyncio.sleep(JAVOB_SONIYA if javob else 1)
        finally:
            try:
                await self.calls.leave_call(uid)
            except Exception:
                pass
            self.tugadi.pop(uid, None)
        return "ko'tardi", (javob if javob and javob.exists() and javob.stat().st_size > 4000 else None)


# ------------------------------------------------------------------ asosiy ish
def kelmaganlar(sana, guruhlar):
    """{guruh: {name: [paralar]}} — sababsiz kelmaganlar ('-'), faqat davomati belgilangan darslardan."""
    out = {}
    for d in API.call('day', date=sana).get('darslar', []):
        g = base_g(d['guruh'])
        if g not in guruhlar or not d.get('belgilangan'):
            continue
        m = re.match(r'^\S+\s+(I{1,3})$', d['guruh'])
        para = m.group(1) if m else str(d.get('juftlik') or '')
        for o in API.call('lesson', group=d['guruh'], date=sana).get('oquvchilar', []):
            if str(o.get('s', '')).strip() == '-':
                out.setdefault(g, {}).setdefault(o['name'], [])
                if para and para not in out[g][o['name']]:
                    out[g][o['name']].append(para)
    return out


async def ishla(tg, bot, sana):
    guruhlar = bot.get('guruhlar') or []
    kimga = bot.get('kimga') or ['ota', 'ona']
    yoq = kelmaganlar(sana, guruhlar)
    done = done_load()
    bajarildi = set(done.get(sana, []))
    natijalar = []
    AUDIO_DIR.mkdir(exist_ok=True)
    for g, oquvchilar in yoq.items():
        raq = {key2(x['name']): x for x in API.call('getRaqam', group=g).get('items', [])}
        for name, paralar in oquvchilar.items():
            r = raq.get(key2(name))
            if not r:
                natijalar.append(dict(sana=sana, guruh=g, name=name, kimga='—', raqam='', usul='—', natija="raqam yo'q", izoh="Saytda raqami kiritilmagan"))
                continue
            if r.get('bot') is False:
                continue
            for rol in kimga:
                tel = (r.get(rol) or '').strip()
                k = f'{g}|{key2(name)}|{rol}'
                if not tel or k in bajarildi:
                    continue
                shablon = bot['matn_oquvchi'] if rol == 'oquvchi' else bot['matn_ota']
                text = matn_tayyorla(shablon, name, g, paralar or ['bugungi'], sana)
                mp3 = AUDIO_DIR / f"{sana}_{key2(name).replace(' ', '_')}_{rol}.mp3"
                await tts(text, mp3)
                uzunlik = davomiylik(mp3)
                kim = {'oquvchi': "o'quvchi", 'ota': 'otasi', 'ona': 'onasi', 'boshqa': 'qarindoshi'}[rol]
                kontakt = f"{g.replace('-', '')} {name}" + ('' if rol == 'oquvchi' else f' {kim}')
                rec = dict(sana=dt.date.fromisoformat(sana).strftime('%d.%m.%Y'), guruh=g, name=name, kimga=kim, raqam=tel, usul='Telegram', natija='', izoh='')
                log(f'{g} · {name} · {kim} {tel}')
                try:
                    uid = await tg.user_of(tel, kontakt)
                except Exception as e:
                    uid, rec['izoh'] = None, f'Telegram qidiruv xatosi: {e}'
                if uid:
                    holat, qosh = await tg.qongiroq(uid, mp3, uzunlik)
                    if holat == "ko'tardi":
                        rec['natija'] = "ko'tardi, xabarni eshitdi"
                        if qosh:
                            rec['izoh'] = 'javobi yozib olindi'
                            try:
                                await tg.app.send_audio('me', str(qosh), caption=f'🎙 {g} · {name} — {kim} javobi ({tel})')
                            except Exception:
                                pass
                    else:
                        rec['natija'] = holat
                        if holat == 'xato' and qosh:
                            rec['izoh'] = str(qosh)[:200]
                        if bot.get('ovozli_xabar', True):
                            try:
                                await tg.app.send_voice(uid, str(to_ogg(mp3)))
                                await tg.app.send_message(uid, text)
                                rec['natija'] += ' → ovozli xabar qoldirildi'
                            except Exception as e:
                                rec['izoh'] = f'xabar yuborilmadi: {e}'[:200]
                    await asyncio.sleep(5)
                elif bot.get('sim'):
                    rec['usul'] = 'SIM'
                    holat, izoh = await sim_qongiroq(tel, mp3, uzunlik)
                    rec['natija'], rec['izoh'] = holat, izoh
                    await asyncio.sleep(5)
                else:
                    rec['usul'] = '—'
                    rec['natija'] = "Telegrami yo'q"
                    rec['izoh'] = rec['izoh'] or "qo'lda qo'ng'iroq qiling"
                natijalar.append(rec)
                if rec['natija'] not in ('xato',):
                    bajarildi.add(k)
                done[sana] = sorted(bajarildi)
                done_save(done)
    if natijalar:
        try:
            API.call('botLog', items=natijalar)
        except Exception as e:
            log('botLog xato:', e)
        qator = []
        for x in natijalar:
            belgi = '✅' if "ko'tardi" in x['natija'] else '✉️' if 'ovozli' in x['natija'] else '⚠️'
            tel = f" [{x['raqam']}](tel:{x['raqam']})" if x['raqam'] else ''
            qator.append(f"{belgi} {x['guruh']} · {ism_qisqa(x['name'])} — {x['kimga']}{tel}: {x['natija']}")
        try:
            await tg.app.send_message('me', f"🤖 Davomat boti · {sana}\n\n" + '\n'.join(qator))
        except Exception as e:
            log('hisobot xato:', e)
    log(f'Tayyor: {len(natijalar)} ta yozuv')
    return natijalar


async def main():
    tg = Tg()
    await tg.start()
    if '--hozir' in sys.argv:                      # sinov: hozir bir marta ishlaydi
        bot = API.call('getBot').get('sozlama') or {}
        sana = next((a.split('=')[1] for a in sys.argv if a.startswith('--sana=')), now().date().isoformat())
        await ishla(tg, bot, sana)
        return
    if '--sinov' in sys.argv:                      # sinov: o'zingizga qo'ng'iroq qiladi
        bot = API.call('getBot').get('sozlama') or {}
        mp3 = AUDIO_DIR / 'sinov.mp3'
        AUDIO_DIR.mkdir(exist_ok=True)
        await tts(matn_tayyorla(bot.get('matn_ota', 'Salom, {ism}! Bu sinov.'), 'Sinov Sinovov', '05-25', ['I', 'II'], now().date().isoformat()), mp3)
        tel = next((a.split('=')[1] for a in sys.argv if a.startswith('--tel=')), None)
        if not tel:
            print("Masalan: python davomat_bot.py --sinov --tel=+998901234567"); return
        uid = await tg.user_of(tel, 'Sinov')
        print('Telegram ID:', uid)
        if uid:
            print('Natija:', await tg.qongiroq(uid, mp3, davomiylik(mp3)))
        return
    log("Bot ishlayapti. To'xtatish: Ctrl+C")
    bot, bot_vaqt, bajarilgan_slot = {}, 0, set()
    while True:
        try:
            if time.time() - bot_vaqt > 300:
                bot = API.call('getBot').get('sozlama') or {}
                bot_vaqt = time.time()
            t = now()
            if bot.get('yoniq') and t.weekday() < 6:
                for v in re.findall(r'\d{1,2}:\d{2}', bot.get('vaqtlar', '')):
                    h, m = map(int, v.split(':'))
                    slot = f'{t.date()} {v}'
                    boshlash = t.replace(hour=h, minute=m, second=0, microsecond=0)
                    if slot not in bajarilgan_slot and boshlash <= t < boshlash + dt.timedelta(minutes=50):
                        bajarilgan_slot.add(slot)
                        log('Tekshirish:', slot)
                        await ishla(tg, bot, t.date().isoformat())
        except Exception as e:
            log('Xato:', e)
        await asyncio.sleep(30)


if __name__ == '__main__':
    asyncio.run(main())
