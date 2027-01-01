/*
 * cloud-sync.js
 * Keeps one app state object in the browser and in your account (D1 through the Worker at /api/state).
 *
 * - Every change saves to the browser at once and uploads 800 ms after the last change.
 * - On load the browser copy shows right away; the account copy loads in the background.
 * - First time on an account, content already in the browser is uploaded.
 * - Works offline or signed out and catches up later. Newest edit wins.
 * - If an account copy replaces unsynced edits on this device, they are kept under `<storageKey>-replaced`.
 *
 * API: CloudSync.loadLocal(key), CloudSync.create(options), CloudSync.indicator(element)
 */
(function () {
  'use strict';

  function readLocal(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return null;
      var doc = JSON.parse(raw);
      if (doc && typeof doc === 'object' && 'state' in doc && 'savedAt' in doc) return doc;
      return { savedAt: 0, state: doc, dirty: true };
    } catch (e) { return null; }
  }
  function writeLocal(key, doc) {
    try { localStorage.setItem(key, JSON.stringify(doc)); return true; } catch (e) { return false; }
  }

  function loadLocal(key) {
    var doc = readLocal(key);
    return doc ? doc.state : null;
  }

  function create(opts) {
    var key = opts.storageKey;
    var getState = opts.getState;
    var setState = opts.setState;
    var onStatus = opts.onStatus || function () {};
    var validate = opts.validate || function (d) { return d; };
    var hasContent = opts.hasContent || function (s) { return s != null; };
    var isBusy = opts.isBusy || function () { return false; };
    var debounceMs = opts.debounceMs || 800;
    var pollMs = opts.pollMs || 60000;
    var retryMs = opts.retryMs || 30000;
    var endpoint = opts.endpoint || '/api/state';

    var timer = null, retryTimer = null, pending = null, uploading = false;
    var api = {
      status: { status: 'loading', user: null, message: '', lastSynced: null },
      changed: changed,
      syncNow: syncNow,
      signIn: function () { location.reload(); },
      signOut: function () { location.href = '/cdn-cgi/access/logout'; }
    };

    function setStatus(s, extra) {
      api.status.status = s;
      if (extra) for (var k in extra) api.status[k] = extra[k];
      try { onStatus(api.status, api); } catch (e) { /* ignore */ }
    }

    function localDoc() { return readLocal(key) || { savedAt: 0, state: null, dirty: false }; }

    function changed() {
      writeLocal(key, { savedAt: Date.now(), state: getState(), dirty: true });
      if (api.status.status !== 'signedout') setStatus('saving', { message: '' });
      clearTimeout(timer);
      timer = setTimeout(upload, debounceMs);
    }

    function applyRemote(remote) {
      var next = validate(remote.state);
      if (!next) return;
      if (isBusy()) { clearTimeout(pending); pending = setTimeout(function () { applyRemote(remote); }, 1000); return; }
      var mine = localDoc();
      if (mine.dirty && mine.state != null) writeLocal(key + '-replaced', mine);
      writeLocal(key, { savedAt: remote.savedAt, state: next, dirty: false });
      setState(next);
    }

    function handleUnauthorized(res) {
      setStatus('signedout', { user: null, message: 'Not signed in' });
      return res;
    }

    function fail(err) {
      setStatus(navigator.onLine === false ? 'offline' : 'error', { message: String(err && err.message || err || 'Sync error') });
      clearTimeout(retryTimer);
      retryTimer = setTimeout(syncNow, retryMs);
    }

    function upload() {
      var mine = localDoc();
      if (!mine.dirty || mine.state == null) { setStatus('synced'); return Promise.resolve(); }
      if (uploading) { clearTimeout(timer); timer = setTimeout(upload, debounceMs); return Promise.resolve(); }
      uploading = true;
      setStatus('saving');
      return fetch(endpoint, {
        method: 'PUT', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ savedAt: mine.savedAt, state: mine.state })
      }).then(function (res) {
        if (res.status === 401 || res.status === 403) return handleUnauthorized(res);
        return res.json().then(function (body) {
          if (res.status === 409 && body && body.data) { applyRemote(body.data); setStatus('synced', { lastSynced: Date.now(), user: body.user || api.status.user }); return; }
          if (!res.ok) throw new Error(body && body.error || ('HTTP ' + res.status));
          var now = localDoc();
          if (now.savedAt === mine.savedAt) writeLocal(key, { savedAt: mine.savedAt, state: now.state, dirty: false });
          setStatus(now.savedAt === mine.savedAt ? 'synced' : 'saving', { lastSynced: Date.now(), user: body.user || api.status.user, message: '' });
        });
      }).catch(fail).then(function () { uploading = false; });
    }

    function syncNow() {
      return fetch(endpoint, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (res) {
        if (res.status === 401 || res.status === 403) return handleUnauthorized(res);
        var type = res.headers.get('content-type') || '';
        if (type.indexOf('application/json') < 0) throw new Error('The sync API is not running at ' + endpoint);
        return res.json().then(function (body) {
          if (!res.ok) throw new Error(body && body.error || ('HTTP ' + res.status));
          var remote = body.data;
          var mine = localDoc();
          api.status.user = body.user || null;
          if (!remote || remote.state == null) {
            if (mine.state != null && hasContent(mine.state)) {
              writeLocal(key, { savedAt: mine.savedAt || Date.now(), state: mine.state, dirty: true });
              return upload();
            }
            setStatus('synced', { lastSynced: Date.now() });
            return;
          }
          if (mine.dirty && mine.state != null && mine.savedAt > remote.savedAt) return upload();
          if (remote.savedAt > (mine.savedAt || 0) || mine.state == null) applyRemote(remote);
          setStatus('synced', { lastSynced: Date.now(), message: '' });
        });
      }).catch(fail);
    }

    window.addEventListener('online', syncNow);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') syncNow(); });
    window.addEventListener('pagehide', function () {
      var mine = localDoc();
      if (!mine.dirty || mine.state == null) return;
      try {
        fetch(endpoint, { method: 'PUT', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ savedAt: mine.savedAt, state: mine.state }) });
      } catch (e) { /* the next visit uploads it */ }
    });
    setInterval(function () { if (document.visibilityState === 'visible' && !uploading) syncNow(); }, pollMs);

    setStatus('loading');
    syncNow();
    return api;
  }

  function indicator(el) {
    var LABEL = { loading: 'Syncing…', synced: 'Synced', saving: 'Saving…', offline: 'Offline', signedout: 'Not signed in', error: 'Sync error' };
    return function (status, api) {
      if (!el) return;
      el.textContent = '';
      var pill = document.createElement('span');
      pill.className = 'sync-pill sync-' + status.status;
      pill.textContent = LABEL[status.status] || status.status;
      var tip = [];
      if (status.lastSynced) tip.push('Last synced ' + new Date(status.lastSynced).toLocaleTimeString());
      if (status.user) tip.push(status.user);
      if (status.message) tip.push(status.message);
      pill.title = tip.join(' · ');
      el.appendChild(pill);
      if (status.status === 'signedout' && api) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'sync-signin'; b.textContent = 'Sign in';
        b.addEventListener('click', function () { api.signIn(); });
        el.appendChild(b);
      }
    };
  }

  window.CloudSync = { loadLocal: loadLocal, create: create, indicator: indicator };
})();
