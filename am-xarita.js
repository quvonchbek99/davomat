/* Amaliyot rasmlari Yandex xaritasida (o'qituvchi sahifasi va ota-ona kabineti uchun, 12.12.2026)
 *  amXarita(el, items, onFoto)
 *    el     — xarita chiziladigan blok (balandligi CSS'da berilgan bo'lsin)
 *    items  — [{row, name, vaqt, korxona, lat, lng, acc, manzil, thumb}]
 *    onFoto — rasm bosilganda chaqiriladi: onFoto(row)
 */
(function () {
  var loading = null;
  function yLoad() {
    if (window.ymaps && ymaps.Map) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'https://api-maps.yandex.ru/2.1/?lang=uz_UZ';
      s.onload = function () { ymaps.ready(res); };
      s.onerror = function () { loading = null; rej(new Error("Yandex xaritasi yuklanmadi (internetni tekshiring)")); };
      document.head.appendChild(s);
    });
    return loading;
  }
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var okThumb = function (t) { return /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(String(t || '')); };
  window.amYandexHavola = function (x) { return 'https://yandex.uz/maps/?pt=' + encodeURIComponent(x.lng + ',' + x.lat) + '&z=17&l=map'; };
  window.amXarita = async function (el, items, onFoto) {
    await yLoad();
    if (el._ymap) { el._ymap.destroy(); el._ymap = null; }
    var pts = (items || []).filter(function (x) { return isFinite(+x.lat) && isFinite(+x.lng) && (+x.lat || +x.lng); });
    var map = new ymaps.Map(el, { center: pts.length ? [+pts[0].lat, +pts[0].lng] : [41.3111, 69.2797], zoom: 12, controls: ['zoomControl', 'typeSelector', 'fullscreenControl'] });
    el._ymap = map;
    pts.forEach(function (x) {
      var html = '<div style="max-width:220px;font:13px/1.4 system-ui,sans-serif">' +
        (x.name ? '<b>' + e(x.name) + '</b><br>' : '') +
        (okThumb(x.thumb) ? '<img src="' + x.thumb + '" data-amrow="' + e(x.row) + '" style="width:200px;border-radius:8px;cursor:zoom-in;display:block;margin:4px 0">' : '') +
        '🏭 ' + e(x.korxona) + '<br>🕒 ' + e(x.vaqt) + (x.acc ? ' · ±' + e(x.acc) + ' m' : '') +
        (x.manzil ? '<br>📍 ' + e(x.manzil) : '') + '</div>';
      map.geoObjects.add(new ymaps.Placemark([+x.lat, +x.lng], {
        balloonContent: html,
        hintContent: e((x.name ? x.name.split(' ').slice(0, 2).join(' ') + ' · ' : '') + x.vaqt),
        iconCaption: x.name ? e(x.name.split(' ')[0]) : e(String(x.vaqt).split(' ')[0])
      }, { preset: 'islands#violetDotIconWithCaption' }));
    });
    if (pts.length > 1) map.setBounds(map.geoObjects.getBounds(), { checkZoomRange: true, zoomMargin: 40 });
    else if (pts.length === 1) map.setZoom(16);
    if (onFoto && !el._amClick) {
      el._amClick = true;
      el.addEventListener('click', function (ev) { var im = ev.target.closest && ev.target.closest('img[data-amrow]'); if (im) { ev.preventDefault(); ev.stopPropagation(); onFoto(im.getAttribute('data-amrow')); } }, true);
    }
    return pts.length;
  };
})();
