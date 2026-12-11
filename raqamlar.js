/* =============================================================
   📞 TELEFON RAQAMLAR va 🤖 AI QO'NG'IROQ BOTI (11.12.2026)
   - Har guruh o'quvchisi uchun: o'quvchi, ota, ona va boshqa raqam
   - Telefon kontaktlaridan (.vcf) yoki matndan bir yo'la yuklash
     (kontakt nomlari: «0525 Familiya Ism …» — o'quvchi, «0526 … otasi/onasi» — ota-ona)
   - Bot sozlamasi: qaysi guruhlar, soat nechada, kimga, nima deyiladi
   - Natijalar: bot kimga qo'ng'iroq qilgani
   Saqlash: Google Sheets — «Raqamlar», «Bot», «Qo'ng'iroqlar» varaqlari
   (apps-script/qoshimcha.gs dagi getRaqam / saveRaqam / getBot / saveBot / getBotLog).
   ============================================================= */
(function () {
  const TEL_ROLES = [['oquvchi', "O'quvchi"], ['ota', 'Ota'], ['ona', 'Ona'], ['boshqa', 'Boshqa']];
  const BOT_DEF = {
    yoniq: false,
    guruhlar: ['05-25'],
    vaqtlar: '10:30, 14:30',
    kimga: ['ota', 'ona', 'oquvchi'],
    ovozli_xabar: true,
    sim: false,
    matn_ota: "Assalomu alaykum. Bu avtomatik qo'ng'iroq. Toshkent tuman birinchi son texnikumi, {guruh} guruh rahbari Mashrapov Quvonchbekning yordamchisi gapiryapti. Farzandingiz {ism} bugun {para} darsga kelmadi. Iltimos, sababini guruh rahbariga xabar bering. Rahmat, xayr.",
    matn_oquvchi: "Assalomu alaykum, {ism}. Bu avtomatik qo'ng'iroq. {guruh} guruh rahbari Mashrapov Quvonchbekning yordamchisi gapiryapti. Siz bugun {para} darsga kelmadingiz. Iltimos, sababini guruh rahbariga yozib yuboring. Rahmat."
  };
  let telG = null, telRows = [], telDirty = false, telTab = 'raq', botCfg = null;

  const css = document.createElement('style');
  css.textContent = `
#telv{position:fixed;inset:0;z-index:50;background:var(--bg);overflow:auto;padding-bottom:110px}
.teltabs{display:flex;gap:6px;margin:4px 0 12px;flex-wrap:wrap}
.teltbl{width:100%;border-collapse:separate;border-spacing:0;background:var(--card);border-radius:14px;overflow:hidden;box-shadow:var(--shadow);font-size:13px}
.teltbl th{background:var(--pri-soft);color:var(--pri);text-align:left;padding:8px 6px;font-size:12px;position:sticky;top:0}
.teltbl td{border-top:1px solid var(--line);padding:4px 6px;vertical-align:middle}
.teltbl td.nm{font-weight:700;min-width:170px}
.teltbl input[type=tel]{width:100%;min-width:118px;padding:8px;border-radius:9px;border:1.5px solid var(--line);background:var(--bg);font:inherit}
.teltbl input[type=tel].bad{border-color:var(--no)}
.teltbl input[type=tel]:focus{border-color:var(--pri);outline:none}
.teltbl tr.yoq td.nm{color:var(--muted);font-style:italic}
.telwrap{overflow:auto;border-radius:14px}
.telbox{background:var(--card);border-radius:14px;box-shadow:var(--shadow);padding:14px;margin-bottom:12px}
.telbox textarea{width:100%;padding:10px;border-radius:12px;border:1.5px solid var(--line);background:var(--bg);font:inherit;resize:vertical}
.telchk{display:flex;flex-wrap:wrap;gap:8px 14px;margin:6px 0 12px}
.telchk label{display:flex;align-items:center;gap:6px;font-weight:600}
.telstat{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.telstat span{background:var(--card);box-shadow:var(--shadow);border-radius:999px;padding:6px 12px;font-weight:700;font-size:12px}`;
  document.head.appendChild(css);

  const baseG = g => String(g || '').trim().split(/\s+/)[0];
  const baseList = () => [...new Set(((INIT && INIT.guruhlar) || []).map(g => baseG(g.id)))].sort();
  const firstId = b => (((INIT && INIT.guruhlar) || []).map(g => g.id).filter(id => baseG(id) === b).sort()[0]) || b;

  // Raqamni +998XXXXXXXXX ko'rinishiga keltirish; tanilmasa — o'zi (qizil bo'lib turadi)
  function telNorm(s) {
    const d = String(s || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.length === 9) return '+998' + d;
    if (d.length === 12 && d.startsWith('998')) return '+' + d;
    if (d.length === 10 && d.startsWith('8')) return '+998' + d.slice(1);
    return String(s).trim();
  }
  const telOk = s => !s || /^\+998\d{9}$/.test(s);
  // Ismni solishtirish uchun: kichik harf, faqat harflar, kirill → lotin taxminan
  const KL = { 'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'yo','ж':'j','з':'z','и':'i','й':'y','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'x','ц':'s','ч':'ch','ш':'sh','щ':'sh','ъ':'','ы':'i','ь':'','э':'e','ю':'yu','я':'ya','ў':'o','қ':'q','ғ':'g','ҳ':'h' };
  const wNorm = w => String(w || '').toLowerCase().split('').map(c => KL[c] ?? c).join('').replace(/[^a-z]/g, '').replace(/kh/g, 'x').replace(/h/g, 'x');
  const key2 = name => String(name || '').trim().split(/\s+/).slice(0, 2).map(wNorm).join(' ');

  /* ---------------- Ochish / yopish ---------------- */
  async function telOpen(g) {
    let sec = $('#telv');
    if (!sec) {
      sec = document.createElement('section'); sec.id = 'telv'; sec.className = 'hide';
      sec.innerHTML = `<div class="atthead"><div class="topin">
          <button class="iconbtn" id="telBack" aria-label="Orqaga"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg></button>
          <div style="min-width:0"><div class="atttitle">📞 Telefon raqamlar</div><div class="attsub" id="telSub">O'quvchi va ota-onalar · AI qo'ng'iroq boti</div></div><div class="sp"></div>
        </div></div>
        <div class="wrap" id="telBody" style="padding-top:12px"></div>
        <div class="foot hide" id="telFoot"><div class="footin"><div class="cnt"><span class="t-amb">Saqlanmagan o'zgarishlar</span></div>
          <button class="btn btn-pri" id="telSaveB">Saqlash</button></div></div>`;
      document.body.appendChild(sec);
      $('#telBack').onclick = () => { if (telDirty && !confirm("Saqlanmagan raqamlar yo'qolsinmi?")) return; telClose(); };
      $('#telSaveB').onclick = telSave;
    }
    sec.classList.remove('hide'); document.body.style.overflow = 'hidden'; sec.scrollTop = 0;
    telG = baseG(g) || telG || (baseList().includes('05-25') ? '05-25' : baseList()[0]);
    telDirty = false;
    await telLoad();
  }
  function telClose() { $('#telv').classList.add('hide'); document.body.style.overflow = ''; telDirty = false; }
  window.telOpen = telOpen;

  function setDirty(v) { telDirty = v; $('#telFoot').classList.toggle('hide', !v || telTab !== 'raq'); }

  /* ---------------- Ma'lumotni yuklash ---------------- */
  async function telLoad() {
    const body = $('#telBody');
    body.innerHTML = head() + `<div class="small" style="padding:20px;text-align:center">Yuklanmoqda…</div>`;
    bindHead();
    if (telTab === 'bot') return drawBot();
    if (telTab === 'log') return drawLog();
    const g = telG;
    let names = [];
    try {
      const j = await api('lesson', { group: firstId(g), date: todayStr() }, 1);
      names = j.oquvchilar.map(o => o.name);
    } catch (e) { names = (LS.get('stu|' + firstId(g), []) || []).map(o => o.name); }
    let saved = [];
    try { saved = (await api('getRaqam', { group: g }, 1)).items || []; LS.set('raq|' + g, saved); }
    catch (e) { saved = LS.get('raq|' + g, []); toast("Raqamlar serverdan olinmadi — Apps Script yangilanmagan bo'lishi mumkin (" + e.message + ")", 4500); }
    if (g !== telG) return;
    const byK = {}; saved.forEach(s => { byK[key2(s.name)] = s; });
    telRows = names.map(n => { const s = byK[key2(n)] || {}; delete byK[key2(n)]; return { name: n, oquvchi: s.oquvchi || '', ota: s.ota || '', ona: s.ona || '', boshqa: s.boshqa || '', bot: s.bot !== false, yoq: false }; });
    Object.values(byK).forEach(s => telRows.push({ name: s.name, oquvchi: s.oquvchi || '', ota: s.ota || '', ona: s.ona || '', boshqa: s.boshqa || '', bot: s.bot !== false, yoq: true }));
    drawRaq();
  }

  function head() {
    return `<div class="teltabs">
      ${[['raq', '📞 Raqamlar'], ['bot', '🤖 Bot sozlamasi'], ['log', "📋 Qo'ng'iroqlar"]].map(([t, n]) => `<button class="chip${telTab === t ? ' on' : ''}" data-tt="${t}">${n}</button>`).join('')}
    </div>` + (telTab === 'raq' ? `<div class="chips">${baseList().map(b => `<button class="chip${b === telG ? ' on' : ''}" data-tg="${esc(b)}">${esc(b)}</button>`).join('')}</div>` : '');
  }
  function bindHead() {
    const body = $('#telBody');
    body.querySelectorAll('[data-tt]').forEach(b => b.onclick = () => {
      if (telDirty && telTab === 'raq' && !confirm("Saqlanmagan raqamlar yo'qolsinmi?")) return;
      telTab = b.dataset.tt; setDirty(false); telLoad();
    });
    body.querySelectorAll('[data-tg]').forEach(b => b.onclick = () => {
      if (telDirty && !confirm("Saqlanmagan raqamlar yo'qolsinmi?")) return;
      telG = b.dataset.tg; setDirty(false); telLoad();
    });
  }

  /* ---------------- 📞 Raqamlar jadvali ---------------- */
  function drawRaq() {
    const body = $('#telBody');
    const n = telRows.length, bor = telRows.filter(r => r.ota || r.ona || r.boshqa).length, oq = telRows.filter(r => r.oquvchi).length;
    body.innerHTML = head() + `
      <div class="telstat"><span>${n} o'quvchi</span><span class="t-grn">👪 ${bor} tasida ota-ona raqami</span><span>🧑‍🎓 ${oq} tasida o'z raqami</span>${n - bor ? `<span style="color:var(--no)">⚠ ${n - bor} tasida ota-ona raqami yo'q</span>` : ''}</div>
      <div class="telbox">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-ghost btn-sm" id="telVcfB">⬆ Kontaktlar (.vcf)</button>
          <button class="btn btn-ghost btn-sm" id="telTxtB">📋 Matndan joylash</button>
          <button class="btn btn-ghost btn-sm" id="telCsvB">⬇ Excel</button>
        </div>
        <div class="small" style="margin-top:8px">Telefondagi kontaktlar: <b>Kontaktlar → Eksport → .vcf</b>. «0525 Familiya Ism …» — o'quvchi, «0526 Familiya Ism … otasi / onasi» — ota-ona sifatida o'zi joylashadi. Raqam 9 xonali yozilsa ham bo'ladi (+998 o'zi qo'shiladi).</div>
        <div id="telTxtBox" class="hide" style="margin-top:10px">
          <textarea id="telTxt" rows="6" placeholder="Har qatorda: Familiya Ism … raqam (otasi / onasi so'zi bo'lsa — o'sha ustunga)&#10;Masalan:&#10;Abdulaxatov Karimulloh otasi 901234567&#10;Abdulaxatov Karimulloh onasi +998 93 123 45 67"></textarea>
          <button class="btn btn-pri btn-sm" id="telTxtGo" style="margin-top:8px">Joylash</button>
        </div>
      </div>
      <div class="telwrap"><table class="teltbl"><thead><tr><th>№</th><th>F.I.Sh.</th>${TEL_ROLES.map(([, t]) => `<th>${t}</th>`).join('')}<th title="Bot shu o'quvchi kelmasa qo'ng'iroq qilsinmi">🤖</th></tr></thead><tbody>
      ${telRows.map((r, i) => `<tr class="${r.yoq ? 'yoq' : ''}"><td>${i + 1}</td><td class="nm">${esc(r.name)}${r.yoq ? ' <span class="small">(ro\'yxatda yo\'q)</span>' : ''}</td>
        ${TEL_ROLES.map(([k]) => `<td><input type="tel" inputmode="tel" data-i="${i}" data-k="${k}" value="${esc(r[k])}" class="${telOk(r[k]) ? '' : 'bad'}" placeholder="+998"></td>`).join('')}
        <td><input type="checkbox" data-b="${i}" ${r.bot ? 'checked' : ''}></td></tr>`).join('')}
      </tbody></table></div>
      <input type="file" id="telVcf" accept=".vcf,text/vcard,text/x-vcard" class="hide">`;
    bindHead();
    body.querySelectorAll('input[data-k]').forEach(inp => {
      inp.onchange = () => { const v = telNorm(inp.value); inp.value = v; telRows[+inp.dataset.i][inp.dataset.k] = v; inp.classList.toggle('bad', !telOk(v)); setDirty(true); };
    });
    body.querySelectorAll('input[data-b]').forEach(c => c.onchange = () => { telRows[+c.dataset.b].bot = c.checked; setDirty(true); });
    $('#telVcfB').onclick = () => $('#telVcf').click();
    $('#telVcf').onchange = async e => { const f = e.target.files[0]; if (!f) return; telImport(vcfParse(await f.text())); e.target.value = ''; };
    $('#telTxtB').onclick = () => $('#telTxtBox').classList.toggle('hide');
    $('#telTxtGo').onclick = () => telImport(txtParse($('#telTxt').value));
    $('#telCsvB').onclick = telXls;
    setDirty(telDirty);
  }

  // Kontakt nomidan rolni aniqlash
  function roleOf(name, pref) {
    const s = String(name).toLowerCase();
    if (/(^|\s)(otasi|dadasi|отаси|папа|отец)(\s|$)/.test(s)) return 'ota';
    if (/(^|\s)(onasi|oyisi|онаси|мама|мать)(\s|$)/.test(s)) return 'ona';
    if (pref === '0525') return 'oquvchi';
    if (pref === '0526') return 'boshqa';
    return null;
  }
  function vcfParse(txt) {
    const out = [];
    txt.replace(/\r?\n[ \t]/g, '').split(/BEGIN:VCARD/i).forEach(card => {
      let fn = (card.match(/^FN[^:]*:(.*)$/mi) || [])[1];
      if (!fn) { const n = (card.match(/^N[^:]*:(.*)$/mi) || [])[1]; if (n) fn = n.split(';').slice(0, 3).reverse().join(' ').trim(); }
      if (!fn) return;
      if (/ENCODING=QUOTED-PRINTABLE/i.test(card.match(/^FN[^:]*:/mi)?.[0] || '')) {
        try { fn = decodeURIComponent(fn.replace(/=\s*$/, '').replace(/=([0-9A-F]{2})/gi, '%$1')); } catch (e) {}
      }
      const tels = [...card.matchAll(/^TEL[^:]*:(.*)$/gmi)].map(m => telNorm(m[1])).filter(Boolean);
      if (tels.length) out.push({ name: fn.trim(), tel: tels[0] });
    });
    return out;
  }
  function txtParse(txt) {
    return String(txt || '').split(/\n/).map(l => {
      const m = l.match(/(\+?[\d][\d\s\-()]{7,}\d)/); if (!m) return null;
      return { name: l.replace(m[1], ' ').replace(/[\t;,|]+/g, ' ').replace(/\s+/g, ' ').trim(), tel: telNorm(m[1]) };
    }).filter(Boolean);
  }
  function telImport(list) {
    if (!list.length) return toast("Raqam topilmadi", 3000);
    const want = telG.replace('-', '');                    // «05-25» → «0525»
    let qoyildi = 0, topilmadi = [];
    list.forEach(c => {
      let nm = c.name.replace(/\s+/g, ' ').trim(), pref = '';
      const pm = nm.match(/^(\d{4})\s+(.*)$/);
      if (pm) {
        pref = pm[1];
        // 05-25 qoidasi: 0525 — o'quvchi, 0526 — ota-ona. Boshqa guruhlar: shu guruh raqami (masalan 0626) ham o'quvchi
        if (!(pref === want || (want === '0525' && pref === '0526'))) return;
        nm = pm[2];
      }
      const role = roleOf(nm, pref) || (pref ? 'oquvchi' : 'boshqa');
      const k = key2(nm.replace(/\b(otasi|onasi|ota-onasi|dadasi|oyisi|xolasi|uyidagilar|akasi|opasi|bobosi|buvisi)\b/gi, ''));
      const r = telRows.find(x => key2(x.name) === k) || telRows.find(x => k && key2(x.name).split(' ')[0] === k.split(' ')[0] && k.split(' ')[1] && key2(x.name).split(' ')[1].startsWith(k.split(' ')[1].slice(0, 4)));
      if (!r) { topilmadi.push(c.name); return; }
      let col = role;
      if (r[col] && r[col] !== c.tel) col = ['ota', 'ona', 'boshqa'].includes(role) ? (['ota', 'ona', 'boshqa'].find(x => !r[x]) || col) : col;
      if (r[col] !== c.tel) { r[col] = c.tel; qoyildi++; }
    });
    setDirty(qoyildi > 0 || telDirty);
    drawRaq();
    toast(`${qoyildi} ta raqam joylandi` + (topilmadi.length ? ` · ${topilmadi.length} tasi ro'yxatdagi o'quvchiga mos kelmadi` : ''), 4500);
    if (topilmadi.length) console.log('Mos kelmagan kontaktlar:', topilmadi);
  }
  async function telSave() {
    const b = $('#telSaveB'); busy(b, true);
    const items = telRows.map(r => ({ name: r.name, oquvchi: r.oquvchi, ota: r.ota, ona: r.ona, boshqa: r.boshqa, bot: r.bot }));
    LS.set('raq|' + telG, items);
    try { const j = await api('saveRaqam', { group: telG, items }); setDirty(false); toast(`Saqlandi ✓ (${j.saqlandi} o'quvchi)`); }
    catch (e) { toast("Faqat shu qurilmada saqlandi: " + e.message, 4500); }
    finally { busy(b, false); }
  }
  function telXls() {
    try {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([[`${telG} — telefon raqamlar`], [], ['№', 'F.I.Sh.', "O'quvchi", 'Ota', 'Ona', 'Boshqa', 'Bot'],
        ...telRows.map((r, i) => [i + 1, r.name, r.oquvchi, r.ota, r.ona, r.boshqa, r.bot ? 'ha' : "yo'q"])]);
      ws['!cols'] = [{ wch: 4 }, { wch: 40 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 5 }];
      XLSX.utils.book_append_sheet(wb, ws, 'Raqamlar');
      XLSX.writeFile(wb, `${telG}_raqamlar.xlsx`);
    } catch (e) { toast(e.message, 4000); }
  }

  /* ---------------- 🤖 Bot sozlamasi ---------------- */
  async function drawBot() {
    if (!botCfg) {
      try { botCfg = Object.assign({}, BOT_DEF, (await api('getBot', {}, 1)).sozlama || {}); }
      catch (e) { botCfg = Object.assign({}, BOT_DEF, LS.get('botcfg', {})); toast("Sozlama serverdan olinmadi: " + e.message, 4000); }
    }
    const c = botCfg, body = $('#telBody');
    const misol = s => esc(String(s || '').replace(/\{ism\}/g, 'Abdulaxatov Karimulloh').replace(/\{guruh\}/g, '05-25').replace(/\{para\}/g, 'birinchi va ikkinchi para').replace(/\{sana\}/g, '11-dekabr'));
    body.innerHTML = head() + `
      <div class="telbox">
        <label class="telchk" style="margin:0"><label><input type="checkbox" id="bYoniq" ${c.yoniq ? 'checked' : ''}> <b>Bot yoqilgan</b> — kelmaganlarga o'zi qo'ng'iroq qiladi</label></label>
        <div class="small">Bot kompyuteringizda ishlaydi (bepul): Telegram orqali ovozli qo'ng'iroq qiladi, ko'tarilmasa ovozli xabar qoldiradi. Ishga tushirish: <b>bot/README.md</b>.</div>
      </div>
      <div class="telbox">
        <div class="fld" style="margin-bottom:6px"><span>Qaysi guruhlar</span></div>
        <div class="telchk">${baseList().map(b => `<label><input type="checkbox" data-bg="${esc(b)}" ${c.guruhlar.includes(b) ? 'checked' : ''}> ${esc(b)}</label>`).join('')}</div>
        <label class="fld"><span>Soat nechada tekshirsin (vergul bilan)</span><input id="bVaqt" value="${esc(c.vaqtlar)}" placeholder="10:30, 14:30"></label>
        <div class="small" style="margin:-8px 0 12px">Har safar o'sha kungacha belgilangan davomat olinadi; bir o'quvchiga bir kunda bir marta qo'ng'iroq qilinadi. Sababli («S») va kechikkanlarga qo'ng'iroq qilinmaydi.</div>
        <div class="fld" style="margin-bottom:6px"><span>Kimga qo'ng'iroq qilsin</span></div>
        <div class="telchk">${TEL_ROLES.map(([k, t]) => `<label><input type="checkbox" data-bk="${k}" ${c.kimga.includes(k) ? 'checked' : ''}> ${t}</label>`).join('')}</div>
        <div class="telchk">
          <label><input type="checkbox" id="bOvoz" ${c.ovozli_xabar ? 'checked' : ''}> Ko'tarmasa — Telegramga ovozli xabar + matn qoldirsin</label>
          <label><input type="checkbox" id="bSim" ${c.sim ? 'checked' : ''}> Telegrami yo'qlarga SIM orqali qo'ng'iroq (Xiaomi USB, tajriba)</label>
        </div>
      </div>
      <div class="telbox">
        <label class="fld"><span>Ota-onaga aytiladigan gap</span><textarea id="bMatnO" rows="5">${esc(c.matn_ota)}</textarea></label>
        <label class="fld"><span>O'quvchiga aytiladigan gap</span><textarea id="bMatnQ" rows="4">${esc(c.matn_oquvchi)}</textarea></label>
        <div class="small">O'rniga qo'yiladi: <b>{ism}</b> — o'quvchi familiya va ismi, <b>{guruh}</b>, <b>{para}</b> — qaysi paralarga kelmagani, <b>{sana}</b>.</div>
        <div class="small" style="margin-top:8px;padding:10px;border-radius:10px;background:var(--bg)">🔊 <b>Misol:</b> ${misol(c.matn_ota)}</div>
      </div>
      <button class="btn btn-pri btn-block" id="bSave">Sozlamani saqlash</button>`;
    bindHead();
    const sync = () => {
      c.yoniq = $('#bYoniq').checked; c.vaqtlar = $('#bVaqt').value.trim();
      c.guruhlar = [...body.querySelectorAll('[data-bg]')].filter(x => x.checked).map(x => x.dataset.bg);
      c.kimga = [...body.querySelectorAll('[data-bk]')].filter(x => x.checked).map(x => x.dataset.bk);
      c.ovozli_xabar = $('#bOvoz').checked; c.sim = $('#bSim').checked;
      c.matn_ota = $('#bMatnO').value.trim(); c.matn_oquvchi = $('#bMatnQ').value.trim();
    };
    $('#bSave').onclick = async () => {
      sync();
      if (!/^\s*\d{1,2}:\d{2}(\s*,\s*\d{1,2}:\d{2})*\s*$/.test(c.vaqtlar)) return toast("Soatni 10:30, 14:30 ko'rinishida yozing", 3500);
      const b = $('#bSave'); busy(b, true); LS.set('botcfg', c);
      try { await api('saveBot', { sozlama: c }); toast('Bot sozlamasi saqlandi ✓'); }
      catch (e) { toast("Saqlanmadi: " + e.message, 4500); }
      finally { busy(b, false); }
    };
  }

  /* ---------------- 📋 Qo'ng'iroqlar natijasi ---------------- */
  let logDate = null;
  async function drawLog() {
    logDate = logDate || todayStr();
    const body = $('#telBody'), d = logDate.split('-').reverse().join('.');
    let items = [], err = '';
    try { items = (await api('getBotLog', { date: d }, 1)).items || []; } catch (e) { err = e.message; }
    if (telTab !== 'log') return;
    const ic = n => /gaplash|eshitdi|ko'tardi/i.test(n) ? '✅' : /ovozli|xabar|sms/i.test(n) ? '✉️' : /yo'q|topilmadi|xato|rad/i.test(n) ? '⚠️' : '📞';
    body.innerHTML = head() + `
      <div class="telbox" style="display:flex;gap:8px;align-items:center"><span class="small">Sana</span><input type="date" id="lgD" value="${logDate}" style="padding:9px;border-radius:10px;border:1.5px solid var(--line);background:var(--bg)"></div>
      ${err ? `<div class="small" style="color:var(--no)">${esc(err)}</div>` : !items.length ? `<div class="small" style="padding:20px;text-align:center">Bu kunda bot qo'ng'iroq qilmagan</div>` :
      `<div class="telwrap"><table class="teltbl"><thead><tr><th>Vaqt</th><th>Guruh</th><th>O'quvchi</th><th>Kimga</th><th>Natija</th></tr></thead><tbody>
      ${items.map(x => `<tr><td>${esc(x.vaqt.split(' ')[1] || x.vaqt)}</td><td>${esc(x.guruh)}</td><td class="nm">${esc(x.name)}</td><td>${esc(x.kimga)}<div class="small">${esc(x.raqam)}</div></td><td>${ic(x.natija)} ${esc(x.natija)}${x.izoh ? `<div class="small">${esc(x.izoh)}</div>` : ''}</td></tr>`).join('')}
      </tbody></table></div>`}`;
    bindHead();
    $('#lgD').onchange = e => { logDate = e.target.value || todayStr(); drawLog(); };
  }
})();
