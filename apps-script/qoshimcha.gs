/* ===============================================================
 *  Davomat API — QO'SHIMCHA AMALLAR
 *    addStudent    — guruh ro'yxati oxiriga o'quvchi qo'shish
 *    removeStudent — o'quvchini ro'yxatdan o'chirish (nusxasi «Arxiv» varag'iga)
 *    moveStudent   — o'quvchini boshqa guruhga o'tkazish (yangi guruhga qo'shiladi, eskisidan o'chiriladi)
 *    getMeta / saveMeta — yetakchi/sardor va izohlar
 *    getFanlar / saveFan / delFan — qo'shimcha fanlar va ularning baho jurnali («Fanlar» varag'i, 18.11.2026)
 *    getRaqam / saveRaqam — o'quvchi va ota-ona telefon raqamlari («Raqamlar» varag'i, 11.12.2026)
 *    getBot / saveBot / botLog / getBotLog — AI qo'ng'iroq boti sozlamasi va natijalari («Bot» va «Qo'ng'iroqlar» varaqlari)
 *    AMALIYOT (12.12.2026): o'quvchi o'zi kiradi (amaliyot.html) — amaliyot joyi, kameradan rasm, joylashuv (faqat Toshkent sh./viloyati)
 *      talaba_ (tokensiz, o'quvchi login/paroli bilan): amLogin, amSend   — «Amaliyot login» va «Amaliyot» varaqlari
 *      o'qituvchi (token bilan): amList (kun bo'yicha), amStudent (o'quvchi profili), amFoto (to'liq rasm), amLogins
 *      Code.gs → doPost ichida, login qatoridan keyin, tokenTekshir_ dan OLDIN:
 *          const tb = talaba_(a, req); if (tb) return javob_(tb);
 *  Apps Script loyihasida "qoshimcha.gs" fayli sifatida turadi (17.10.2026 da joylangan, 05.11.2026 va 22.11.2026 yangilangan).
 *  Code.gs → doPost ichida, tokenTekshir_ dan keyin:
 *      const q = qoshimcha_(a, req); if (q) return javob_(q);
 *  Sizdagi yordamchilar ishlatiladi: guruhVaraq_, sarlavhaQator_, oquvchilar_, formulalar_, master_, gid_
 * =============================================================== */

function qoshimcha_(a, req) {
  if (a === 'addStudent')    return qulf_(() => oquvchiQosh0_(req.group, req.name));
  if (a === 'removeStudent') return qulf_(() => oquvchiOchir0_(req.group, req.r, req.name, "o'chirildi", ''));
  if (a === 'moveStudent')   return qulf_(() => oquvchiKochir0_(req));
  if (a === 'getMeta')       return izohOl_(req.group);
  if (a === 'saveMeta')      return qulf_(() => izohSaqla0_(req));
  if (a === 'getFanlar')     return fanlarOl_();
  if (a === 'saveFan')       return qulf_(() => fanSaqla0_(req));
  if (a === 'delFan')        return qulf_(() => fanOchir0_(req));
  if (a === 'getRaqam')      return raqamOl_(req.group);
  if (a === 'saveRaqam')     return qulf_(() => raqamSaqla0_(req));
  if (a === 'getBot')        return botOl_();
  if (a === 'saveBot')       return qulf_(() => botSaqla0_(req));
  if (a === 'botLog')        return qulf_(() => botLogYoz0_(req));
  if (a === 'getBotLog')     return botLogOl_(req.date);
  if (a === 'amList')        return amRoyxat_(req.date);
  if (a === 'amStudent')     return amOquvchi_(req.name);
  if (a === 'amFoto')        return amFoto_(req.row);
  if (a === 'amLogins')      return { items: amLoginlar_().map(x => ({ login: x.login, name: x.name, korxona: x.korxona })) };
  return null;
}
function qulf_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
const ismTeng_ = (a, b) => String(a || '').replace(/\s+/g, ' ').trim().toLowerCase() === String(b || '').replace(/\s+/g, ' ').trim().toLowerCase();

