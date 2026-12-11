# 🤖 Davomat AI qo'ng'iroq boti (bepul)

Davomat saytidan bugun kim **sababsiz kelmagan**ini o'qiydi va o'quvchiga hamda ota-onasiga
**sizning Telegram akkauntingizdan ovozli qo'ng'iroq** qiladi. Gapni sun'iy intellekt ovozi
(o'zbekcha, Microsoft Edge TTS) aytadi. Hech qanday pullik xizmat kerak emas.

| Holat | Bot nima qiladi |
|---|---|
| Telegram bor, ko'tardi | Xabar eshittiriladi, keyin javobi **15 soniya yozib olinadi** va sizga yuboriladi |
| Ko'tarmadi / rad etdi / band | Ovozli xabar + matn qoldiriladi |
| Telegrami yo'q | Hisobotda «qo'lda qo'ng'iroq qiling» (yoki sozlamada yoqilsa — Xiaomi orqali SIM qo'ng'iroq, tajriba) |

Har kuni hisobot sizga Telegram «Saqlangan xabarlar»ga va saytdagi **☰ → 📞 Telefon raqamlar → 📋 Qo'ng'iroqlar**ga keladi.
Bir o'quvchining bir odamiga bir kunda faqat bir marta qo'ng'iroq qilinadi.

## Sozlash (bir marta)

1. **Python 3.11+** (python.org, o'rnatishda «Add to PATH» belgisi) va **ffmpeg**
   (`ishga_tushir.bat` yo'q bo'lsa o'zi o'rnatadi).
2. **Telegram API kaliti:** https://my.telegram.org → «API development tools» → istalgan nom bilan ilova yarating →
   `api_id` va `api_hash` ni oling.
3. `config.example.json` ni `config.json` deb nusxalang va to'ldiring: saytga kirish logini/paroli, `tg_api_id`, `tg_api_hash`.
4. Saytda: **☰ → 📞 Telefon raqamlar** — raqamlarni kiriting (yoki telefondan eksport qilingan `.vcf` ni yuklang) →
   **🤖 Bot sozlamasi** — «Bot yoqilgan», guruhlar, soatlar, kimga → Saqlash.
5. `ishga_tushir.bat` ni ikki marta bosing. Birinchi marta Telegram raqamingiz va kelgan kodni so'raydi
   (sessiya `sessiya.session` faylida qoladi — uni hech kimga bermang).

## Sinov

```
ishga_tushir.bat --sinov --tel=+998XXXXXXXXX     ← shu raqamga (masalan, o'zingizning ikkinchi raqamingizga) sinov qo'ng'irog'i
ishga_tushir.bat --hozir                          ← bugungi kelmaganlarga hoziroq qo'ng'iroq
ishga_tushir.bat --hozir --sana=2026-12-11        ← boshqa kun uchun
```

Oddiy ishga tushirilganda bot kompyuter yoniq turguncha ishlaydi va saytdagi soatlarda (Dush–Shan) o'zi tekshiradi.
Kompyuter yoqilganda o'zi boshlansin desangiz: `Win+R` → `shell:startup` → `ishga_tushir.bat` ga yorliq qo'ying.

## Eslatmalar

- Qo'ng'iroqlar **sizning Telegram akkauntingizdan** ketadi. Kuniga juda ko'p notanish raqamga qo'ng'iroq qilish
  Telegram cheklovlariga olib kelishi mumkin — bir guruh uchun bu muammo emas.
- Ba'zi odamlar Telegram'da «Qo'ng'iroqlar: hech kim» qilib qo'ygan — ularga ovozli xabar qoldiriladi.
- Raqam Telegram'da topilsa, telefoningiz kontaktlariga «0525 … / 0526 … otasi» ko'rinishida qo'shiladi.
- **SIM rejimi (tajriba):** Xiaomi USB orqali ulangan, «USB orqali tuzatish» yoqilgan bo'lishi kerak. Ovoz
  ko'tarilgach telefon karnayidan eshittiriladi — telefon sozlamasida qo'ng'iroqda karnayni avtomatik yoqishni qo'ying.
  Sifati Telegram qo'ng'irog'idek yaxshi emas.
- Ovozni ayolnikiga almashtirish: `davomat_bot.py` dagi `OVOZ = 'uz-UZ-MadinaNeural'`.
