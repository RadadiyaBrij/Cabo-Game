import React, { useEffect, useRef } from 'react';

let loading;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading) loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error('Turnstile unavailable'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export default function EntryCheck({ request }) {
  const dialog = useRef(null);
  const container = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    let active = true;
    let widget;
    const fail = () => {
      if (active) request.cancel('Could not verify. Check your connection and try again.');
      return true;
    };
    const timeout = setTimeout(fail, 90000);
    loadTurnstile().then(api => {
      if (!active) return;
      widget = api.render(container.current, {
        sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY,
        action: request.action,
        appearance: 'always',
        theme: 'dark',
        size: 'flexible',
        callback: token => { if (active) request.submit(token); },
        'error-callback': fail,
        'expired-callback': fail,
        'timeout-callback': fail,
        retry: 'never',
      });
    }).catch(fail);
    return () => {
      active = false;
      clearTimeout(timeout);
      if (widget != null) window.turnstile.remove(widget);
      node.close();
    };
  }, [request]);
  return (
    <dialog ref={dialog} className="leave-prompt entry-check" aria-labelledby="entry-title" onCancel={() => request.cancel()}>
      <h2 id="entry-title">{request.action === 'create' ? 'Before we create your room' : 'Before you join the table'}</h2>
      <p role="status">We’re checking that you’re human to keep bots out of HushFlip.</p>
      <div className="entry-widget" ref={container} />
      <button className="btn-ghost" onClick={() => request.cancel()}>Cancel</button>
    </dialog>
  );
}