/* ---- Yangi o'quvchi: guruh jadvalining oxiriga qator qo'shadi ---- */
function oquvchiQosh0_(gid, name) {
  name = String(name || '').trim();
  if (!name) throw new Error("Ism bo'sh");
  const sh = guruhVaraq_(gid);
  const values = sh.getDataRange().getValues();
  const hr = sarlavhaQator_(values);
  const list = oquvchilar_(values, hr);
  if (list.some(o => ismTeng_(o.name, name))) throw new Error("Bu o'quvchi ro'yxatda bor: " + name);
  let row, n;
  if (list.length) {
    const prevRow = list[list.length - 1].r + 1;          // 1-based sheet row of last student
    sh.insertRowAfter(prevRow);                           // format row above'dan meros bo'ladi, pastdagi narsalar suriladi
    row = prevRow + 1;
    n = (Number(list[list.length - 1].n) || list.length) + 1;
  } else { row = hr + 2; n = 1; }
  sh.getRange(row, 1, 1, 2).setValues([[n, name]]);
  sh.getRange(row, 3, 1, Math.max(sh.getLastColumn() - 2, 3)).clearContent();
  try { formulalar_(sh, sh.getDataRange().getValues(), hr, list.length + 1); } catch (e) {}
  return { r: row - 1, n: n, name: name };
}

/* ---- O'quvchini o'chirish: qatorini Arxivga ko'chiradi, keyin guruh jadvalidan o'chiradi ----
 *  r — saytdagi qator raqami (0 dan), name — tekshirish uchun F.I.Sh. (qator surilgan bo'lsa ism bo'yicha topiladi) */
function oquvchiOchir0_(gid, r, name, amal, qayerga) {
  const sh = guruhVaraq_(gid);
  const values = sh.getDataRange().getValues();
  const hr = sarlavhaQator_(values);
  const list = oquvchilar_(values, hr);
  const o = list.find(x => x.r === Number(r) && ismTeng_(x.name, name)) || list.find(x => ismTeng_(x.name, name));
  if (!o) throw new Error("O'quvchi topilmadi: " + name + ' (' + gid + ')');
  const row = o.r + 1, nc = sh.getLastColumn();

  // 1) Arxiv: guruh sarlavhasi + o'quvchining butun qatori (ko'rinishdagi qiymatlar)
  const disp = sh.getRange(1, 1, Math.max(row, hr + 1), nc).getDisplayValues();
  arxivYoz_(gid, amal, qayerga, disp[hr], disp[o.r]);

  // 2) Guruh jadvalidan qatorni o'chirish
  sh.deleteRow(row);

  // 3) Pastdagilarning T/r raqamini bittaga kamaytirish (A ustunida formula bo'lsa — tegilmaydi)
  const keyin = list.filter(x => x.r > o.r);
  if (keyin.length && String(o.n) !== '' && !isNaN(Number(o.n)) && keyin.every(x => String(x.n) !== '' && !isNaN(Number(x.n)))) {
    const first = keyin[0].r, last = keyin[keyin.length - 1].r;   // o'chirilgandan keyin ular 1-based qator = x.r da
    const rng = sh.getRange(first, 1, last - first + 1, 1);
    if (!rng.getFormulas().some(f => f[0])) {
      const cur = rng.getValues();
      keyin.forEach(x => { cur[x.r - first][0] = Number(x.n) - 1; });
      rng.setValues(cur);
    }
  }
  if (list.length > 1) { try { formulalar_(sh, sh.getDataRange().getValues(), hr, list.length - 1); } catch (e) {} }

  // 4) Izoh varag'idagi qator raqamlarini surish
  const iz = izohSur_(gid, o.r);
  return { ok: true, r: o.r, n: o.n, name: o.name, izoh: iz };
}

