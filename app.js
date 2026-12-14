(function () {
  const C = window.MASNAA;
  const sb = window.sb;
  const $ = (s) => document.querySelector(s);
  const el = (t, cls, html) => { const e = document.createElement(t); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n || 0).toLocaleString('en-US');
  const EGP = (n) => num(n) + ' ج.م';

  const state = { session: null, dataUrl: null, fileName: '', estimate: null, busy: false };

  // ---------- auth ----------
  async function initAuth() {
    const { data } = await sb.auth.getSession();
    state.session = data.session;
    renderAuth();
    sb.auth.onAuthStateChange((_e, s) => { state.session = s; renderAuth(); });
  }
  function renderAuth() {
    const on = !!state.session;
    $('#authBtn').textContent = on ? 'خروج' : 'دخول';
    $('#authBtn').onclick = async () => {
      if (on) { await sb.auth.signOut(); location.reload(); }
      else login();
    };
    $('#authGate').hidden = on;
    $('#uploadPanel').hidden = !on;
    if (on) $('#who').textContent = state.session.user.email || '';
  }
  async function login() { window.MasnaaStart(); }
  $('#loginBtn').onclick = login;

  // ---------- upload ----------
  const drop = $('#drop'), fileIn = $('#file');
  drop.onclick = () => fileIn.click();
  drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') fileIn.click(); };
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => { const f = e.dataTransfer.files?.[0]; if (f) takeFile(f); });
  fileIn.onchange = () => { const f = fileIn.files?.[0]; if (f) takeFile(f); };
  $('#clearBtn').onclick = (e) => { e.stopPropagation(); resetFile(); };

  function resetFile() {
    state.dataUrl = null; state.fileName = ''; fileIn.value = '';
    $('#dropPrev').hidden = true; $('#dropIdle').hidden = false; $('#goBtn').disabled = true;
  }

  async function takeFile(f) {
    if (f.size > 25 * 1024 * 1024) { alert('الملف أكبر من ٢٥ ميجا. قلّله وحاول تاني.'); return; }
    state.fileName = f.name;
    const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    const isImg = (f.type && f.type.indexOf('image/') === 0) || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(f.name);
    if (!isPdf && !isImg) { alert('الملف لازم يكون صورة أو PDF.'); return; }
    try {
      let dataUrl;
      if (isPdf) {
        dataUrl = await pdfToImage(f);
      } else {
        dataUrl = await readAsDataUrl(f);
        if (dataUrl.length > 4500000) {
          try { dataUrl = await shrink(f); } catch (e) { /* نحتفظ بالأصل */ }
        }
      }
      if (!/^data:image\//.test(dataUrl)) { alert('مقدرناش نقرا الملف ده. جرب صورة JPG أو PNG.'); return; }
      if (dataUrl.length > 6200000) { alert('الصورة كبيرة. صغّرها شوية وحاول تاني.'); return; }
      state.dataUrl = dataUrl;
      $('#prevImg').src = state.dataUrl;
      $('#prevName').textContent = f.name;
      $('#dropIdle').hidden = true; $('#dropPrev').hidden = false;
      $('#goBtn').disabled = false;
    } catch (e) {
      console.error(e);
      alert('مقدرناش نقرا الملف ده. جرب صورة JPG أو PNG.');
    }
  }

  function readAsDataUrl(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }

  function shrink(file, max = 1400) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
        const cx = cv.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
        cx.drawImage(img, 0, 0, cv.width, cv.height);
        res(cv.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = rej;
      img.src = URL.createObjectURL(file);
    });
  }

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }

  async function pdfToImage(file) {
    if (!window.pdfjsLib) {
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale: 2 });
    const cv = document.createElement('canvas');
    cv.width = vp.width; cv.height = vp.height;
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    const s = Math.min(1, 1400 / Math.max(cv.width, cv.height));
    const cv2 = document.createElement('canvas');
    cv2.width = Math.round(cv.width * s); cv2.height = Math.round(cv.height * s);
    cv2.getContext('2d').drawImage(cv, 0, 0, cv2.width, cv2.height);
    return cv2.toDataURL('image/jpeg', 0.85);
  }

  // ---------- estimate ----------
  async function api(body) {
    const t = state.session?.access_token;
    const r = await fetch(C.api, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t, apikey: C.supabaseKey },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ('خطأ ' + r.status));
    return j;
  }

  $('#goBtn').onclick = async () => {
    if (!state.dataUrl || state.busy) return;
    state.busy = true;
    $('#goBtn').disabled = true;
    $('#uploadPanel').hidden = true;
    $('#result').hidden = true;
    $('#loading').hidden = false;
    const subs = ['بنحدد القطعة والمسار المناسب.', 'بنقارن بين طباعة وورشة ومصنع.', 'بنحسب النطاق من جدول التكلفة.'];
    let i = 0;
    const tick = setInterval(() => { $('#loadSub').textContent = subs[++i % subs.length]; }, 4000);
    try {
      const res = await api({
        action: 'estimate', image: state.dataUrl, file_name: state.fileName,
        note: $('#note').value.trim(), quantity: Number($('#qty').value) || 1,
      });
      state.estimate = res;
      renderResult(res);
      $('#loading').hidden = true;
      $('#result').hidden = false;
      $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      $('#loading').hidden = true;
      $('#uploadPanel').hidden = false;
      $('#goBtn').disabled = false;
      alert('مقدرناش نطلّع التقدير: ' + e.message);
    } finally {
      clearInterval(tick);
      state.busy = false;
      $('#goBtn').disabled = false;
    }
  };

  $('#againBtn').onclick = () => {
    $('#result').hidden = true; $('#uploadPanel').hidden = false;
    resetFile(); $('#note').value = ''; $('#qty').value = 1;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  $('#calcToggle').onclick = () => {
    const b = $('#calcBody'), open = b.hidden;
    b.hidden = !open;
    $('#calcToggle').setAttribute('aria-expanded', String(open));
  };

  function renderResult(r) {
    $('#rObject').textContent = r.object_ar || 'قطعة غير واضحة';
    $('#rSummary').textContent = r.summary_ar || '';
    $('#rRoute').textContent = r.route_label_ar || r.route;
    const conf = Number(r.confidence || 0);
    $('#rConf').textContent = conf >= 0.6 ? 'قراءة واثقة نسبيًا' : conf >= 0.3 ? 'قراءة متوسطة الثقة' : 'قراءة ضعيفة — محتاجة صورة أوضح';
    $('#rWhy').textContent = r.route_why_ar || '';
    const ld = r.lead_days || {};
    $('#rLead').textContent = ld.min ? `${num(ld.min)}–${num(ld.max)} يوم عمل (تقديري)` : 'بيتحدد بعد مراجعة الورشة';
    $('#rMat').textContent = r.material || '—';
    const d = r.dims_cm || {};
    $('#rDims').textContent = d.l ? `~${num(d.l)}×${num(d.w)}×${num(d.h)} سم` : 'مش باينة من الصورة';
    $('#rFin').textContent = r.finishing || '—';

    const tw = $('#rTiers'); tw.innerHTML = '';

    if (r.cannot_estimate) {
      $('#rTiers').hidden = true;
      const box = $('#cannot');
      box.hidden = false;
      box.querySelector('#cannotReason').textContent = r.reason_ar || 'مقدرناش نطلّع سعر موثوق للقطعة دي.';
      $('#calcToggle').closest('.calc').hidden = true;
      document.querySelector('.note-band').hidden = true;
      $('#rLead').textContent = 'محتاجة عرض حقيقي';
      return;
    }
    $('#rTiers').hidden = false;
    $('#cannot').hidden = true;
    $('#calcToggle').closest('.calc').hidden = false;
    document.querySelector('.note-band').hidden = false;

    (r.tiers || []).forEach((t, idx) => {
      const c = el('div', 'tier' + (idx === 1 ? ' mid' : ''));
      if (idx === 1) c.appendChild(el('span', 'tag', 'الأكثر طلبًا'));
      c.appendChild(el('div', 'tier-name', esc(t.name_ar)));
      c.appendChild(el('div', 'price-big', `${num(t.min)} – ${num(t.max)} <span>ج.م</span>`));
      c.appendChild(el('div', 'price-basis', 'للقطعة · تقديري قبل تأكيد الورشة'));
      c.appendChild(el('div', 'what', esc(t.what_ar || '')));
      if (t.note_ar) c.appendChild(el('div', 'note', esc(t.note_ar)));
      const b = el('button', 'btn btn-primary btn-order');
      b.type = 'button';
      if (r.orders_open === false) {
        b.textContent = 'الطلب مقفول مؤقتًا';
        b.disabled = true;
        c.appendChild(b);
        c.appendChild(el('div', 'note', 'بنراجع الأرقام على المسار ده قبل ما نقبل طلبات.'));
      } else {
        b.textContent = 'اطلب دلوقتي';
        b.onclick = () => openOrder(t);
        c.appendChild(b);
      }
      tw.appendChild(c);
    });
    if (r.qty_basis) tw.appendChild(el('div', 'basis', 'السعر على أساس: ' + esc(r.qty_basis)));

    const ln = $('#rLines'); ln.innerHTML = '';
    (r.cost_lines || []).forEach((l) => {
      const li = el('li');
      li.innerHTML = `<span>${esc(l.label_ar)}<span class="src">${esc(l.source || '')}</span></span><b>${num(l.value)}</b>`;
      ln.appendChild(li);
    });

    const as = (r.assumptions_ar || []).filter(Boolean);
    if (r.uncertain_ar) as.push('أهم حاجة مش باينة: ' + r.uncertain_ar);
    $('#rAssump').hidden = as.length === 0;
    const al = $('#rAssumpList'); al.innerHTML = '';
    as.forEach((a) => al.appendChild(el('li', null, esc(a))));
  }

  // ---------- order ----------
  function qtyNow() { return Math.max(1, Number($('#qty').value) || 1); }

  function openOrder(tier) {
    const r = state.estimate;
    const m = el('div', 'modal');
    m.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true">
        <h3>تأكيد الطلب</h3>
        <p class="sum">${esc(r.object_ar)} · مستوى <b>${esc(tier.name_ar)}</b></p>
        <div class="total">
          <div><span>سعر القطعة (تقديري)</span><b>${num(tier.min)} – ${num(tier.max)} ج.م</b></div>
          <div><span>الكمية</span><b>${num(qtyNow())}</b></div>
          <div class="tot"><span>الإجمالي التقديري</span><b>${num(tier.min * qtyNow())} – ${num(tier.max * qtyNow())} ج.م</b></div>
        </div>
        <label class="field"><span>الاسم</span><input id="oName" type="text" maxlength="80" autocomplete="name"></label>
        <label class="field"><span>الموبايل</span><input id="oPhone" type="tel" maxlength="20" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel"></label>
        <label class="field"><span>ملاحظات (اختياري)</span><input id="oNotes" type="text" maxlength="300"></label>
        <button class="btn btn-primary btn-lg" id="oSend" type="button">أكّد الطلب</button>
        <p class="tiny"><b>مفيش دفع دلوقتي.</b> بعد التأكيد: الورشة بتسعّر القطعة نهائيًا وتأكد المدة، وبعدها بنبعتلك لينك دفع (لسه مش مفعّل) أو بنكلمك على رقمك.</p>
        <div class="err" id="oErr" hidden></div>
        <button class="btn btn-ghost btn-lg" id="oCancel" type="button" style="margin-top:8px">إلغاء</button>
      </div>`;
    document.body.appendChild(m);
    m.querySelector('#oCancel').onclick = () => m.remove();
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    const name = m.querySelector('#oName'); name.focus();
    m.querySelector('#oSend').onclick = async () => {
      const btn = m.querySelector('#oSend');
      btn.disabled = true; btn.textContent = 'بنبعت…';
      try {
        const res = await api({
          action: 'order', estimate_id: r.estimate_id, tier: tier.id,
          name: name.value.trim(), phone: m.querySelector('#oPhone').value.trim(),
          notes: m.querySelector('#oNotes').value.trim(), quantity: Number($('#qty').value) || 1,
        });
        m.querySelector('.sheet').innerHTML = `
          <div class="ok"><div class="big">✅</div>
          <h3>وصلنا طلبك</h3>
          <p>الورشة هتراجعه وتأكد السعر النهائي، وبعدها نكلمك على <b>${esc(m.querySelector('#oPhone')?.value || '')}</b>.</p>
          <p class="tiny">رقم الطلب</p><p class="num">${esc(res.order_id)}</p>
          <div class="next">
            <b>اللي بعده:</b>
            <ol><li>الورشة تراجع التصميم والسعر.</li><li>نكلمك بالسعر النهائي والمدة.</li><li>توافق، وبعدها الدفع (لسه مش مفعّل) والتنفيذ.</li></ol>
          </div>
          <a class="btn btn-ghost btn-lg" href="orders.html">شوف طلباتي</a></div>`;
      } catch (e) {
        const er = m.querySelector('#oErr'); er.hidden = false; er.textContent = e.message;
        btn.disabled = false; btn.textContent = 'ابعت الطلب للورشة';
      }
    };
  }

  window.__renderResult = renderResult;
  initAuth();
})();
