(() => {
  'use strict';
  const ENC_FILE = 'data.enc';
  const KEY_STORE = 'sr-costing-gate-key-v1';
  const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const b64e = (bytes) => {
    let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(out);
  };

  const style = document.createElement('style');
  style.textContent = `
    #gate { position: fixed; inset: 0; z-index: 99999; background: #112d2a; display: grid; place-items: center; padding: 24px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    #gate .box { width: min(100%, 380px); background: #fff; border-radius: 22px; padding: 26px 22px 22px; box-shadow: 0 20px 50px rgba(0,0,0,.35); }
    #gate .mark { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: #112d2a; color: #f7eee0; font-weight: 800; letter-spacing: -.06em; margin-bottom: 14px; }
    #gate h1 { margin: 0 0 4px; font-size: 20px; color: #142b28; }
    #gate p { margin: 0 0 16px; font-size: 13px; color: #687873; line-height: 1.4; }
    #gate input[type=password] { width: 100%; box-sizing: border-box; min-height: 50px; border: 1px solid #cfdad5; border-radius: 13px; padding: 0 14px; font-size: 16px; color: #142b28; }
    #gate label.rem { display: flex; gap: 9px; align-items: center; margin: 14px 0 4px; font-size: 13px; color: #142b28; }
    #gate label.rem input { width: 18px; height: 18px; }
    #gate button { width: 100%; min-height: 50px; margin-top: 12px; border: 0; border-radius: 13px; background: #17695b; color: #fff; font-size: 16px; font-weight: 700; }
    #gate button:disabled { opacity: .6; }
    #gate .msg { min-height: 18px; margin: 10px 0 0; font-size: 13px; color: #b3261e; }
    #gate .msg.info { color: #687873; }
  `;
  document.head.appendChild(style);

  const gate = document.createElement('div');
  gate.id = 'gate';
  gate.innerHTML = `
    <div class="box">
      <div class="mark">SR</div>
      <h1>Quick Costing</h1>
      <p>Enter the password to open.</p>
      <form id="gateForm" hidden autocomplete="off">
        <input id="gatePass" type="password" autocomplete="current-password" placeholder="Password" required>
        <label class="rem"><input id="gateRemember" type="checkbox"> Remember on this device</label>
        <button id="gateBtn" type="submit">Unlock</button>
      </form>
      <div id="gateMsg" class="msg info">Loading…</div>
    </div>`;
  document.body.appendChild(gate);
  const $ = (id) => document.getElementById(id);
  const setMsg = (text, info) => { $('gateMsg').textContent = text; $('gateMsg').className = 'msg' + (info ? ' info' : ''); };

  let payload;

  async function importRaw(raw) {
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  }
  async function deriveKey(password) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64d(payload.salt), iterations: payload.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']
    );
  }
  async function decryptWith(key) {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(payload.iv) }, key, b64d(payload.ct));
    return new TextDecoder().decode(plain);
  }
  function loadApp(dataText) {
    const dataScript = document.createElement('script');
    dataScript.textContent = dataText;
    document.head.appendChild(dataScript);
    dataScript.remove();
    if (!window.UPR_DATA) throw new Error('Data missing');
    return new Promise((resolve, reject) => {
      const appScript = document.createElement('script');
      appScript.src = 'app.js';
      appScript.onload = resolve;
      appScript.onerror = reject;
      document.body.appendChild(appScript);
    });
  }
  async function unlock(key, remember) {
    const text = await decryptWith(key);
    if (remember) {
      try { localStorage.setItem(KEY_STORE, b64e(new Uint8Array(await crypto.subtle.exportKey('raw', key)))); } catch (_) {}
    }
    await loadApp(text);
    gate.remove();
  }

  async function start() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./service-worker.js').catch(() => {});
    }
    if (!window.crypto || !crypto.subtle) {
      setMsg('This browser cannot open the app. Use Safari over https.');
      return;
    }
    try {
      const res = await fetch(ENC_FILE);
      if (!res.ok) throw new Error('bad status');
      payload = await res.json();
    } catch (_) {
      setMsg('Could not load the data. Check your connection and reload.');
      return;
    }
    let stored = null;
    try { stored = localStorage.getItem(KEY_STORE); } catch (_) {}
    if (stored) {
      try { await unlock(await importRaw(b64d(stored)), false); return; }
      catch (_) { try { localStorage.removeItem(KEY_STORE); } catch (__) {} }
    }
    $('gateForm').hidden = false;
    setMsg('');
    $('gatePass').focus();
    $('gateForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const btn = $('gateBtn');
      btn.disabled = true;
      setMsg('Checking…', true);
      try {
        const key = await deriveKey($('gatePass').value);
        await unlock(key, $('gateRemember').checked);
      } catch (_) {
        setMsg('Wrong password. Try again.');
        $('gatePass').select();
        btn.disabled = false;
      }
    });
  }
  start();
})();
