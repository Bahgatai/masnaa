// تسجيل الدخول — جوجل لو مفعّل، وإلا كود على الإيميل
(function () {
  const C = window.MASNAA;
  const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'masnaa-auth' } });
  window.sb = sb;

  async function google() {
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
    });
    if (error) alert('الدخول بجوجل مش متاح دلوقتي: ' + error.message);
  }

  function open() {
    if (document.getElementById('loginModal')) return;
    const m = document.createElement('div');
    m.className = 'modal';
    m.id = 'loginModal';
    m.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true">
        <h3>تسجيل الدخول</h3>
        <p class="sum">بنستخدم الإيميل عشان نحفظ قراءاتك وطلباتك.</p>
        <div id="step1">
          <label class="field"><span>الإيميل</span><input id="lgEmail" type="email" dir="ltr" autocomplete="email" placeholder="you@example.com"></label>
          <button class="btn btn-primary btn-lg" id="lgSend" type="button">ابعتلي كود</button>
        </div>
        <div id="step2" hidden>
          <label class="field"><span>الكود اللي وصلك على الإيميل</span><input id="lgCode" type="text" inputmode="numeric" dir="ltr" maxlength="8" placeholder="000000"></label>
          <button class="btn btn-primary btn-lg" id="lgVerify" type="button">دخول</button>
        </div>
        <div class="err" id="lgErr" hidden></div>
        <button class="btn btn-ghost btn-lg" id="lgCancel" type="button">إلغاء</button>
      </div>`;
    document.body.appendChild(m);
    const err = (t) => { const e = m.querySelector('#lgErr'); e.hidden = false; e.textContent = t; };
    m.querySelector('#lgCancel').onclick = () => m.remove();
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    m.querySelector('#lgSend').onclick = async () => {
      const email = m.querySelector('#lgEmail').value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err('اكتب إيميل صحيح');
      const b = m.querySelector('#lgSend'); b.disabled = true; b.textContent = 'بنبعت…';
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      if (error) { b.disabled = false; b.textContent = 'ابعتلي كود'; return err(error.message); }
      m.querySelector('#step1').hidden = true;
      m.querySelector('#step2').hidden = false;
      m.querySelector('#lgCode').focus();
    };
    m.querySelector('#lgVerify').onclick = async () => {
      const email = m.querySelector('#lgEmail').value.trim();
      const token = m.querySelector('#lgCode').value.trim();
      const b = m.querySelector('#lgVerify'); b.disabled = true; b.textContent = 'بندخل…';
      const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
      if (error) { b.disabled = false; b.textContent = 'دخول'; return err(error.message); }
      location.reload();
    };
  }

  window.MasnaaLogin = { open, google };
  window.MasnaaStart = () => (C.googleEnabled ? google() : open());
})();