/* ---- Boshqa guruhga o'tkazish: yangi guruh oxiriga qo'shadi, eskisidan o'chiradi (Arxivda qoladi) ---- */
function oquvchiKochir0_(req) {
  const from = String(req.group || '').trim(), to = String(req.target || '').trim(), name = String(req.name || '').trim();
  if (!to) throw new Error('Qaysi guruhga o\'tkazish tanlanmagan');
  if (gid_(to) === gid_(from)) throw new Error("O'quvchi allaqachon shu guruhda");
  let add;
  try { add = oquvchiQosh0_(to, name); }
  catch (e) { if (!/ro'yxatda bor/.test(e.message)) throw e; add = { mavjud: true, name: name }; }   // yangi guruhda bor bo'lsa — faqat eskisidan o'chiramiz
  const del = oquvchiOchir0_(from, req.r, name, "o'tkazildi", to);
  // Izohni yangi guruhga ko'chiramiz (vazifa — yetakchi/sardor — eski guruhda qoladi, ya'ni o'chadi)
  if (del.izoh && del.izoh.izoh && add.r != null) izohSaqla0_({ group: to, r: add.r, name: name, rol: '', izoh: del.izoh.izoh });
  return { ok: true, r: del.r, n: del.n, name: del.name, target: { guruh: to, r: add.r, n: add.n, mavjud: !!add.mavjud } };
}

/* ---- Arxiv varag'i (boshqaruv faylida): o'chirilgan / o'tkazilgan o'quvchilar ---- */
function arxivYoz_(gid, amal, qayerga, sarlavha, qator) {
  const ss = master_();
  let sh = ss.getSheetByName('Arxiv');
  if (!sh) {
    sh = ss.insertSheet('Arxiv');
    sh.getRange(1, 1, 1, 6).setValues([['Vaqt', 'Guruh', 'Amal', 'Qaysi guruhga', 'T/r', 'F.I.Sh. va guruh jadvalidagi qatori →']]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.setColumnWidth(6, 260);
  }
  const vaqt = Utilities.formatDate(new Date(), 'Asia/Tashkent', 'dd.MM.yyyy HH:mm');
  const rows = [[vaqt, gid, 'sarlavha', ''].concat(sarlavha || []), [vaqt, gid, amal, qayerga || ''].concat(qator || [])];
  const w = Math.max(rows[0].length, rows[1].length);
  rows.forEach(x => { while (x.length < w) x.push(''); });
  if (sh.getMaxColumns() < w) sh.insertColumnsAfter(sh.getMaxColumns(), w - sh.getMaxColumns());
  const at = sh.getLastRow() + 1;
  sh.getRange(at, 1, 2, w).setValues(rows);
  sh.getRange(at, 1, 1, w).setFontColor('#888888').setFontStyle('italic');
  sh.getRange(at + 1, 1, 1, 6).setFontWeight('bold');
}

/* ---- Izoh varag'i (boshqaruv faylida): Guruh | Qator | F.I.Sh. | Rol | Izoh | Yangilangan ---- */
function izohVaraq_() {
  const ss = master_();
  let sh = ss.getSheetByName('Izoh');
  if (!sh) {
    sh = ss.insertSheet('Izoh');
    sh.getRange(1, 1, 1, 6).setValues([['Guruh', 'Qator', 'F.I.Sh.', 'Rol', 'Izoh', 'Yangilangan']]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.setColumnWidth(3, 260); sh.setColumnWidth(5, 380);
  }
  return sh;
}
function izohOl_(gid) {
  const v = izohVaraq_().getDataRange().getValues();
  const items = [];
  for (let i = 1; i < v.length; i++) {
    if (gid_(v[i][0]) !== String(gid).trim()) continue;
    items.push({ r: Number(v[i][1]), name: String(v[i][2] || ''), rol: String(v[i][3] || ''), izoh: String(v[i][4] || '') });
  }
  return { items: items };
}
function izohSaqla0_(req) {
  const sh = izohVaraq_();
  const v = sh.getDataRange().getValues();
  let row = -1;
  for (let i = 1; i < v.length; i++) if (gid_(v[i][0]) === String(req.group).trim() && Number(v[i][1]) === Number(req.r)) { row = i + 1; break; }
  if (!req.rol && !req.izoh) { if (row > 0) sh.deleteRow(row); return { ok: true, deleted: row > 0 }; }
  const vals = [[String(req.group), Number(req.r), String(req.name || ''), String(req.rol || ''), String(req.izoh || ''), new Date()]];
  if (row > 0) sh.getRange(row, 1, 1, 6).setValues(vals); else sh.appendRow(vals[0]);
  return { ok: true };
}
// Guruhdan r-qator o'chirilganda: o'sha o'quvchining izohini olib tashlaydi (qaytaradi), pastdagilarning qator raqamini 1 ga kamaytiradi
function izohSur_(gid, r0) {
  const sh = izohVaraq_();
  const v = sh.getDataRange().getValues();
  let removed = null; const del = [];
  for (let i = 1; i < v.length; i++) {
    if (gid_(v[i][0]) !== String(gid).trim()) continue;
    const r = Number(v[i][1]);
    if (r === r0) { removed = { rol: String(v[i][3] || ''), izoh: String(v[i][4] || '') }; del.push(i + 1); }
    else if (r > r0) sh.getRange(i + 1, 2).setValue(r - 1);
  }
  del.reverse().forEach(x => sh.deleteRow(x));
  return removed;
}

/* ---- Fanlar varag'i (boshqaruv faylida): ID | Guruh | Fan | Ma'lumot (JSON) | Yangilangan ----
 *  Sayt «Fanlar» bo'limidagi har bir fan bitta qator. Ma'lumot ustunida sanalar, o'quvchilar va baholar (JSON). */
function fanVaraq_() {
  const ss = master_();
  let sh = ss.getSheetByName('Fanlar');
  if (!sh) {
    sh = ss.insertSheet('Fanlar');
    sh.getRange(1, 1, 1, 5).setValues([['ID', 'Guruh', 'Fan', "Ma'lumot (JSON)", 'Yangilangan']]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.setColumnWidth(1, 200); sh.setColumnWidth(3, 300); sh.setColumnWidth(4, 400);
  }
  return sh;
}
function fanlarOl_() {
  const v = fanVaraq_().getDataRange().getDisplayValues(), out = [];
  for (let i = 1; i < v.length; i++) if (v[i][0]) out.push({ id: String(v[i][0]), guruh: String(v[i][0]).split('|')[0], fan: String(v[i][2]), data: String(v[i][3] || '') });
  return { fanlar: out };
}
function fanSaqla0_(req) {
  const id = String(req.id || '').trim(), data = String(req.data || '');
  if (!id || !data) throw new Error("Fan ma'lumoti bo'sh");
  if (data.length > 49000) throw new Error("Fan juda katta (Sheets katagiga sig'maydi)");
  const sh = fanVaraq_(), v = sh.getDataRange().getValues();
  const vals = [[id, String(req.guruh || ''), String(req.fan || ''), data, new Date()]];
  let row = -1;
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === id) { row = i + 1; break; }
  if (row < 0) row = Math.max(sh.getLastRow(), 1) + 1;
  sh.getRange(row, 1, 1, 3).setNumberFormat('@');   // «09-26» sanaga aylanib ketmasin
  sh.getRange(row, 1, 1, 5).setValues(vals);
  return { ok: true };
}
function fanOchir0_(req) {
  const id = String(req.id || '').trim(), sh = fanVaraq_(), v = sh.getDataRange().getValues();
  for (let i = v.length - 1; i >= 1; i--) if (String(v[i][0]) === id) sh.deleteRow(i + 1);
  return { ok: true };
}

/* ---- Raqamlar varag'i (boshqaruv faylida): Guruh | F.I.Sh. | O'quvchi | Ota | Ona | Boshqa | Bot | Yangilangan ----
 *  Guruh — asosiy nom («05-25 I» emas, «05-25»). O'quvchi ism bo'yicha topiladi (qator surilsa ham buzilmaydi).
 *  Bot ustuni: «ha» — bot shu o'quvchi kelmaganda qo'ng'iroq qiladi, «yo'q» — qilmaydi. */
const RAQ_H = ['Guruh', 'F.I.Sh.', "O'quvchi tel", 'Ota tel', 'Ona tel', 'Boshqa tel', 'Bot', 'Yangilangan'];
function raqamVaraq_() {
  const ss = master_();
  let sh = ss.getSheetByName('Raqamlar');
  if (!sh) {
    sh = ss.insertSheet('Raqamlar');
    sh.getRange(1, 1, 1, RAQ_H.length).setValues([RAQ_H]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.setColumnWidth(2, 280);
    sh.getRange('A:G').setNumberFormat('@');          // «05-25» va «+998…» sanaga/songa aylanmasin
  }
  return sh;
}
const raqBase_ = g => String(g || '').trim().split(/\s+/)[0];
function raqamOl_(gid) {
  const v = raqamVaraq_().getDataRange().getDisplayValues(), items = [], g = raqBase_(gid);
  for (let i = 1; i < v.length; i++) {
    if (g && raqBase_(v[i][0]) !== g) continue;
    items.push({ guruh: v[i][0], name: v[i][1], oquvchi: v[i][2], ota: v[i][3], ona: v[i][4], boshqa: v[i][5], bot: v[i][6] !== "yo'q" });
  }
  return { items: items };
}
// req.group, req.items: [{name, oquvchi, ota, ona, boshqa, bot}] — guruhning hamma raqamlari birdan almashtiriladi
function raqamSaqla0_(req) {
  const g = raqBase_(req.group); if (!g) throw new Error('Guruh tanlanmagan');
  const sh = raqamVaraq_(), v = sh.getDataRange().getValues();
  for (let i = v.length - 1; i >= 1; i--) if (raqBase_(v[i][0]) === g) sh.deleteRow(i + 1);
  const now = new Date();
  const rows = (req.items || []).filter(x => x && x.name && (x.oquvchi || x.ota || x.ona || x.boshqa))
    .map(x => [g, String(x.name), String(x.oquvchi || ''), String(x.ota || ''), String(x.ona || ''), String(x.boshqa || ''), x.bot === false ? "yo'q" : 'ha', now]);
  if (rows.length) {
    const at = sh.getLastRow() + 1;
    sh.getRange(at, 1, rows.length, 7).setNumberFormat('@');
    sh.getRange(at, 1, rows.length, RAQ_H.length).setValues(rows);
  }
  return { ok: true, saqlandi: rows.length };
}

/* ---- Bot varag'i: A1 = sozlama (JSON) ---- */
function botVaraq_() {
  const ss = master_();
  let sh = ss.getSheetByName('Bot');
  if (!sh) { sh = ss.insertSheet('Bot'); sh.getRange('A1').setValue('{}'); sh.getRange('B1').setValue('← AI qo\'ng\'iroq boti sozlamasi (saytdan o\'zgartiriladi)'); sh.setColumnWidth(1, 500); }
  return sh;
}
function botOl_() {
  let c = {}; try { c = JSON.parse(botVaraq_().getRange('A1').getValue() || '{}'); } catch (e) {}
  return { sozlama: c };
}
function botSaqla0_(req) {
  const c = req.sozlama || {};
  botVaraq_().getRange('A1').setValue(JSON.stringify(c));
  return { ok: true };
}

/* ---- Qo'ng'iroqlar varag'i: bot har bir urinishni yozadi ---- */
const LOG_H = ['Vaqt', 'Sana', 'Guruh', "O'quvchi", 'Kimga', 'Raqam', 'Usul', 'Natija', 'Izoh'];
function botLogVaraq_() {
  const ss = master_();
  let sh = ss.getSheetByName("Qo'ng'iroqlar");
  if (!sh) {
    sh = ss.insertSheet("Qo'ng'iroqlar");
    sh.getRange(1, 1, 1, LOG_H.length).setValues([LOG_H]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.setColumnWidth(4, 260); sh.getRange('A:I').setNumberFormat('@');
  }
  return sh;
}
function botLogYoz0_(req) {
  const items = req.items || []; if (!items.length) return { ok: true };
  const vaqt = Utilities.formatDate(new Date(), 'Asia/Tashkent', 'dd.MM.yyyy HH:mm');
  const rows = items.map(x => [vaqt, String(x.sana || ''), String(x.guruh || ''), String(x.name || ''), String(x.kimga || ''), String(x.raqam || ''), String(x.usul || ''), String(x.natija || ''), String(x.izoh || '')]);
  const sh = botLogVaraq_(), at = sh.getLastRow() + 1;
  sh.getRange(at, 1, rows.length, LOG_H.length).setNumberFormat('@').setValues(rows);
  return { ok: true };
}
function botLogOl_(date) {
  const v = botLogVaraq_().getDataRange().getDisplayValues(), out = [];
  for (let i = v.length - 1; i >= 1 && out.length < 300; i--) {
    if (date && v[i][1] !== date) continue;
    out.push({ vaqt: v[i][0], sana: v[i][1], guruh: v[i][2], name: v[i][3], kimga: v[i][4], raqam: v[i][5], usul: v[i][6], natija: v[i][7], izoh: v[i][8] });
  }
  return { items: out };
}


/* ===============================================================
 *  AMALIYOT — o'quvchi o'zi yuboradi (12.12.2026)
 *  «Amaliyot login»: Login | Parol | F.I.Sh. | Guruh | Korxona | Korxona manzili | Yangilangan | Ota-ona login | Ota-ona parol
 *  «Amaliyot»: Vaqt | Sana | Login | F.I.Sh. | Korxona | Lat | Lng | Aniqlik (m) | Manzil | Qurilma | Kichik rasm | Rasm
 * =============================================================== */
const AM_LH = ['Login', 'Parol', 'F.I.Sh.', 'Guruh', 'Korxona', 'Korxona manzili', 'Yangilangan', 'Ota-ona login', 'Ota-ona parol'];
const AM_H = ['Vaqt', 'Sana', 'Login', 'F.I.Sh.', 'Korxona', 'Lat', 'Lng', 'Aniqlik (m)', 'Manzil', 'Qurilma', 'Kichik rasm', 'Rasm'];
// Toshkent shahri + Toshkent viloyati chegarasi (taxminiy to'rtburchak)
const AM_HUDUD = { latMin: 40.25, latMax: 42.30, lngMin: 68.60, lngMax: 71.30 };
function amLoginVaraq_() {
  const ss = master_();
  let sh = ss.getSheetByName('Amaliyot login');
  if (!sh) {
    sh = ss.insertSheet('Amaliyot login');
    sh.getRange(1, 1, 1, AM_LH.length).setValues([AM_LH]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.getRange('A:I').setNumberFormat('@'); sh.setColumnWidth(3, 280);
  }
  return sh;
}
function amVaraq_() {
  const ss = master_();
  let sh = ss.getSheetByName('Amaliyot');
  if (!sh) {
    sh = ss.insertSheet('Amaliyot');
    sh.getRange(1, 1, 1, AM_H.length).setValues([AM_H]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.getRange('A:J').setNumberFormat('@'); sh.setColumnWidth(4, 260); sh.setColumnWidth(9, 320);
  }
  return sh;
}
function amLoginlar_() {
  const v = amLoginVaraq_().getDataRange().getDisplayValues(), out = [];
  for (let i = 1; i < v.length; i++) if (v[i][0]) out.push({ row: i + 1, login: v[i][0].trim(), parol: v[i][1].trim(), name: v[i][2].trim(), guruh: v[i][3].trim(), korxona: v[i][4], kmanzil: v[i][5], otaLogin: String(v[i][7] || '').trim(), otaParol: String(v[i][8] || '').trim() });
  return out;
}
// Parolni tekshirish: 10 daqiqada 8 marta xato bo'lsa — vaqtincha bloklanadi
function amKir_(req, ota) {
  const login = String(req.login || '').trim().toLowerCase(), parol = String(req.parol || '').trim();
  if (!login || !parol) throw new Error('Login va parolni kiriting');
  const c = CacheService.getScriptCache(), key = 'amx_' + login, n = Number(c.get(key) || 0);
  if (n >= 8) throw new Error("Ko'p marta xato kiritildi — 10 daqiqadan keyin urinib ko'ring");
  const u = amLoginlar_().find(x => (ota ? x.otaLogin : x.login).toLowerCase() === login && (ota ? x.otaLogin : x.login));
  if (!u || (ota ? u.otaParol : u.parol) !== parol) { c.put(key, String(n + 1), 600); throw new Error("Login yoki parol noto'g'ri"); }
  return u;
}
const amNom_ = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
function amSanaStr_(d) { return Utilities.formatDate(d, 'Asia/Tashkent', 'yyyy-MM-dd'); }
function talaba_(a, req) {
  if (a === 'amLogin') {
    const u = amKir_(req), bugun = amSanaStr_(new Date());
    const v = amVaraq_(), n = v.getLastRow();
    let yuborildi = [];
    if (n > 1) {
      const d = v.getRange(2, 1, n - 1, 3).getDisplayValues();
      yuborildi = d.filter(r => r[1] === bugun && r[2].toLowerCase() === u.login.toLowerCase()).map(r => r[0]);
    }
    return { name: u.name, guruh: u.guruh, korxona: u.korxona, kmanzil: u.kmanzil, bugun: bugun, yuborildi: yuborildi };
  }
  if (a === 'amSend') return qulf_(() => amYubor0_(req));
  // Ota-ona kabineti: faqat o'z farzandining yuborganlari
  if (a === 'amOta') {
    const u = amKir_(req, true), I = amIndeks_();
    const items = I.rows.filter(x => amNom_(x.name) === amNom_(u.name)).reverse().slice(0, 60);
    return { name: u.name, guruh: u.guruh, korxona: u.korxona, bugun: amSanaStr_(new Date()), items: amThumb_(I.sh, items) };
  }
  if (a === 'amOtaFoto') {
    const u = amKir_(req, true), row = Number(req.row), sh = amVaraq_();
    if (!(row >= 2 && row <= sh.getLastRow()) || amNom_(sh.getRange(row, 4).getDisplayValue()) !== amNom_(u.name)) throw new Error('Rasm topilmadi');
    return { foto: String(sh.getRange(row, 12).getValue() || '') };
  }
  return null;
}
function amYubor0_(req) {
  const u = amKir_(req);
  const lat = Number(req.lat), lng = Number(req.lng), acc = Math.round(Number(req.acc) || 0);
  if (!isFinite(lat) || !isFinite(lng) || (!lat && !lng)) throw new Error("Joylashuv aniqlanmadi — telefonda GPS (joylashuv)ni yoqing");
  const H = AM_HUDUD;
  if (lat < H.latMin || lat > H.latMax || lng < H.lngMin || lng > H.lngMax) throw new Error("Siz Toshkent shahri / Toshkent viloyati hududida emassiz — rasm qabul qilinmadi");
  if (acc > 3000) throw new Error("Joylashuv juda noaniq (" + acc + " m) — ochiq joyda GPS bilan qayta urinib ko'ring");
  const korxona = String(req.korxona || u.korxona || '').trim().slice(0, 200);
  if (!korxona) throw new Error('Amaliyot joyi (korxona nomi)ni yozing');
  const foto = String(req.foto || ''), thumb = String(req.thumb || '');
  if (!/^data:image\/jpeg;base64,/.test(foto) || foto.length > 49000) throw new Error('Rasm yuborilmadi yoki juda katta');
  if (thumb && (!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(thumb) || thumb.length > 12000)) throw new Error('Kichik rasm noto\'g\'ri');
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(foto)) throw new Error('Rasm noto\'g\'ri');
  // Bir kunda bir o'quvchidan ko'pi bilan 10 ta yozuv (jadvalni to'ldirib yuborishdan himoya)
  const bugun = amSanaStr_(new Date()), shv = amVaraq_(), nn = shv.getLastRow();
  if (nn > 1 && shv.getRange(2, 2, nn - 1, 2).getDisplayValues().filter(r => r[0] === bugun && r[1].toLowerCase() === u.login.toLowerCase()).length >= 10) throw new Error("Bugun 10 marta yuborgansiz — yetarli");
  const now = new Date();
  const row = [Utilities.formatDate(now, 'Asia/Tashkent', 'dd.MM.yyyy HH:mm'), amSanaStr_(now), u.login, u.name, korxona,
    String(lat.toFixed(6)), String(lng.toFixed(6)), String(acc), String(req.manzil || '').slice(0, 300), String(req.qurilma || '').slice(0, 120), thumb, foto];
  const sh = amVaraq_(), at = sh.getLastRow() + 1;
  sh.getRange(at, 1, 1, 10).setNumberFormat('@');
  sh.getRange(at, 1, 1, AM_H.length).setValues([row]);
  // Korxona birinchi marta yozilsa yoki o'zgarsa — login varag'ida ham yangilanadi
  if (korxona !== u.korxona) amLoginVaraq_().getRange(u.row, 5, 1, 3).setValues([[korxona, u.kmanzil || String(req.manzil || '').slice(0, 300), now]]);
  return { ok: true, vaqt: row[0] };
}
function amIndeks_() {
  const sh = amVaraq_(), n = sh.getLastRow();
  if (n < 2) return { sh: sh, rows: [] };
  const d = sh.getRange(2, 1, n - 1, 10).getDisplayValues();
  return { sh: sh, rows: d.map((r, i) => ({ row: i + 2, vaqt: r[0], sana: r[1], login: r[2], name: r[3], korxona: r[4], lat: r[5], lng: r[6], acc: r[7], manzil: r[8] })) };
}
function amThumb_(sh, items) { items.forEach(x => { x.thumb = String(sh.getRange(x.row, 11).getValue() || ''); }); return items; }
// Bir kun bo'yicha: har o'quvchining oxirgi yuborgani (kichik rasm bilan)
function amRoyxat_(date) {
  const I = amIndeks_(), last = {};
  I.rows.filter(x => x.sana === date).forEach(x => { last[x.name.toLowerCase()] = x; });
  const items = Object.keys(last).map(k => last[k]);
  return { items: amThumb_(I.sh, items) };
}
// O'quvchi profili: hamma yuborganlari (yangisi birinchi, eng ko'pi 60 ta)
function amOquvchi_(name) {
  const I = amIndeks_(), nm = String(name || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const u = amLoginlar_().find(x => x.name.replace(/\s+/g, ' ').toLowerCase() === nm);
  const items = I.rows.filter(x => x.name.replace(/\s+/g, ' ').toLowerCase() === nm).reverse().slice(0, 60);
  return { login: u ? u.login : '', korxona: u ? u.korxona : '', kmanzil: u ? u.kmanzil : '', items: amThumb_(I.sh, items) };
}
function amFoto_(row) {
  row = Number(row); const sh = amVaraq_();
  if (!(row >= 2 && row <= sh.getLastRow())) throw new Error('Rasm topilmadi');
  return { foto: String(sh.getRange(row, 12).getValue() || '') };
}
