'use strict';

// The setup page: where clips are backed up (with a connection test) and
// the extra drives. It only needs /api/setup and style.css, so other pages
// can show it too, like a sign-in page on the Pi's own Wi-Fi network:
//
//   GloveboxSetup.mount(container, { onSaved })

(function () {
  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'style') node.style.cssText = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (k === 'value') node.value = v;
      else if (k === 'checked') node.checked = !!v;
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  async function request(method, path, body) {
    const opts = { method, headers: {} };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(path, opts);
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch { /* plain-text error */ }
    if (!res.ok) throw new Error(data.error || text.trim() || `HTTP ${res.status}`);
    return data;
  }

  const TYPES = [
    { id: 'smb', name: 'SMB share', sub: 'Most NAS boxes: Unraid, Synology, TrueNAS, QNAP, Windows' },
    { id: 'nfs', name: 'NFS export', sub: 'NAS boxes and Linux servers' },
    { id: 'rsync', name: 'rsync over SSH', sub: 'Any server you can log in to with SSH' },
    { id: 'rclone', name: 'rclone', sub: 'Google Drive, OneDrive, Dropbox, S3, B2, SFTP, WebDAV and more' },
  ];

  const SOURCE_HINT = {
    smb: 'A share, or a folder in one: e.g. Music or TeslaCam/Music.',
    nfs: 'An export path on the same server, e.g. /mnt/user/Music.',
    rsync: 'A folder on the same server, e.g. /volume1/Music.',
    rclone: 'e.g. Music, or remote:folder.',
  };

  const DRIVES = [
    { id: 'music', name: 'Music', sizes: ['4G', '8G', '16G', '32G', '64G'], suggest: '8G', source: 'Music',
      text: 'Songs for the car, synced at home.' },
    { id: 'lightshow', name: 'Light Show', sizes: ['512M', '1G', '2G'], suggest: '1G', source: 'LightShow',
      text: 'An .fseq plus a matching .mp3 or .wav.' },
    { id: 'boombox', name: 'Boombox', sizes: ['128M', '256M', '512M'], suggest: '256M', source: 'Boombox',
      text: 'Boombox sounds, .mp3 or .wav.' },
  ];

  // tip is a small "?" that shows a short explanation when tapped.
  function tip(text) {
    return h('details', { class: 'tip' }, h('summary', { 'aria-label': 'More info' }, '?'), h('div', { class: 'tip-body' }, text));
  }

  // A short hint goes under the field; a longer one behind a "?".
  function field(label, input, hint) {
    const long = hint && String(hint).length > 45;
    return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label, long ? tip(hint) : null), input,
      hint && !long ? h('span', { class: 'field-hint' }, hint) : null);
  }

  // text binds a text input to obj[key].
  function text(obj, key, attrs = {}) {
    return h('input', { type: 'text', value: obj[key] ?? '', autocomplete: 'off', spellcheck: 'false', ...attrs, oninput: (e) => { obj[key] = e.target.value; } });
  }

  // passwordInput wraps a password field with an inline Show/Hide toggle.
  function passwordInput(attrs = {}) {
    const input = h('input', { type: 'password', autocomplete: 'off', ...attrs });
    const toggle = h('button', {
      type: 'button',
      class: 'pw-toggle',
      'aria-label': 'Show password',
      onclick: () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        toggle.textContent = show ? 'Hide' : 'Show';
        toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      },
    }, 'Show');
    return h('div', { class: 'pw-wrap' }, input, toggle);
  }

  function check(obj, key, label) {
    return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: obj[key], onchange: (e) => { obj[key] = e.target.checked; } }), h('span', {}, label));
  }

  function result(state, msg) {
    const mark = state === 'busy' ? h('span', { class: 'spinner' }) : h('span', { class: 'mark' }, state === 'ok' ? '✓' : '✕');
    return h('div', { class: `result ${state}` }, mark, h('span', {}, msg));
  }

  async function busy(button, out, msg, fn) {
    button.disabled = true;
    out.replaceChildren(result('busy', msg));
    try {
      const done = await fn();
      out.replaceChildren(...(Array.isArray(done) ? done : [result('ok', done)]));
    } catch (e) {
      out.replaceChildren(result('bad', e.message));
    } finally {
      button.disabled = false;
    }
  }

  function step(num, title, intro, ...body) {
    return h('div', { class: 'step' },
      h('span', { class: 'step-num' }, String(num)),
      h('div', {}, h('h3', {}, title), intro ? h('p', {}, intro) : null, ...body));
  }

  // createSetupControls builds the shared backup/drive controls and save logic
  // used by both the Settings page (mount) and the step-by-step wizard.
  async function createSetupControls(opts = {}) {
    const s = await request('GET', '/api/setup');
    const a = s.archive;
    if (!a.rsync.port) a.rsync.port = 22;
    if (!a.enabled && !a.smb.server && !a.nfs.server && !a.rsync.server && !a.rclone.remote) a.enabled = true;
    const initialSnapshot = JSON.stringify(s);

    // ---- 1. type ----
    const typeBox = h('div', { class: 'type-cards', role: 'radiogroup' });
    const connBox = h('div');
    function renderTypes() {
      typeBox.replaceChildren(...TYPES.map((t) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(a.type === t.id),
        class: `type-card ${a.type === t.id ? 'selected' : ''}`,
        onclick: () => { a.type = t.id; renderTypes(); renderConn(); renderDrives(); },
      }, h('b', {}, t.name), h('span', {}, t.sub))));
    }

    // ---- 2. connection ----
    const testOut = h('div', { class: 'check-steps' });
    const testBtn = h('button', { type: 'button' }, 'Test the connection');
    testBtn.addEventListener('click', () => busy(testBtn, testOut, 'Connecting…', async () => {
      const r = await request('POST', '/api/setup/test', s);
      return r.steps.map((st) => result(st.ok ? 'ok' : 'bad', st.detail ? `${st.name}: ${st.detail}` : st.name));
    }));

    function checkField(required) {
      const hint = required
        ? `Something that only answers at home, like your router${s.gateway ? ` (${s.gateway}:80)` : ''}. When it answers, the car is home.`
        : 'Optional, host:port';
      return field(required ? 'Home check address' : 'Home check address (advanced)',
        text(a, 'check_address', { placeholder: s.gateway ? `${s.gateway}:80` : '192.168.1.1:80' }), hint);
    }

    function renderConn() {
      const t = a.type;
      const parts = [];
      if (t === 'smb') {
        const m = a.smb;
        parts.push(h('div', { class: 'fields' },
          field('Server', text(m, 'server', { placeholder: '192.168.1.10' }), 'The NAS\'s address or name.'),
          field('Share', text(m, 'share', { placeholder: 'TeslaCam' })),
          field('Folder in the share', text(m, 'folder', { placeholder: 'optional' })),
          field('Username', text(m, 'username', { placeholder: 'carcam' })),
          field('Password', passwordInput({
            value: m.password ?? '',
            placeholder: m.password_set ? 'unchanged' : '',
            oninput: (e) => { m.password = e.target.value; },
          }),
          m.password_set ? 'Leave empty to keep the saved one.' : null)),
        h('details', { class: 'advanced' }, h('summary', {}, 'Advanced'),
          h('div', { class: 'fields' },
            field('SMB version', h('select', { onchange: (e) => { m.version = e.target.value; } },
              [['2.1', '2.1 (fastest on a Pi Zero 2 W)'], ['3.0', '3.0'], ['3.0.2', '3.0.2'], ['3.1.1', '3.1.1'], ['', 'Negotiate']]
                .map(([v, l]) => h('option', { value: v, selected: m.version === v }, l)))),
            checkField(false))));
      } else if (t === 'nfs') {
        const m = a.nfs;
        parts.push(h('div', { class: 'fields' },
          field('Server', text(m, 'server', { placeholder: '192.168.1.10' })),
          field('Export', text(m, 'export', { placeholder: '/mnt/user/TeslaCam' }), 'The exported folder\'s path on the server. It must allow writes from Glovebox.'),
          field('Folder in the export', text(m, 'folder', { placeholder: 'optional' }))),
        h('details', { class: 'advanced' }, h('summary', {}, 'Advanced'), h('div', { class: 'fields' }, checkField(false))));
      } else if (t === 'rsync') {
        const m = a.rsync;
        const port = h('input', { type: 'number', min: 1, max: 65535, value: m.port, oninput: (e) => { m.port = Number(e.target.value) || 22; } });
        const keyOut = h('div');
        const keyBox = h('div', { class: 'keybox' });
        const showKey = () => {
          if (!m.public_key) {
            const btn = h('button', { type: 'button' }, 'Create Glovebox\'s SSH key');
            btn.addEventListener('click', () => busy(btn, keyOut, 'Creating a key…', async () => {
              m.public_key = (await request('POST', '/api/setup/ssh-key', {})).public_key;
              showKey();
              return 'Created.';
            }));
            keyBox.replaceChildren(h('p', {}, 'Glovebox logs in with its own SSH key, without a password.'), btn, keyOut);
            return;
          }
          const copy = h('button', { type: 'button', class: 'btn-quiet' }, 'Copy');
          copy.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(m.public_key); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select and copy it'; }
          });
          keyBox.replaceChildren(
            h('p', {}, 'Add this line to ', h('code', {}, '~/.ssh/authorized_keys'), ` of ${m.user || 'the user'} on the server:`),
            h('pre', { class: 'pubkey' }, m.public_key), copy);
        };
        showKey();
        parts.push(h('div', { class: 'fields' },
          field('Server', text(m, 'server', { placeholder: '192.168.1.10' })),
          field('SSH port', port),
          field('User', text(m, 'user', { placeholder: 'carcam' })),
          field('Folder on the server', text(m, 'path', { placeholder: '/volume1/TeslaCam' }))),
        keyBox,
        h('details', { class: 'advanced' }, h('summary', {}, 'Advanced'), h('div', { class: 'fields' }, checkField(false))));
      } else {
        const m = a.rclone;
        let [remote, ...rest] = (m.remote || '').split(':');
        let folder = rest.join(':') || (m.remote ? '' : 'TeslaCam');
        const sync = () => { m.remote = remote ? `${remote}:${folder}` : ''; };
        const remotes = h('select', { onchange: (e) => { remote = e.target.value; sync(); } });
        const fillRemotes = () => {
          if (m.remotes.length && !m.remotes.includes(remote)) remote = m.remotes[0];
          remotes.replaceChildren(...(m.remotes.length ? m.remotes : ['']).map((r) => h('option', { value: r, selected: r === remote }, r || 'Paste an rclone.conf first')));
          remotes.disabled = !m.remotes.length;
          sync();
        };
        fillRemotes();
        const conf = h('textarea', { rows: 6, spellcheck: 'false', placeholder: '[gdrive]\ntype = drive\ntoken = {...}' });
        const confOut = h('div');
        const confBtn = h('button', { type: 'button' }, 'Save rclone.conf');
        confBtn.addEventListener('click', () => busy(confBtn, confOut, 'Saving…', async () => {
          m.remotes = (await request('PUT', '/api/setup/rclone-config', { config: conf.value })).remotes;
          fillRemotes();
          conf.value = '';
          return `Saved. Remotes: ${m.remotes.join(', ')}.`;
        }));
        const confBlock = h('div', { class: 'conf' },
          h('p', {}, 'Paste your rclone.conf ',
            tip('Make the remote on a computer with "rclone config". "rclone config file" shows where the file is.')),
          conf, h('div', { class: 'row' }, confBtn), confOut);
        parts.push(
          m.remotes.length ? h('details', { class: 'advanced' }, h('summary', {}, 'Replace rclone.conf'), confBlock) : confBlock,
          h('div', { class: 'fields' },
            field('Remote', remotes),
            field('Folder on the remote', h('input', { type: 'text', value: folder, placeholder: 'TeslaCam', oninput: (e) => { folder = e.target.value; sync(); } })),
            checkField(true)));
      }
      parts.push(check(a, 'recent', ['Back up drives too ', tip('All driving, about 16 GB an hour.')]));
      parts.push(check(a, 'recent_at_home', ['Include time at home ', tip('For a car parked outside. In a garage it\'s just the garage.')]));
      parts.push(h('div', { class: 'row', style: 'margin-top:14px' }, testBtn), testOut);
      connBox.replaceChildren(...parts);
      testOut.replaceChildren();
    }

    // ---- 3. extra drives ----
    const drivesBox = h('div', { class: 'drive-list' });
    function renderDrives() {
      drivesBox.replaceChildren(...DRIVES.map((d) => {
        const v = s.drives[d.id];
        if (!v.size) v.size = '0';
        const on = v.size !== '0';
        const sizes = d.sizes.includes(v.size) || !on ? d.sizes : [...d.sizes, v.size];
        const source = text(v, 'source', { placeholder: d.source, disabled: !on });
        const size = h('select', {
          onchange: (e) => {
            v.size = e.target.value;
            if (v.size !== '0' && !v.source) v.source = d.source;
            renderDrives();
          },
        }, h('option', { value: '0', selected: !on }, 'Off'), sizes.map((z) => h('option', { value: z, selected: v.size === z }, z.replace('G', ' GB').replace('M', ' MB'))));
        return h('div', { class: `drive-row ${on ? '' : 'off'}` },
          h('div', {}, h('h4', {}, d.name), h('p', {}, d.text)),
          h('div', { class: 'fields' }, field('Size', size), field('Copied from', source, SOURCE_HINT[a.type])));
      }));
    }

    async function saveAndWait(out) {
      const r = await request('PUT', '/api/setup', s);
      if (!r.restarting) return 'Saved. Restart Glovebox to use the new settings.';
      out.replaceChildren(result('busy', 'Saved. Glovebox is restarting…'));
      await new Promise((ok) => setTimeout(ok, 3000));
      for (let i = 0; i < 40; i++) {
        try {
          await request('GET', '/api/status');
          break;
        } catch { await new Promise((ok) => setTimeout(ok, 1500)); }
      }
      if (opts.onSaved) opts.onSaved();
      return 'Saved. Glovebox restarted with the new settings.';
    }

    renderTypes();
    renderConn();
    renderDrives();

    return {
      s,
      a,
      typeBox,
      connBox,
      drivesBox,
      saveAndWait,
      isDirty: () => JSON.stringify(s) !== initialSnapshot,
      hasTarget: () => Boolean(
        (a.type === 'smb' && a.smb.server && a.smb.share)
        || (a.type === 'nfs' && a.nfs.server && a.nfs.export)
        || (a.type === 'rsync' && a.rsync.server && a.rsync.path)
        || (a.type === 'rclone' && a.rclone.remote),
      ),
      enabledDrives: () => DRIVES.filter((d) => s.drives[d.id].size && s.drives[d.id].size !== '0'),
    };
  }

  async function mount(root, opts = {}) {
    root.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
    let ctrl;
    try {
      ctrl = await createSetupControls(opts);
    } catch (e) {
      root.replaceChildren(h('p', { class: 'result bad' }, `Couldn't load the settings: ${e.message}`));
      if (opts.onError) opts.onError(e);
      return;
    }
    const { s, a, typeBox, connBox, drivesBox, saveAndWait } = ctrl;

    // ---- 4. save ----
    const saveOut = h('div');
    const saveBtn = h('button', { type: 'button', class: 'btn-primary' }, 'Save and restart');
    saveBtn.addEventListener('click', () => busy(saveBtn, saveOut, 'Saving…', () => saveAndWait(saveOut)));
    // other pages add their own steps before and after: functions of the
    // step's number
    let n = 0;
    const next = () => ++n;
    const before = (opts.before || []).map((f) => f(next()));
    const saveStep = step(0, 'Save', 'Glovebox restarts to apply.',
      h('div', { class: 'row' }, saveBtn), saveOut);
    let middle;
    if (opts.fold && a.enabled) {
      // set up before: show what's there, and open only what's to change
      saveStep.hidden = true;
      const opened = () => { saveStep.hidden = false; renumber(root); };
      const on = DRIVES.filter((d) => s.drives[d.id].size && s.drives[d.id].size !== '0');
      middle = [
        folded(next(), 'Backups', `Backing up to ${describe(a)}${a.recent ? ', with all driving footage' : ''}.`, 'Change',
          () => [typeBox, check(a, 'enabled', 'Back up when the car is home'), connBox], opened),
        folded(next(), 'Extra drives', on.length
          ? `${on.map((d) => `${d.name} (${s.drives[d.id].size.replace('G', ' GB').replace('M', ' MB')}, from ${s.drives[d.id].source || 'nowhere'})`).join(', ')}.`
          : 'No extra drives.', on.length ? 'Change' : 'Add a drive', () => [drivesBox], opened),
      ];
    } else {
      middle = [
        step(next(), 'Where should clips go?', 'Copied whenever the car is home.',
          typeBox, check(a, 'enabled', 'Back up when the car is home')),
        step(next(), 'Connect', null, connBox),
        step(next(), 'Extra drives', 'Music, light shows and Boombox, synced from your server.',
          drivesBox),
      ];
    }
    // The main Settings view reuses these exact controls and one save action.
    // Keep the guided wizard's ordered/folded presentation unchanged.
    if (opts.onSections && !opts.fold) {
      opts.onSections({ backups: middle.slice(0, 2), drives: middle.slice(2), save: saveStep });
      return;
    }
    saveStep.querySelector('.step-num').textContent = String(next());
    root.replaceChildren(h('div', { class: 'steps setup' },
      before, middle, saveStep,
      (opts.after || []).map((f) => f(next()))));
    renumber(root);
  }

  // renumber numbers the steps that show, in order; done ones keep their
  // check mark.
  function renumber(root) {
    let i = 0;
    for (const st of root.querySelectorAll('.step')) {
      if (st.hidden) continue;
      i++;
      if (!st.classList.contains('done')) st.querySelector('.step-num').textContent = String(i);
    }
  }

  // describe names the archive target in a few words.
  function describe(a) {
    switch (a.type) {
      case 'smb': return `//${a.smb.server}/${a.smb.share}${a.smb.folder ? `/${a.smb.folder}` : ''}`;
      case 'nfs': return `${a.nfs.server}:${a.nfs.export}${a.nfs.folder ? `/${a.nfs.folder}` : ''}`;
      case 'rsync': return `${a.rsync.user}@${a.rsync.server}:${a.rsync.path}`;
      default: return a.rclone.remote;
    }
  }

  // folded is a step that's done: a summary, and a button that opens what
  // body returns, to change it.
  function folded(num, title, summary, label, body, onOpen) {
    const sum = summary instanceof Node ? summary : h('p', {}, summary);
    const content = h('div', {}, h('h3', {}, title), sum);
    const mark = h('span', { class: 'step-num' }, '✓');
    const wrap = h('div', { class: 'step done' }, mark, content);
    const btn = h('button', { type: 'button' }, label);
    btn.addEventListener('click', () => {
      // opened, it's a step to do again: numbered, with the form
      btn.parentElement.remove();
      wrap.classList.remove('done');
      mark.textContent = String(num);
      content.append(...body());
      if (onOpen) onOpen();
      const steps = wrap.closest('.steps');
      if (steps) renumber(steps);
    });
    content.append(h('div', { class: 'row' }, btn));
    return wrap;
  }


  // ---- first-run wizard ----

  const COUNTRIES = [['US', 'United States'], ['CA', 'Canada'], ['GB', 'United Kingdom'], ['AU', 'Australia'], ['NZ', 'New Zealand'],
    ['DE', 'Germany'], ['FR', 'France'], ['NL', 'Netherlands'], ['NO', 'Norway'], ['SE', 'Sweden'], ['CH', 'Switzerland'],
    ['ES', 'Spain'], ['IT', 'Italy'], ['JP', 'Japan'], ['CN', 'China']];

  function doneStep(num, done, title, intro, ...body) {
    return h('div', { class: `step ${done ? 'done' : ''}` },
      h('span', { class: 'step-num' }, done ? '✓' : String(num)),
      h('div', {}, h('h3', {}, title), intro ? h('p', {}, intro) : null, ...body));
  }

  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

  function wifiStep(wifi, refresh) {
    return (num) => {
      const out = h('div');
      const where = (w) => h('p', {},
        `Glovebox is on ${w.ssid}. Open `, h('a', { href: `http://${w.hostname}.local:8080` }, `http://${w.hostname}.local:8080`),
        w.address ? [' or ', h('a', { href: `http://${w.address}:8080` }, `http://${w.address}:8080`)] : null,
        ' from any device on that network.');
      const form = { ssid: '', password: '', country: '' };
      const other = h('input', { type: 'text', placeholder: 'Network name', autocomplete: 'off', spellcheck: 'false', oninput: (e) => { form.ssid = e.target.value; } });
      const otherField = field('Network name', other);
      const list = h('select', { onchange: (e) => { form.ssid = e.target.value; otherField.hidden = form.ssid !== ''; } });
      const scan = async () => {
        list.replaceChildren(h('option', { value: '' }, 'Scanning…'));
        try {
          const nets = await request('GET', '/api/wifi/networks');
          list.replaceChildren(...nets.map((n) => h('option', { value: n.ssid }, `${n.ssid}${n.secure ? '' : ' (open)'}`)), h('option', { value: '' }, 'Other network…'));
          form.ssid = nets.length ? nets[0].ssid : '';
          otherField.hidden = form.ssid !== '';
        } catch (e) {
          list.replaceChildren(h('option', { value: '' }, 'Other network…'));
          out.replaceChildren(result('bad', `Scan failed: ${e.message}`));
        }
      };
      const country = h('select', { onchange: (e) => { form.country = e.target.value; } },
        h('option', { value: '' }, 'Unchanged'), COUNTRIES.map(([c, name]) => h('option', { value: c }, name)));
      const join = h('button', { type: 'button', class: 'btn-primary' }, 'Connect');
      join.addEventListener('click', () => busy(join, out, 'Connecting… your phone may drop off briefly.', async () => {
        const sent = Date.now();
        let res;
        try {
          res = await request('POST', '/api/wifi/join', form);
        } catch {
          // the phone lost the setup network while the radio changed channel
          for (let i = 0; i < 45 && !res; i++) {
            await sleep(2000);
            try {
              const st = await request('GET', '/api/wifi');
              if (st.last_join && new Date(st.last_join.at).getTime() >= sent - 5000) res = st.last_join;
            } catch { /* still reconnecting */ }
          }
          if (!res) throw new Error('Lost connection. Rejoin Glovebox\'s network and reload.');
        }
        if (!res.ok) throw new Error(res.error);
        setTimeout(refresh, 1500);
        return `Connected to ${res.ssid}${res.address ? ` as ${res.address}` : ''}.`;
      }));
      const formNodes = () => [
        h('div', { class: 'fields' },
          field('Network', h('div', { class: 'row' }, list, h('button', { type: 'button', class: 'btn-quiet', onclick: scan }, 'Scan'))),
          otherField,
          field('Password', h('input', { type: 'password', autocomplete: 'off', oninput: (e) => { form.password = e.target.value; } }), 'Empty for an open network.'),
          field('Country', country, 'For the allowed Wi-Fi channels.')),
        h('div', { class: 'row' }, join), out];
      if (wifi.connected) {
        // on Wi-Fi already: nothing to do unless it's to change
        return folded(num, 'Wi-Fi', where(wifi), 'Change Wi-Fi', () => {
          scan();
          return [h('p', {}, 'Glovebox moves to that network. ', tip('Open this page again from that network.')), ...formNodes()];
        });
      }
      scan();
      return doneStep(num, false, 'Wi-Fi', wifi.access_point
        ? ['Your home network, for backups. ', tip(`Once connected, carry on here or open http://${wifi.hostname}.local:8080 from home Wi-Fi.`)]
        : 'Your home network, for backups.',
        wifi.connected ? where(wifi) : null, ...formNodes());
    };
  }

  function carStep(car) {
    return (num) => {
      if (!car) {
        return doneStep(num, false, 'Your car', 'Keep-awake is off.');
      }
      const out = h('div');
      const vin = h('input', { type: 'text', class: 'vin-input', value: car.vin || '', placeholder: '17 characters', maxlength: 17, autocomplete: 'off', spellcheck: 'false' });
      const save = h('button', { type: 'button' }, 'Save');
      save.addEventListener('click', () => busy(save, out, 'Saving…', async () => {
        await request('PUT', '/api/car/vin', { vin: vin.value });
        car.vin = vin.value;
        return 'Saved.';
      }));
      return doneStep(num, car.paired, 'Your car',
        car.paired ? 'Paired. Keeps the car awake during backups.'
          : ['Keeps the car awake during backups. ', tip('A sleeping car cuts the Pi\'s power. Glovebox pairs over Bluetooth to wake it.')],
        car.paired ? h('p', {}, h('a', { href: '#/car' }, 'Pair again or forget the car on the Car page')) : [
          field('VIN', h('div', { class: 'row' }, vin, save), 'Controls → Software, or the Tesla app.'), out,
          h('p', {}, h('a', { href: '#/car' }, 'Pair on the Car page'), ' (a minute, in the car).')]);
    };
  }

  function finishStep(onFinish) {
    return (num) => {
      const out = h('div');
      const btn = h('button', { type: 'button', class: 'btn-primary' }, 'Finish setup');
      btn.addEventListener('click', () => busy(btn, out, 'Finishing…', async () => {
        await request('POST', '/api/setup/finish', {});
        if (onFinish) setTimeout(onFinish, 1200);
        return 'Done. Switch back to your home Wi-Fi if you used Glovebox\'s.';
      }));
      return doneStep(num, false, 'Done', 'Change any of this in Settings.', h('div', { class: 'row' }, btn), out);
    };
  }

  // wizard shows a focused step-by-step setup flow (one step per screen):
  // Wi-Fi -> Backups -> Extra drives -> Your car -> Review & finish.
  async function wizard(root, opts = {}) {
    root.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
    let wifi, car, ctrl;
    try {
      [wifi, car, ctrl] = await Promise.all([
        request('GET', '/api/wifi').catch(() => null),
        request('GET', '/api/car').catch(() => null),
        createSetupControls(opts),
      ]);
    } catch (e) {
      root.replaceChildren(h('p', { class: 'result bad' }, `Couldn't load the setup wizard: ${e.message}`));
      return;
    }

    const { s, a, typeBox, connBox, drivesBox, saveAndWait, isDirty, hasTarget, enabledDrives } = ctrl;
    const rerun = Boolean(wifi?.setup_done);
    const skipAll = h('button', { type: 'button', class: 'btn-quiet' }, rerun ? 'Close' : 'Skip setup');
    skipAll.addEventListener('click', async () => {
      await request('POST', '/api/setup/finish', {}).catch(() => {});
      if (opts.onFinish) opts.onFinish();
    });

    // ---- Step 1: Wi-Fi ----
    let wifiState = wifi;
    let wifiChanging = false;
    let wifiScanned = false;
    const wifiOut = h('div');
    const wifiForm = { ssid: '', password: '', country: '' };
    const wifiOther = h('input', { type: 'text', placeholder: 'Network name', autocomplete: 'off', spellcheck: 'false', oninput: (e) => { wifiForm.ssid = e.target.value; } });
    const wifiOtherField = field('Network name', wifiOther);
    const wifiList = h('select', { onchange: (e) => { wifiForm.ssid = e.target.value; wifiOtherField.hidden = wifiForm.ssid !== ''; } });
    const scanWifi = async () => {
      wifiScanned = true;
      wifiList.replaceChildren(h('option', { value: '' }, 'Scanning…'));
      try {
        const nets = await request('GET', '/api/wifi/networks');
        wifiList.replaceChildren(
          ...nets.map((n) => h('option', { value: n.ssid }, `${n.ssid}${n.secure ? '' : ' (open)'}`)),
          h('option', { value: '' }, 'Other network…'),
        );
        wifiForm.ssid = nets.length ? nets[0].ssid : '';
        wifiOtherField.hidden = wifiForm.ssid !== '';
      } catch (e) {
        wifiList.replaceChildren(h('option', { value: '' }, 'Other network…'));
        wifiOut.replaceChildren(result('bad', `Scan failed: ${e.message}`));
      }
    };
    const wifiCountry = h('select', { onchange: (e) => { wifiForm.country = e.target.value; } },
      h('option', { value: '' }, 'Unchanged'), COUNTRIES.map(([c, name]) => h('option', { value: c }, name)));
    const wifiJoinBtn = h('button', { type: 'button', class: 'btn-primary' }, 'Connect');
    wifiJoinBtn.addEventListener('click', () => busy(wifiJoinBtn, wifiOut, 'Connecting… your phone may drop off briefly.', async () => {
      const sent = Date.now();
      let res;
      try {
        res = await request('POST', '/api/wifi/join', wifiForm);
      } catch {
        for (let i = 0; i < 45 && !res; i++) {
          await sleep(2000);
          try {
            const st = await request('GET', '/api/wifi');
            if (st.last_join && new Date(st.last_join.at).getTime() >= sent - 5000) res = st.last_join;
          } catch { /* still reconnecting */ }
        }
        if (!res) throw new Error('Lost connection. Rejoin Glovebox\'s network and reload.');
      }
      if (!res.ok) throw new Error(res.error);
      wifiState = await request('GET', '/api/wifi').catch(() => ({
        ...wifiState, connected: true, ssid: res.ssid, address: res.address,
      }));
      wifiChanging = false;
      setTimeout(() => {
        if (currentIdx === 0 && steps.length > 1) currentIdx = 1;
        renderWizard();
      }, 900);
      return `Connected to ${res.ssid}${res.address ? ` as ${res.address}` : ''}.`;
    }));

    function renderWifiStep() {
      const w = wifiState;
      const where = h('p', {},
        `Glovebox is connected to ${w.ssid}. Open `,
        h('a', { href: `http://${w.hostname}.local:8080` }, `http://${w.hostname}.local:8080`),
        w.address ? [' or ', h('a', { href: `http://${w.address}:8080` }, `http://${w.address}:8080`)] : null,
        ' from any device on your network.');
      if (w.connected && !wifiChanging) {
        const changeBtn = h('button', { type: 'button' }, 'Change Wi-Fi');
        changeBtn.addEventListener('click', () => { wifiChanging = true; scanWifi(); renderWizard(); });
        return [
          result('ok', `Connected to ${w.ssid}${w.address ? ` (${w.address})` : ''}`),
          where,
          h('div', { class: 'row' }, changeBtn),
        ];
      }
      if (!wifiScanned) scanWifi();
      return [
        h('p', { class: 'wiz-intro' }, w.access_point
          ? ['Pick your home Wi-Fi network for automatic backups. ', tip(`Once connected, carry on here or open http://${w.hostname}.local:8080 from home Wi-Fi.`)]
          : 'Pick your home Wi-Fi network for automatic backups.'),
        h('div', { class: 'fields' },
          field('Network', h('div', { class: 'row' }, wifiList, h('button', { type: 'button', class: 'btn-quiet', onclick: scanWifi }, 'Scan'))),
          wifiOtherField,
          field('Password', passwordInput({
            oninput: (e) => { wifiForm.password = e.target.value; },
            onkeydown: (e) => { if (e.key === 'Enter' && !wifiJoinBtn.disabled) { e.preventDefault(); wifiJoinBtn.click(); } },
          }), 'Empty for an open network.'),
          field('Country', wifiCountry, 'For the allowed Wi-Fi channels.')),
        h('div', { class: 'row' }, wifiJoinBtn, w.connected ? h('button', { type: 'button', class: 'btn-quiet', onclick: () => { wifiChanging = false; renderWizard(); } }, 'Cancel') : null),
        wifiOut,
      ];
    }

    // ---- Step 2: Backups ----
    const backupDetails = h('div', { class: 'wiz-backup-details' }, typeBox, connBox);
    const backupToggle = h('label', { class: 'check' },
      h('input', {
        type: 'checkbox',
        checked: a.enabled,
        onchange: (e) => { a.enabled = e.target.checked; backupDetails.hidden = !a.enabled; renderStepper(); },
      }),
      h('span', {}, 'Back up clips when the car is home'));
    backupDetails.hidden = !a.enabled;

    function renderBackupStep() {
      backupDetails.hidden = !a.enabled;
      return [
        h('p', { class: 'wiz-intro' }, 'Choose where Sentry events, saved clips, and driving footage are copied when you pull into your garage.'),
        backupToggle,
        backupDetails,
      ];
    }

    // ---- Step 3: Extra drives ----
    function renderDrivesStep() {
      return [
        h('p', { class: 'wiz-intro' }, 'Optional extra USB drives for Music, Light Show, or Boombox, synced from folders on your backup server.'),
        drivesBox,
      ];
    }

    // ---- Step 4: Your car ----
    const carOut = h('div');
    const carVin = h('input', {
      type: 'text', class: 'vin-input', value: car?.vin || '', placeholder: '17 characters',
      maxlength: 17, autocomplete: 'off', spellcheck: 'false',
    });
    const carSaveBtn = h('button', { type: 'button' }, 'Save VIN');
    carSaveBtn.addEventListener('click', () => busy(carSaveBtn, carOut, 'Saving…', async () => {
      await request('PUT', '/api/car/vin', { vin: carVin.value });
      car.vin = carVin.value;
      renderStepper();
      return 'Saved.';
    }));

    function renderCarStep() {
      if (car.paired) {
        return [
          result('ok', 'Car is paired over Bluetooth for keep-awake.'),
          h('p', { class: 'wiz-intro' }, 'Glovebox will keep your car awake while backups are running.'),
          h('p', {}, h('a', { href: '#/car' }, 'Manage pairing on the Car page')),
        ];
      }
      return [
        h('p', { class: 'wiz-intro' }, ['Optional: pair with your Tesla over Bluetooth so the car stays awake until backups finish. ',
          tip('A sleeping Tesla cuts USB power. You can enter your VIN now and tap your key card in the car later.')]),
        field('VIN', h('div', { class: 'row' }, carVin, carSaveBtn), 'Found in Controls → Software, or in the Tesla app.'),
        carOut,
        h('p', {}, h('a', { href: '#/car' }, 'Pair on the Car page'), ' (takes a minute in the car with a key card).'),
      ];
    }

    // ---- Step 5: Review & Finish ----
    const finishOut = h('div');
    const finishBtn = h('button', { type: 'button', class: 'btn-primary' }, rerun ? 'Save changes' : 'Save & finish');
    finishBtn.addEventListener('click', () => busy(finishBtn, finishOut, 'Saving…', async () => {
      const shouldSave = isDirty() || (a.enabled && hasTarget());
      if (shouldSave) {
        await saveAndWait(finishOut);
      }
      await request('POST', '/api/setup/finish', {});
      if (opts.onFinish) setTimeout(opts.onFinish, 1200);
      return 'All set. Switch back to your home Wi-Fi if you used Glovebox\'s setup network.';
    }));

    function renderFinishStep() {
      const drives = enabledDrives();
      const rows = [];
      if (wifiState) {
        rows.push(['Wi-Fi', wifiState.connected
          ? `${wifiState.ssid}${wifiState.address ? ` (${wifiState.address})` : ''}`
          : 'Not connected yet']);
      }
      rows.push(['Backups', a.enabled
        ? (hasTarget() ? `${describe(a)}${a.recent ? ' + all driving' : ''}` : 'Enabled (not configured yet)')
        : 'Off']);
      rows.push(['Extra drives', drives.length
        ? drives.map((d) => `${d.name} (${s.drives[d.id].size.replace('G', ' GB').replace('M', ' MB')})`).join(', ')
        : 'None']);
      if (car) {
        rows.push(['Your car', car.paired ? 'Paired (keep-awake active)' : (car.vin ? `VIN ${car.vin} (pair in car later)` : 'Not paired yet')]);
      }
      return [
        h('p', { class: 'wiz-intro' }, 'Review your choices below. You can change any of these later in Settings.'),
        h('dl', { class: 'wiz-summary' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
        finishOut,
      ];
    }

    // ---- Step registry ----
    const steps = [];
    if (wifiState) {
      steps.push({ id: 'wifi', label: 'Wi-Fi', title: 'Connect to Wi-Fi', done: () => Boolean(wifiState?.connected), render: renderWifiStep });
    }
    steps.push({ id: 'backups', label: 'Backups', title: 'Set up automatic backups', done: () => !a.enabled || hasTarget(), render: renderBackupStep });
    steps.push({ id: 'drives', label: 'Extra drives', title: 'Extra USB drives', optional: true, done: () => enabledDrives().length > 0, render: renderDrivesStep });
    if (car) {
      steps.push({ id: 'car', label: 'Your car', title: 'Keep your car awake', optional: true, done: () => Boolean(car.paired || car.vin), render: renderCarStep });
    }
    steps.push({ id: 'finish', label: 'Finish', title: 'Ready to go', done: () => false, render: renderFinishStep });

    let currentIdx = 0;
    if (!rerun && wifiState?.connected && steps.length > 1) currentIdx = 1;

    const progressFill = h('span', { style: 'width:0%' });
    const progressEl = h('div', { class: 'wiz-progress', 'aria-hidden': 'true' }, progressFill);
    const stepperEl = h('nav', { class: 'wiz-stepper', 'aria-label': 'Setup steps' });
    const cardEl = h('div', { class: 'wiz-card' });

    function renderStepper() {
      stepperEl.replaceChildren(...steps.map((st, idx) => {
        const active = idx === currentIdx;
        const done = !active && st.done();
        const btn = h('button', {
          type: 'button',
          class: `wiz-pill${active ? ' active' : ''}${done ? ' done' : ''}`,
          'aria-current': active ? 'step' : null,
          onclick: () => { currentIdx = idx; renderWizard(); },
        }, h('span', { class: 'wiz-pill-num' }, done ? '✓' : String(idx + 1)), h('span', { class: 'wiz-pill-label' }, st.label));
        return btn;
      }));
    }

    function renderWizard() {
      renderStepper();
      progressFill.style.width = `${((currentIdx + 1) / steps.length) * 100}%`;
      const st = steps[currentIdx];
      const isFirst = currentIdx === 0;
      const isLast = currentIdx === steps.length - 1;

      const backBtn = h('button', {
        type: 'button',
        class: 'btn-quiet',
        disabled: isFirst,
        onclick: () => { if (currentIdx > 0) { currentIdx--; renderWizard(); } },
      }, '← Back');

      let nextControl;
      if (isLast) {
        nextControl = finishBtn;
      } else {
        const nextLabel = st.optional && !st.done() ? 'Skip →' : 'Next →';
        nextControl = h('button', {
          type: 'button',
          class: st.id === 'wifi' && !wifiState?.connected ? '' : 'btn-primary',
          onclick: () => { currentIdx++; renderWizard(); },
        }, nextLabel);
      }

      cardEl.replaceChildren(
        h('div', { class: 'wiz-card-head' },
          h('span', { class: 'wiz-kicker' }, `Step ${currentIdx + 1} of ${steps.length}${st.optional ? ' · Optional' : ''}`),
          h('h3', {}, st.title)),
        h('div', { class: 'wiz-card-body' }, st.render()),
        h('div', { class: 'wiz-nav' }, backBtn, nextControl),
      );
    }

    root.replaceChildren(
      h('div', { class: rerun ? 'welcome' : 'welcome hero' },
        h('div', {},
          h('h2', {}, rerun ? 'Guided setup' : ['Welcome to Glovebox', h('span', { class: 'dot' }, '.')]),
          h('p', {}, rerun ? 'Step through or jump to any section.' : 'A few quick steps to automatic backups.')),
        h('div', { class: 'row' }, rerun ? h('a', { class: 'btn btn-quiet', href: '#/settings' }, 'All settings') : null, skipAll)),
      progressEl,
      stepperEl,
      cardEl,
    );
    renderWizard();
  }

  window.GloveboxSetup = { mount, wizard };
}());
