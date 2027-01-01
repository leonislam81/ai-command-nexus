// Installed before the provider page. Never export the response, tokens or identifiers.
(() => {
  if (window !== window.top || location.protocol !== 'https:' ||
      location.host !== 'chatgpt.com') return;
  const request = fetch.bind(window);
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  const encode = TextEncoder.prototype.encode.bind(new TextEncoder());
  const parseDate = Date.parse, now = Date.now;
  const json = Function.prototype.call.bind(Response.prototype.json);
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  let result = null;
  async function check() {
    try {
      const response = await request('/api/auth/session', {
        credentials:'same-origin', cache:'no-store', redirect:'error',
        signal:timeout(4500)
      });
      if (response.status === 401) return 'expired';
      if (response.status !== 200) return 'unknown';
      const data = await json(response);
      if (!data || !data.user) return 'expired';
      const id = data.user.id;
      if (typeof id !== 'string' || !id.trim() || id.length > 256 || data.error)
        return 'unknown';
      if (data.expires !== undefined) {
        const expires = parseDate(data.expires);
        if (!Number.isFinite(expires)) return 'unknown';
        if (expires <= now()) return 'expired';
      }
      const bytes = await digest('SHA-256', encode('orvian:__SLOT__:' + id));
      return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
    } catch { return 'unknown'; }
  }
  Object.defineProperty(window,'__orvianCheck',{value:(nonce,start)=>{
    if (start) {
      const task = {nonce, value:'waiting'};
      result = task;
      check().then(value=>task.value=value);
    }
    return result?.nonce === nonce ? result.value : 'unknown';
  }});
})();
