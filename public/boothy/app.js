(function () {
  'use strict';
  const footerVersion = document.querySelector('.app-footer span:last-child');
  if (footerVersion && window.BoothyBoot?.buildVersion) footerVersion.textContent = 'Boothy · ' + window.BoothyBoot.buildVersion;
  const KEY = 'boothy-ride-lab-v1';
  const M = window.BoothyModel;
  let storageOK = true, state;
  try { state = M.restore(localStorage.getItem(KEY)); } catch { state = M.initial(); storageOK = false; }
  let tab = ['ride', 'things', 'reminders', 'parking', 'help', 'feedback', 'history', 'account', 'welcome'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'ride';
  let setupStep = 0, setupDraft = null;
  let accountSummary = null, accountLoading = false, accountRefreshQueued = false;
  let phoneTestTimer = null, phoneTestStatus = '';
  let detectionTimer, toastTimer, parkingPrompt = false, capturingParking = false;
  const $ = selector => document.querySelector(selector);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const mini = (name, green = false) => `<span class="mini-icon ${green ? 'green' : ''}">${icon(name)}</span>`;
  const button = (action, text, style = '', extra = '', name = '') => `<button type="button" class="button ${style}" data-action="${action}" ${extra}>${name ? icon(name) : ''}${text}</button>`;
  const clock = seconds => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  const isReal = () => (state.ride.clockMode || state.config.clockMode) === 'real';
  const tag = (kind, r = state.ride) => `boothy-${r.id || 'ride'}-${kind}${kind === 'before' ? '-' + (r.preArrival?.revision || 0) : ''}`;
  let popupKind = null;
  const REVIEW_KEY = 'boothy-alert-setup-v1';
  let alertsReviewed = false;
  try { alertsReviewed = localStorage.getItem(REVIEW_KEY) === 'reviewed'; } catch {}
  function reviewAlerts() {
    let d = $('#alert-setup');
    if (!d) { d = document.createElement('dialog'); d.id = 'alert-setup'; d.className = 'belongings-popup'; document.body.append(d); }
    d.innerHTML = `<h2>Hear your reminder</h2><p>Turn on sound and voice, then test your phone before your first trip.</p>
      ${button('enableAndTest', 'Enable sound & test', 'primary full')}
      <p id="setup-test-status" role="status" aria-live="polite"></p>
      ${button('confirmHeard', 'I heard it', 'outline full', 'disabled')}
      ${button('quietTrip', 'Use visual reminders only', 'text-button full')}
      ${button('reviewSettings', 'Sound & phone permissions', 'text-button full')}`;
    d.showModal();
  }
  function markReviewed() { alertsReviewed = true; try {localStorage.setItem(REVIEW_KEY, 'reviewed');} catch {} $('#alert-setup')?.close(); render(); }
  function snoozeSeconds() { const r=state.ride; return r.preArrival?.snoozeUntil ? Math.max(0, Math.ceil(isReal() ? (r.preArrival.snoozeUntil-Date.now())/1000 : (r.preArrival.snoozeUntil-r.elapsed)*60)) : 0; }
  function snoozeNotice() { return snoozeSeconds()>0 ? `<section class="card card-pad" role="status"><strong>Reminder snoozed · <span id="snooze-countdown">${clock(snoozeSeconds())}</span></strong><p class="small-copy">Arrival estimate unchanged. The reminder will ring again.</p></section>` : ''; }
  function updateChecklistFeedback() {
    const all = state.ride.items?.length && state.ride.items.every(i=>i.checked);
    const title = $('#belongings-title');
    if(title)title.textContent=all?'You’ve got everything.':popupKind==='before'?'Almost there. Check your things.':'Before you leave. Check your things.';
    const label = $('#belongings-popup [data-action=popupDone]');
    if (label) label.textContent=all?'All items collected':state.ride.stage==='arrived'?'Close checklist':'Keep travelling';
    const snooze = $('#belongings-popup [data-action=popupSnooze]'); if(snooze)snooze.hidden=Boolean(all);
    const summary = $('#belongings-popup .popup-items');
    if(summary)summary.textContent=all?'You have all your things.':state.ride.items.filter(i=>!i.checked).map(i=>i.name).join(' · ');
  }

  function closePopup() {
    window.BoothyVoice?.stop();
    window.BoothyDevice?.stopSound();
    const dialog = $('#belongings-popup');
    if (dialog?.open) dialog.close();
    popupKind = null;
  }
  function checklistMarkup() {
    return state.ride.items.map(i => `<button type="button" class="check-item ${i.checked ? 'checked' : ''}" data-action="collect" data-id="${i.id}" aria-pressed="${i.checked}"><span class="check-box">${i.checked ? icon('check') : ''}</span>${escape(i.name)}${i.checked ? '<span class="checked-caption">Got it</span>' : ''}</button>`).join('');
  }
  function showPopup(kind) {
    let dialog = $('#belongings-popup');
    if (!dialog) {
      dialog = document.createElement('dialog'); dialog.id = 'belongings-popup'; dialog.className = 'belongings-popup';
      dialog.setAttribute('aria-labelledby', 'belongings-title');
      document.body.append(dialog);
      dialog.addEventListener('cancel', () => { send('interactReminder'); window.BoothyDevice?.stopSound(); popupKind = null; });
    }
    popupKind = kind;
    dialog.innerHTML = `<p class="eyebrow">BOOTHY REMINDER</p><h2 id="belongings-title">${kind === 'before' ? 'Almost there. Check your things.' : 'Before you leave. Check your things.'}</h2><p class="popup-items">${state.ride.items.map(i => escape(i.name)).join(' · ')}</p><div class="checklist popup-checklist">${checklistMarkup()}</div><div class="button-row">${kind === 'before' ? button('popupSnooze', 'Remind me in 1 minute', 'outline full') : ''}${button('popupDone', 'Keep travelling', 'primary full')}${button('popupClose', 'Stop sound & close', 'outline full')}</div>`;
    updateChecklistFeedback();
    if (!dialog.open) dialog.showModal();
  }
  function revealChecklist() {
    send('interactReminder');
    window.BoothyVoice?.stop();
    window.BoothyDevice?.stopSound();
    const list = $('#belongings-popup .popup-checklist');
    if (!list) return;
    list.hidden = false; list.innerHTML = checklistMarkup();
    const openButton = $('#belongings-popup [data-action=popupCheck]');
    if (openButton) openButton.hidden = true;
    $('#belongings-popup [data-action=popupDone]').hidden = false;
    list.querySelector('button')?.focus();
  }
  function openNotification() {
    const route = window.BoothyNotificationRoute?.destination(location.hash, state.ride);
    if (!route) return false;
    closePopup();
    tab = route.view; render();
    history.replaceState(null, '', '#' + tab);
    if (route.checklist) { showPopup(route.checklist); revealChecklist(); }
    else if (route.focusReminder) $('#notice-region').scrollIntoView({ block: 'start' });
    if (route.message) toast(route.message);
    return true;
  }
  function updatePhoneTest() {
    const panel = $('.alert-settings');
    if (!panel) return;
    const status = panel.querySelector('.phone-test-status'); if (status) status.textContent = phoneTestStatus;
    const start = panel.querySelector('[data-action=testPhoneLater]');
    if (start) start.disabled = phoneTestTimer !== null || window.BoothyDevice?.status() !== 'enabled';
    const cancel = panel.querySelector('[data-action=cancelPhoneTest]'); if (cancel) cancel.hidden = phoneTestTimer === null;
  }
  function signal(title, body, kind) {
    if (window.BoothyNative?.ownsAlerts(state.ride)) return;
    window.BoothyDevice?.signal(title, body, tag(kind), { kind, rideId: state.ride.id, voiceText: ['before', 'end', 'eta'].includes(kind) ? window.BoothyVoice?.message(state.ride.items, kind === 'end', kind === 'eta') : '' }).then(ok => { if (!ok) toast('An alert channel could not run. Your reminder is visible here. Open Reminders and use Test alert for details.'); });
  }
  function signalChanges(previous) {
    const r = state.ride;
    if (r.preArrival?.status === 'due' && (previous.preArrival?.status !== 'due' || (r.preArrival.repeatCount || 0) > (previous.preArrival?.repeatCount || 0))) signal('Get your belongings ready', `${r.end.message}. ${r.end.reason} Items: ${r.items.map(i => i.name).join(', ')}.`, 'before');
    if (r.trackingWarningSent && !previous.trackingWarningSent) signal('Check your arrival time', 'Live timing has paused. Reconnect location or enter a new time.', 'tracking');
    if (r.transit?.status === 'due' && previous.transit?.status !== 'due') signal(r.transit.message, r.transit.reason, 'transit');
    if (r.etaReached && !previous.etaReached && !r.preArrival?.snoozeUntil && !r.items.every(i => i.checked) && !(r.preArrival?.status === 'due' && previous.preArrival?.status !== 'due')) signal('Have you arrived?', 'Your estimated arrival time has passed. Confirm arrival or update your estimate.', 'eta');
    if (r.stage === 'arrived' && previous.stage !== 'arrived' && !r.end.done) signal('Before you leave the vehicle', `${r.end.message}. ${r.end.reason} Collect: ${r.items.map(i => i.name).join(', ')}.`, 'end');
    if (previous.preArrival?.status === 'due' && r.preArrival?.status !== 'due') window.BoothyDevice?.close(tag('before', previous));
    if (previous.transit?.status === 'due' && r.transit?.status !== 'due') window.BoothyDevice?.close(tag('transit', previous));
    if (r.end?.done && !previous.end?.done) window.BoothyDevice?.close(tag('end'));
    if (previous.etaReached && (!r.etaReached || r.stage === 'arrived')) window.BoothyDevice?.close(tag('eta', previous));
    if (r.stage === 'arrived' && previous.stage !== 'arrived' && !r.end.done) showPopup('end');
    else if (r.preArrival?.status === 'due' && previous.preArrival?.status !== 'due') showPopup('before');
  }
  function updateClockLabels() {
    const snoozeLabel = $('#snooze-countdown'); if(snoozeLabel)snoozeLabel.textContent=clock(snoozeSeconds());
    const seconds = M.remainingSeconds(state.ride);
    const countdown = $('#ride-countdown'); if (countdown) countdown.textContent = M.routeFresh(state.ride) ? clock(seconds) : '—:—';
    const eta = $('#ride-eta'); if (eta) eta.textContent = !M.routeFresh(state.ride) ? 'Live timing paused' : seconds > 0 ? `About ${Math.ceil(seconds / 60)} min to arrival` : 'Estimate reached';
    const alert = $('#arrival-countdown'); if (alert) alert.textContent = seconds > 0 ? `${clock(seconds)} to estimated arrival. Get your belongings ready.` : 'Your arrival estimate has passed. Keep your belongings ready.';
    updateJourneyProgress(seconds);
  }
  function updateJourneyProgress(seconds = M.remainingSeconds(state.ride)) {
    const path = $('#journey-route'), car = $('#journey-car');
    if (!path || !car) return;
    const r = state.ride;
    if (r.clockMode === 'real' && !M.routeFresh(r)) return;
    const total = Math.max(1, Number(r.duration || 1) * 60);
    const progress = Math.max(0, Math.min(1, 1 - seconds / total));
    const length = path.getTotalLength();
    const point = path.getPointAtLength(length * progress);
    const ahead = path.getPointAtLength(Math.min(length, length * progress + 0.5));
    const angle = Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180 / Math.PI;
    car.setAttribute('transform', `translate(${point.x} ${point.y}) rotate(${angle})`);
    car.setAttribute('aria-label', `Trip progress ${Math.round(progress * 100)} percent`);
  }
  function toast(message) {
    clearTimeout(toastTimer); $('#toast').textContent = message; $('#toast').hidden = false;
    toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4000);
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { storageOK = false; }
    $('#storage-warning').hidden = storageOK;
    updateClockLabels();
    window.BoothyNative?.sync(state, window.BoothyDevice?.options(), window.BoothyVoice?.enabled());
  }
  function send(action, data) {
    if (window.BoothyNative?.available) {
      if (action === 'tick') window.BoothyNative.tick();
      else window.BoothyNative.command(action, data || {}).then(ok => { if (!ok) toast('That change could not be saved. Check phone reminder permissions and try again.'); });
      return;
    }
    const previous = state.ride;
    const previousStage = state.ride.stage;
    const previousAlert = state.ride.preArrival?.status;
    state = M.transition(state, action, { nowMs: Date.now(), ...data });
    const tickOnly = action === 'tick' && previous.elapsed === state.ride.elapsed && previous.transit.status === state.ride.transit.status && previous.preArrival.status === state.ride.preArrival.status && previous.preArrival.repeatCount === state.ride.preArrival.repeatCount && previous.etaReached === state.ride.etaReached && previous.trackingWarningSent === state.ride.trackingWarningSent;
    if (tickOnly) { updateClockLabels(); return; }
    save();
    if (state.ride.stage === 'arrived' || ['newRide', 'cancelRide'].includes(action)) window.BoothyLiveMap?.stop();
    if (action === 'tick') {
      // Keep drafts intact when a reminder becomes due while someone is editing.
      $('#notice-region').innerHTML = notices(); $('#context-panel').innerHTML = context();
      if (tab === 'ride' && !document.querySelector('details[open] form[data-form="eta"]')) $('#view').innerHTML = transitView();
      updateClockLabels();
    } else render();
    signalChanges(previous);
    updateChecklistFeedback();
    if (state.ride.completionAnnounced && !previous.completionAnnounced) { window.BoothyDevice?.stopSound(); window.BoothyVoice?.speakText('You have all your things. Safe travels.'); toast('All items collected.'); }
    if (previousStage !== 'arrived' && state.ride.stage === 'arrived') {
      tab = 'ride'; location.hash = 'ride'; render(); window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (state.ride.preArrival?.status === 'due' && previousAlert !== 'due') {
      $('#notice-region').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    if (state.ride.stage === 'detecting' && !detectionTimer) {
      detectionTimer = setTimeout(() => { detectionTimer = null; send('detect'); toast('Demo started.'); }, 1600);
    }
  }
  function changeTab(next) {
    $('#app-menu')?.close();
    tab = next; location.hash = next; render();
    if(['account','history'].includes(next))refreshAccount();
    $('#main').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  const reason = text => `<div class="reason-box"><small>YOUR ORIGINAL REASON</small><p>${escape(text)}</p></div>`;
  function setupConfig() {
    if (!setupDraft) setupDraft = { ...state.config, clockMode: 'real', transit: { ...state.config.transit, enabled: state.config.transit.enabled === true } };
    return setupDraft;
  }
  function setupProgress() {
    return `<ol class="setup-progress" aria-label="Trip setup"><li ${setupStep === 0 ? 'aria-current="step"' : ''}><span>1</span> Your things</li><li ${setupStep === 1 ? 'aria-current="step"' : ''}><span>2</span> Your reminder</li></ol>`;
  }

  function belongingIcon(name) {
    const n=name.toLowerCase();
    return /phone/.test(n) ? 'phone' : /ear|head/.test(n) ? 'earbuds' : /key/.test(n) ? 'key' : 'bag';
  }
  function itemTiles() {
    const selected=setupConfig().items.map(x=>x.trim()).filter(Boolean);
    const choices=[...new Set([...selected,'Bag','Phone','Earbuds','Keys'])].filter((n,i,a)=>a.findIndex(x=>x.toLowerCase()===n.toLowerCase())===i);
    return `<div class="belonging-tiles">${choices.map(name=>`<button type="button" class="belonging-tile ${selected.includes(name)?'selected':''}" data-action="toggleSetupItem" data-name="${escape(name)}" aria-pressed="${selected.includes(name)}">${icon(belongingIcon(name))}<span>${escape(name)}</span><span class="tile-check" aria-hidden="true">${selected.includes(name)?'✓':''}</span></button>`).join('')}</div>${button('addSetupItem','Add item','outline full','','plus')}`;
  }
  async function refreshAccount() {
    if (!window.BoothyNative?.summary) return;
    if(accountLoading){accountRefreshQueued=true;return;}
    accountLoading=true;
    try { const value=await window.BoothyNative.summary(); accountSummary=value && typeof value==='object' ? value : null; }
    catch { accountSummary=null; }
    finally { accountLoading=false; renderProfile(); if(['account','history'].includes(tab))render(); if(accountRefreshQueued){accountRefreshQueued=false;refreshAccount();} }
  }
  function welcomeView() {
    return `<section class="welcome-screen"><span class="welcome-mark">b</span><div class="welcome-art" aria-hidden="true"><span class="art-bag">${icon('bag')}</span><span class="art-phone">${icon('phone')}</span><span class="art-keys">${icon('key')}</span></div><h2>Leave nothing<br>behind.</h2><p class="small-copy">A timely nudge to collect your things.<br>For every journey, big or small.</p><div class="welcome-actions">${window.BoothyNative?.available?button('manageAccount','Continue with Google','primary full'):''}${button('goRide',window.BoothyNative?.available?'Try without an account':'Get started','outline full')}</div><p class="status-caption">${window.BoothyNative?.available?'Sign-in is optional.':'Web reminders need Boothy to stay open.'}</p></section>`;
  }
  function avatar(a) {
    const name=a?.signedIn?(a.name||a.email||'Your account'):'Guest';
    const initials=name.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]||'').join('').toUpperCase();
    let photo='';
    try { const url=new URL(a?.photoUrl||''); if(url.protocol==='https:' && (url.hostname==='googleusercontent.com'||url.hostname.endsWith('.googleusercontent.com')))photo=url.href; } catch {}
    return `<span class="profile-avatar" aria-hidden="true"><span>${escape(initials)}</span>${photo?`<img src="${escape(photo)}" alt="" referrerpolicy="no-referrer">`:''}</span>`;
  }
  function renderProfile() {
    const node=$('#sidebar-profile');if(!node)return;
    const a=accountSummary;
    node.innerHTML=`<button class="sidebar-profile" data-tab="account">${avatar(a)}<span><strong>${escape(a?.signedIn?a.name||'Your account':'Make it yours')}</strong><small>${escape(a?.signedIn?a.email||'Google account':'Sign in & keep your essentials')}</small></span>${icon('chevron')}</button>`;
  }
  function accountView() {
    const a=accountSummary, native=window.BoothyNative?.available;
    const signed=Boolean(a?.signedIn), attached=Boolean(a?.attached), disabled=a?.busy||a?.activeTrip;
    const locked=disabled?'disabled':'';
    const action=(command,label,style='',name='')=>button('accountAction',label,style,`data-command="${command}" ${locked}`,name);
    const status=a?.status||(accountLoading?'Checking your account…':'Account status unavailable. Try refreshing.');
    return `<section class="account-page">
      <div class="account-identity">${avatar(a)}<div><h2>${escape(signed?a.name||'Your account':'A place for your essentials.')}</h2><p>${escape(signed?a.email||'Google account':'Sign in once. Bring your things with you.')}</p></div></div>
      <div class="card backup-card"><div class="backup-card-heading">${mini('cloud')}<div><h3>${signed?'Your cloud copy':'Keep a copy safe'}</h3><p>Belongings · preferences · completed trips</p></div></div>
      <p class="account-status" role="status">${escape(native?status:'Cloud backup is available in the Android app. This browser keeps its own data.')}</p>
      ${a?.activeTrip?`<p class="account-lock">Finish your current trip to use account controls. Your reminders are still running.</p>${button('goRide','Return to your trip','outline full')}`:''}
      ${native&&a?.configured?(signed?(attached?action('backup',a.busy?'Working…':'Back up now','primary full','cloud'):action('connect','Connect this account','primary full','cloud')):action('signIn',a.busy?'Opening Google…':'Continue with Google','primary full','user')):''}
      ${signed&&attached?`<div class="account-secondary">${action('restore','Restore cloud copy','outline','reset')}<button class="button outline" data-tab="history">${icon('clock')}Saved trips</button></div>`:''}
      <p class="account-privacy">Active trips and exact locations stay on this phone.</p></div>
      ${signed?`<div class="account-session"><div><strong>Using another account?</strong><p>Sign out, then choose a different Google account.</p></div>${action('signOut','Sign out','outline','logout')}</div>${attached?`<div class="account-danger"><p>Remove only the copy stored in your account.</p>${action('delete','Delete cloud backup','danger-link','trash')}</div>`:''}`:''}
      <button class="account-refresh" data-action="refreshAccount">Refresh status</button>
    </section>`;
  }
  function historyView() {
    const rows=accountSummary?.history;
    if(!Array.isArray(rows))return `<section class="card card-pad empty-state">${mini('clock')}<h2>Your journeys,<br>remembered.</h2><p>${window.BoothyNative?.available?'Open the Android account controls to view saved trip summaries, or refresh below.':'Completed-trip summaries are available in the Android app. No sample trips are shown here.'}</p>${window.BoothyNative?.available?button('refreshAccount','Load trip summaries','outline full'):button('goRide','Back to your trip','primary full')}</section>`;
    return `<p class="history-count">${rows.length} completed ${rows.length===1?'trip':'trips'}</p>${rows.length?rows.map(row=>`<article class="card card-pad history-card"><div class="card-top"><h2>${escape(dateLabel(row.endedAt))}</h2><span class="pill">Completed</span></div><p class="small-copy">${icon('check')} ${Number(row.itemCount)||0} items collected</p></article>`).join(''):'<section class="card empty-state"><h2>A fresh start.</h2><p>Your completed trips will appear here.</p></section>'}`;
  }

  function readyView() {
    const c = setupConfig(), demo = c.clockMode === 'simulation';
    if (state.ride.stage === 'detecting') return `<section class="card card-pad"><h2>Starting your demo…</h2>${button('cancelDetection', 'Cancel', 'outline full')}</section>`;
    if (setupStep === 0) return `${setupProgress()}<section class="card card-pad setup-card"><form data-form="setupRoute">
      ${itemTiles()}<div class="setup-route-fields"><label class="field">Where are you going?<input name="destination" value="${escape(c.destination)}" placeholder="e.g. School or Masaka" required maxlength="100" autocomplete="off"></label>
      <label class="field">How many minutes away?<input name="duration" type="number" inputmode="numeric" min="3" max="999" value="${c.duration}" required><span class="field-note">We’ll warn you 3 minutes before arrival. On a 3-minute trip, the warning starts as you leave.</span></label>

      <details class="form-details"><summary>Starting point & parking (optional)</summary>
      <label class="field">Starting point<input name="origin" value="${escape(c.origin)}" maxlength="100" placeholder="Where you are now"></label>
      <label class="field">Travelling as<select name="transport"><option value="passenger" ${c.transport !== 'car' ? 'selected' : ''}>Passenger</option><option value="car" ${c.transport === 'car' ? 'selected' : ''}>Driver</option></select></label>
      <label class="checkbox-label"><input name="saveParking" type="checkbox" ${c.saveParking ? 'checked' : ''}><span>Save a parking note when I arrive</span></label>
      <label class="field">Parking note<input name="parkingNote" value="${escape(c.parkingNote)}" maxlength="160" placeholder="e.g. Near the entrance"></label></details>
      </div><button class="button primary full" type="submit">Next: check reminder ${icon('arrow')}</button></form></section>
      ${window.BoothyNative?.available ? '' : demo ? button('exitDemo', 'Use for a real trip', 'text-button') : `<div class="demo-entry">${button('tryDemo', 'Try a demo first', 'text-button')}</div>`}`;
    return `${setupProgress()}<section class="card card-pad setup-card"><form data-form="setupItems">
      ${itemTiles()}<input type="hidden" name="items" value="${escape(c.items.join(', '))}">
      <div class="trip-summary"><span>Going to</span><strong>${escape(c.destination)}</strong><span>About ${c.duration} minutes · reminder 3 minutes before arrival${Number(c.duration)<=3 ? " · warning starts at departure" : ""}</span></div>
      <p class="small-copy">${window.BoothyNative?.available ? (window.BoothyNative.ready() ? "Android scheduling enabled." : "Enable phone reminders in Sound & notifications before starting.") : "Keep Boothy open for timely alerts."}</p><p class="alert-summary">Sound ${window.BoothyDevice?.options().sound ? 'on' : 'off'} · Voice ${window.BoothyVoice?.enabled() ? 'on' : 'off'} · Phone alerts ${window.BoothyDevice?.status() === 'enabled' ? 'on' : 'off'}</p>
      ${!alertsReviewed ? button("reviewAlerts", "Set up sound & voice", "outline full") : ""}<div class="button-row">${button('setupBack', 'Back', 'outline')}<button type="submit" class="button primary">${demo ? 'Start demo' : 'Start trip'} ${icon('arrow')}</button></div>
      </form></section><button class="text-button" data-tab="reminders">Sound & notification settings ${icon('arrow')}</button>`;
  }

  function transitView() {
    const r = state.ride, real = r.clockMode === 'real', remaining = Math.ceil(M.remainingSeconds(r) / 60);
    const checked = r.items.filter(i => i.checked).length;
    return `<section class="card card-pad active-trip"><div class="card-top"><span class="section-label">${real ? 'ON YOUR WAY' : 'DEMO TRIP'}</span><span class="pill">${checked}/${r.items.length} items ready</span></div>
      <span class="trip-emblem">${icon("bag")}</span><h2 class="destination-title">${escape(r.destination)}</h2>
      <p class="arrival-estimate">${real ? `<strong id="ride-eta">${!M.routeFresh(r) ? 'Live timing paused' : remaining > 0 ? 'About ' + remaining + ' min to arrival' : 'Estimate reached'}</strong>` : `<strong>${remaining} demo minutes left</strong>`}</p>
      <p class="small-copy">${real ? (r.needsResume ? 'Your trip time needs checking. Enter a new time below to resume reminders.' : r.etaSource === 'route' ? (M.routeFresh(r) ? 'Updated from your road route.' : 'Reconnect location or enter a new time below. Arrival warnings are paused.') : 'Manual estimate · update it if traffic changes.') : 'Use the controls below to preview the reminders.'}</p>
      <div class="journey-timer"><span>TO ESTIMATED ARRIVAL</span><strong id="ride-countdown">${M.routeFresh(r)?clock(M.remainingSeconds(r)):"—:—"}</strong><svg viewBox="0 0 300 65" role="img" aria-label="Car progress along your trip"><path id="journey-route" d="M15 40C65 40 55 10 100 18S160 65 210 40 250 12 285 25"/><circle cx="15" cy="40" r="5"/><circle cx="285" cy="25" r="5"/><g id="journey-car" class="journey-car" transform="translate(15 40)"><path d="M-10 1-8-4-5-6H5l4 2 2 5v4h-21z"/><path d="M-5-5-3-2H5L4-5M-7 5v2m13-2v2"/><circle cx="-6" cy="4" r="2"/><circle cx="6" cy="4" r="2"/></g></svg></div>
      <div class="belonging-chips">${r.items.map(i=>`<span>${icon(belongingIcon(i.name))}${escape(i.name)}${i.checked?' ✓':''}</span>`).join('')}</div>
      <div class="timing-strip"><span>3-min warning</span><span>1-min snooze</span></div>
      ${button('openChecklist', checked === r.items.length ? 'Review my things' : 'Check my things', 'primary full', '', 'bag')}
      <div class="trip-secondary">${button('arrive', real ? 'I’ve arrived' : 'Preview arrival', 'outline full', '', 'pin')}</div>

      <details class="form-details"><summary>Taking longer? Change the time</summary><form data-form="eta"><label class="field">Minutes left<input name="minutes" type="number" inputmode="numeric" min="1" max="999" value="${Math.max(1, remaining)}" required></label><button type="submit" class="button outline full">Update time</button></form></details>
      ${real ? '' : `<div class="simulation-controls"><div class="button-row">${button('advance', 'Skip 1 minute', 'outline')}${remaining > 3 ? button('nearArrival', 'Preview arrival reminder', 'outline') : ''}</div></div>`}</section>
      <details class="form-details"><summary>Trip details</summary><p class="small-copy">${escape(r.origin)} → ${escape(r.destination)}</p>${eventLog()}${button('confirmCancel', 'Cancel this trip', 'text-button danger-action')}</details>`;
  }

  function eventLog() {
    if (!state.ride.events.length) return '';
    return `<details class="card card-pad"><summary style="font-size:12px;cursor:pointer">Trip activity · ${state.ride.events.length} events</summary><ul class="timeline">${state.ride.events.map(e => `<li><time>${String(e.minute).padStart(2, '0')} min</time><span>${escape(e.message)}</span></li>`).join('')}</ul></details>`;
  }
  function arrivalView() {
    const r = state.ride, count = r.items.filter(i => i.checked).length;
    const completed = r.end.done && count === r.items.length && r.transit.status !== 'due';
    if (completed) return `<section class="card card-pad complete-trip"><span class="completion-mark">${icon('check')}</span><h2>All your things are with you.</h2><p class="small-copy">${escape(r.destination)}</p>${button('newRide', 'Start another trip', 'primary full')}</section>`;
    return `<section class="card card-pad"><div class="card-top"><span class="section-label">YOU’VE ARRIVED</span><span class="pill">${count}/${r.items.length} collected</span></div><h2 class="destination-title">Got everything?</h2><p class="small-copy">Tick each item once it’s with you.</p>
      <div class="collection-progress" aria-label="${count} of ${r.items.length} items collected"><span style="width:${r.items.length?count/r.items.length*100:0}%"></span></div><div class="checklist">${checklistMarkup()}</div>
      ${button('finishTrip', 'Finish trip', 'primary full', count !== r.items.length ? 'disabled' : '')}
      ${r.transit.status === 'due' ? '<p class="small-copy">You also have a reminder to handle above.</p>' : ''}
      ${r.saveParking && state.parking ? '<button class="text-button" data-tab="parking">View saved parking '+icon('arrow')+'</button>' : ''}
      <details class="form-details"><summary>Your arrival reminder</summary><p class="small-copy">${escape(r.end.message)}<br>${escape(r.end.reason)}</p></details></section>`;
  }

  function remindersView() { return alertOptions(); }
  function thingsView() {
    const c = state.config, enabled = c.transit.enabled === true;
    const active = ['inTransit', 'arrived'].includes(state.ride.stage);
    const items = active ? state.ride.items.map(i => i.name) : setupConfig().items;
    return `<section class="card card-pad"><h2>Your belongings</h2><form data-form="belongings"><label class="field">What are you taking?<input name="items" value="${escape(items.join(', '))}" maxlength="400" required><span class="field-note">Separate items with commas. Up to 12.</span></label><button class="button primary full" type="submit">Save my things</button></form></section>
    <details class="card card-pad optional-reminders"><summary>Another reminder along the way</summary><form data-form="extraReminder"><label class="checkbox-label"><input type="checkbox" name="enabled" data-extra-reminder ${enabled ? 'checked' : ''}><span>Add an extra reminder</span></label><fieldset ${enabled ? '' : 'disabled'}><label class="field">Remind me to<input name="transitMessage" value="${escape(c.transit.message)}" required maxlength="140" placeholder="e.g. Call someone"></label><label class="field">Why?<input name="transitReason" value="${escape(c.transit.reason)}" required maxlength="280"></label><label class="field">Minutes after starting<input name="at" type="number" min="1" max="999" value="${c.transit.at}" required></label></fieldset><button type="submit" class="button outline full">Save reminder</button></form></details>`;
  }
  function helpView() {
    return `<section class="card card-pad"><h2>One trip. Three steps.</h2><ol class="help-list"><li>Set your destination and arrival estimate.</li><li>Add the things you’re taking.</li><li>Start the ride. When Boothy reminds you, check each item before leaving.</li></ol></section>
    <section class="card card-pad"><h2>About your reminders</h2><p class="small-copy">The first warning is 3 minutes before your estimate. A 3-minute trip warns at departure. With voice enabled, a brief chime comes first, then your spoken reminder and the remaining tone. If you don’t respond, it repeats once after a minute. Opening the checklist or stopping the sound cancels that repeat.</p><p class="small-copy">Snooze gives you 1 more minute. You confirm when you’ve arrived.</p><details class="form-details"><summary>Location, privacy & background use</summary><p class="small-copy">The browser version needs to stay open for timely reminders. A map pin alone does not change your arrival time. When road routing is connected, the app labels route estimates separately.</p><p class="small-copy">Trip details and parking stay on this device. Opening a map shares the viewed area with its map provider. Live routing sends your position and destination to the route provider only when you turn it on. You can stop location at any time.</p><p class="small-copy">Voice uses your phone’s available voice and audio output. Try it with your headphones before a trip. Phone settings control volume, banners and Do Not Disturb.</p></details></section>
    <button class="button outline full" data-tab="feedback">Report a problem / suggest an improvement ${icon('arrow')}</button>`;
  }
  function feedbackView() {
    return `<section class="card card-pad"><p class="small-copy">Describe a problem or suggest an improvement. Only what you write below, this app’s version, and your current sound/voice settings go into the email draft. No trip locations or belongings are added automatically.</p><form data-form="feedback">
      <label class="field">What is this about?<select name="kind"><option>Problem</option><option>Suggestion</option></select></label>
      <label class="field">What happened, or what would help?<textarea name="message" required maxlength="1200"></textarea></label>
      <label class="field">What did you expect? (optional)<textarea name="expected" maxlength="500"></textarea></label>
      <label class="field">Phone model & Android version (optional)<input name="phone" maxlength="100" placeholder="e.g. Tecno Camon 12 Pro, Android 9"></label>
      <label class="field">Screen at the time<select name="screen"><option>Not specified</option><option>App open</option><option>Using another app</option><option>Screen locked</option></select></label>
      <button class="button primary full" type="submit">Prepare feedback</button></form>
      <div id="feedback-draft" hidden><div class="divider"></div><label class="field">Your report<textarea id="feedback-report" rows="10" readonly></textarea></label><a id="feedback-email" class="button primary full">Open email draft</a>${button('copyFeedback','Copy report','outline full')}<p class="small-copy">To: <a href="mailto:alabivictordaniel@gmail.com">alabivictordaniel@gmail.com</a>. Your email address is shared when you send from your email app. Don’t include passwords, PINs or private locations.</p></div><p id="feedback-result" role="status" aria-live="polite"></p></section>`;
  }

  function alertOptions() {
    const device = window.BoothyDevice;
    const prefs = device?.options() || {}, capabilities = device?.capabilities() || {};
    const notificationStatus = device?.status() || 'unavailable';
    return `<section class="card card-pad alert-settings"><div class="section-title">${mini('bell')}<div><h2>Sound & notifications</h2></div></div>
      <label class="checkbox-label"><input type="checkbox" data-alert="sound" ${prefs.sound ? 'checked' : ''} ${capabilities.sound ? '' : 'disabled'}><span>Play a reminder tone · 15 seconds${capabilities.sound ? '' : ' · unavailable here'}</span></label>
      <label class="field">Reminder tone<select data-tone aria-label="Reminder tone">${(window.BoothyDevice?.tones() || []).map(t => `<option value="${t.id}" ${prefs.tone === t.id ? 'selected' : ''}>${t.name}</option>`).join('')}</select></label>
      <label class="checkbox-label"><input type="checkbox" data-alert="vibration" ${prefs.vibration ? 'checked' : ''} ${capabilities.vibration ? '' : 'disabled'}><span>Vibrate${capabilities.vibration ? ' on supported devices' : ' · unavailable here'}</span></label>
      <div class="button-row">${button('notifications', window.BoothyNative?.available ? 'Check phone permissions' : notificationStatus === 'enabled' ? 'Turn phone alerts off' : 'Enable phone alerts', 'outline small', !window.BoothyNative?.available && (notificationStatus === 'unavailable' || notificationStatus === 'blocked') ? 'disabled' : '', 'bell')}${button('testAlert', 'Test alert', 'outline small', '', 'check')}${button('stopSound', 'Stop sound', 'outline small')}</div>
      ${window.BoothyNative?.available ? `<div class="native-readiness"><p class="small-copy">${window.BoothyNative.ready() ? 'Android reminders are enabled.' : 'Allow alarms and notifications so Boothy can remind you with the screen locked.'}</p>${button('nativePermissions', 'Set up phone reminders', 'outline full')}</div>` : ''}
      <p class="status-caption">${notificationStatus === 'enabled' ? 'Phone notifications are enabled.' : notificationStatus === 'blocked' ? 'Phone alerts are blocked. Enable notifications in phone or browser settings.' : notificationStatus === 'unavailable' ? 'Phone alerts are unavailable in this browser. On iPhone, open Boothy from a Home Screen app to check support.' : 'Phone alerts ask for permission only when you enable them.'} ${window.BoothyNative?.available ? "Android schedules these reminders. Reopen Boothy after restarting your phone or force-stopping the app." : "Keep this browser page open for timely alerts."}</p>
      <div class="divider"></div><label class="checkbox-label"><input type="checkbox" data-voice ${window.BoothyVoice?.enabled() ? 'checked' : ''} ${window.BoothyVoice?.supported() ? '' : 'disabled'}><span>Speak my belongings reminder</span></label><p class="small-copy">${window.BoothyVoice?.supported() ? 'Uses your phone’s current audio output. Try it with your headphones.' : 'Voice isn’t available on this device.'}</p><div class="button-row">${button('testVoice', 'Preview voice', 'outline small', window.BoothyVoice?.supported() ? '' : 'disabled')}${button('stopVoice', 'Stop voice', 'outline small')}</div><p class="status-caption voice-status" role="status"></p>
      ${window.BoothyNative?.available ? `<details class="form-details"><summary>Reminder diagnostics</summary>${button("nativeDiagnostics","Show recent checks","outline full")}<p class="status-caption native-diagnostics" role="status"></p></details>` : ""}
      <details class="form-details notification-diagnostics"><summary>Test phone notifications</summary>
      <p class="small-copy">${window.BoothyNative?.available ? "Schedule a test, then lock your screen. Android will trigger it in 20 seconds using your selected tone and vibration settings." : "Send a test in 20 seconds, then switch apps or lock your screen. Keep this tab open. Your phone controls the notification sound and banner."}</p>
      <div class="button-row">${button('testPhoneLater', 'Test phone alert in 20 seconds', 'outline full', notificationStatus !== 'enabled' || phoneTestTimer !== null ? 'disabled' : '')}${button('cancelPhoneTest', 'Cancel test', 'outline small', phoneTestTimer === null ? 'hidden' : '')}</div>
      <p class="status-caption phone-test-status" role="status" aria-live="polite">${escape(phoneTestStatus)}</p>
      <details class="form-details"><summary>No banner? Check these settings</summary><p class="small-copy">1. In Chrome, open this site’s page information → Permissions → Notifications → Allow. Then enable phone alerts above.</p><p class="small-copy">2. In Android Settings → Apps → Chrome (or Boothy) → Notifications, allow notifications and choose an alerting category. Enable “Pop on screen” or “Floating notifications” if available. Names vary by phone.</p><p class="small-copy">3. Check Do Not Disturb. Pull down the notification tray: an alert may be there even without a banner.</p><p class="small-copy">${window.BoothyNative?.available ? "This test uses Android’s alarm system. Diagnostics show whether Android received the alarm and started playback; you still need to confirm that you heard it." : "This test uses the open page’s timer. A delayed or missing test means background delivery is not yet proven on your phone."}</p></details></details></section>`;
  }
  function dateLabel(iso) {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? 'Saved on this device' : date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function parkingView() {
    const p = state.parking;
    const gps = p?.coords;
    return `${p ? `<section class="card"><div class="card-pad"><div class="card-top"><span class="section-label">YOUR LAST SAVED SPOT</span><span class="pill ${gps ? '' : 'neutral'}">${gps ? 'GPS saved' : p.source === 'simulation' ? 'Simulated spot' : 'Location note'}</span></div><h2 class="reminder-message">${escape(p.location)}</h2><p class="help">${escape(p.note) || 'No additional note.'}</p>${button('parkingPrompt', 'Remind me where I parked', 'dark full', '', 'pin')}
      ${gps ? `<p class="gps-detail">${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} · accuracy ±${Math.round(gps.accuracy)} m</p><a class="button outline full" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(gps.lat + ',' + gps.lng)}&travelmode=walking" target="_blank" rel="noopener noreferrer">${icon('arrow')}Walking directions in Maps</a>${gps.accuracy > 80 ? '<p class="small-copy">The GPS fix is broad. Keep a landmark or bay number in your note, or capture again outdoors.</p>' : ''}` : '<p class="small-copy">This is a text note, not a measured GPS position. Capture your current spot below if you’re beside your car.</p>'}
      <p class="saved-time">Saved ${escape(dateLabel(p.savedAt))}. Kept between rides and page reloads.</p></div></section>` : `<section class="card empty-state">${mini('pin', true)}<h2>A spot worth remembering.</h2><p>Save a location note, or capture your current GPS spot when you’re beside your car.</p>${button('goRide', 'Go to your ride', 'outline', '', 'arrow')}</section>`}
      <section class="card form-card"><div class="section-title">${mini('edit', true)}<div><h2>${p ? 'Update your parking note' : 'Save a parking note'}</h2><p class="small-copy">Keep enough detail to find your car.</p></div></div><form data-form="parking">
      <label class="field">Location<input name="location" value="${escape(p?.location || '')}" placeholder="e.g. Impact Hub, Abuja" required maxlength="100"></label>
      <label class="field">How will I find it?<textarea name="note" maxlength="160" placeholder="e.g. Front entrance, space B12">${escape(p?.note || '')}</textarea></label>
      <button class="button outline full" type="submit">Save parking note</button></form><div class="divider"></div>${button('captureParking', capturingParking ? 'Capturing location…' : 'Save my current GPS spot', 'dark full', capturingParking ? 'disabled' : '', 'pin')}<p class="status-caption">Location permission is requested only when you tap this button. GPS coordinates stay on this device; opening Maps shares that saved spot with Google Maps.</p></section>`;
  }
  function notices() {
    const r = state.ride;
    let result = snoozeNotice();
    if (r.stage === 'inTransit' && r.items?.length && r.items.every(i=>i.checked)) result += '<section class="card card-pad" role="status"><strong>All items collected</strong><p class="small-copy">Belongings reminders stopped. Confirm when you arrive.</p></section>';
    if (r.stage === 'inTransit' && r.preArrival?.status === 'due') {
      const remaining = Math.ceil(M.remainingSeconds(r) / 60);
      result += `<section class="reminder-alert pre-arrival-alert" role="alert"><h2 class="reminder-message">${r.etaReached ? 'Check your things before you leave.' : 'Almost there. Get your things ready.'}</h2>${button('openChecklist', 'Check my things', 'primary full', '', 'bag')}</section>`;
    }
    if (r.stage === 'inTransit' && r.clockMode === 'real' && r.etaReached) result += `<section class="reminder-alert" role="alert"><span class="section-label">ARRIVAL CHECK</span><h2 class="reminder-message">Have you arrived?</h2><p class="help">Your estimated arrival time has passed.</p>${button('arrive', 'Yes · check my belongings', 'dark full', '', 'bag')}</section>`;
    if (r.transit?.status === 'due') result += `<section class="reminder-alert"><div class="card-top"><span class="section-label">${r.stage === 'arrived' ? 'UNHANDLED IN-TRANSIT REMINDER' : 'IN-TRANSIT REMINDER'}</span><span class="pill orange">Now due · ${r.transit.at} min</span></div><h2 class="reminder-message">${escape(r.transit.message)}</h2>${reason(r.transit.reason)}<div class="button-row">${button('ackTransit', 'Done', 'primary', '', 'check')}${r.stage === 'inTransit' ? button('snooze', 'Snooze 1 min', 'outline', '', 'clock') : ''}</div></section>`;
    if (parkingPrompt && state.parking) result += `<section class="reminder-alert"><div class="card-top"><span class="section-label">PARKING REMINDER</span><span class="pill neutral">Your saved note</span></div><h2 class="reminder-message">Your car is at ${escape(state.parking.location)}.</h2>${reason(state.parking.note || 'You saved this location so you could find your car after the ride.')}${button('dismissParking', 'Got it', 'outline', '', 'check')}</section>`;
    return result;
  }
  function context() { return ''; }

  function render() {
    const focus = document.activeElement;
    const action = focus?.dataset?.action, itemId = focus?.dataset?.id;
    const titles = {
      ride: ['', state.ride.stage === 'inTransit' ? 'Your trip' : state.ride.stage === 'arrived' ? 'Before you go' : setupStep===0?'What are you taking?':'Ready when you are.', state.ride.stage === 'ready' ? 'Pick your things. We’ll give you a nudge.' : ''],
      things: ['', 'Your things, remembered.', ''],
      help: ['', 'A little help.', ''],
      feedback: ['', 'Help improve Boothy.', ''],
      reminders: ['', 'Your kind of reminder.', ''],
      history: ['', 'Your trips', 'A little peace of mind.'],
      account: ['', 'Account & backup', 'Your essentials, wherever you go.'],
      welcome: ['', '', ''],
      parking: ['', 'Your parking spot', '']
    };
    const title = titles[tab] || titles.ride;
    $('#main').dataset.screen = tab === 'ride' ? state.ride.stage : tab;
    const mode = $('#mode-notice');
    if (mode) { mode.hidden = true; mode.innerHTML = `<span class="simulation-dot"></span><strong>${isReal() ? 'Ride timer mode' : 'Simulation mode'}</strong><span>${isReal() ? 'Your manual arrival estimate · keep Boothy open for timely alerts.' : 'Trips and locations are simulated. Test every state at your pace.'}</span>`; }
    $('#page-eyebrow').textContent = title[0]; $('#page-title').textContent = title[1]; $('#page-subtitle').textContent = title[2];
    document.querySelectorAll('.nav-item').forEach(el => { el.classList.toggle('active', el.dataset.tab === tab); if (el.dataset.tab === tab) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); });
    $('#notice-region').innerHTML = notices();
    $('#view').innerHTML = tab === 'welcome' ? welcomeView() : tab === 'account' ? accountView() : tab === 'history' ? historyView() : tab === 'reminders' ? remindersView() : tab === 'things' ? thingsView() : tab === 'help' ? helpView() : tab === 'feedback' ? feedbackView() : tab === 'parking' ? parkingView() : state.ride.stage === 'inTransit' ? transitView() : state.ride.stage === 'arrived' ? arrivalView() : readyView();
    renderProfile();
    $('#context-panel').innerHTML = context();
    updateClockLabels();
    $('#storage-warning').hidden = storageOK;
    if (action && !focus?.closest('#belongings-popup')) document.querySelector(`[data-action="${action}"]${itemId !== undefined ? `[data-id="${itemId}"]` : ''}`)?.focus({ preventScroll: true });
  }
  document.addEventListener('click', async e => {
    const navigation = e.target.closest('[data-tab]');
    if (navigation) { changeTab(navigation.dataset.tab); return; }
    const themeChoice = e.target.closest('[data-theme-choice]');
    if (themeChoice) { window.BoothyTheme?.set(themeChoice.dataset.themeChoice); return; }
    const control = e.target.closest('[data-action]');
    if (!control) return;
    const a = control.dataset.action;
    if(a==='reviewAlerts'){reviewAlerts();return;}
    if(a==='reviewSettings'){$('#alert-setup')?.close();changeTab('reminders');return;}
    if(a==='enableAndTest'){
      control.disabled=true;
      window.BoothyDevice.setOption('sound',true); window.BoothyDevice.setOption('vibration',true); window.BoothyVoice.setEnabled(true);
      try { await window.BoothyNative?.sync(state,window.BoothyDevice.options(),true); await window.BoothyDevice.test(); $('#setup-test-status').textContent='Did you hear it? Confirm below. If silent, check media volume and phone permissions.'; $('#alert-setup [data-action=confirmHeard]').disabled=false; }
      catch {$('#setup-test-status').textContent='The test could not start. Check Sound & phone permissions.';}
      finally{control.disabled=false;} return;
    }
    if(a==='confirmHeard'){markReviewed();return;}
    if(a==='quietTrip'){
      window.BoothyDevice.setOption('sound',false); window.BoothyDevice.setOption('vibration',false);window.BoothyVoice.setEnabled(false);
      await window.BoothyNative?.sync(state,window.BoothyDevice.options(),false);markReviewed();return;
    }

    if (a === 'copyFeedback') {
      const report=$('#feedback-report');
      if(!report)return;
      try { await navigator.clipboard.writeText(report.value); $('#feedback-result').textContent='Report copied. Paste it into an email to alabivictordaniel@gmail.com.'; }
      catch { report.focus(); report.select(); $('#feedback-result').textContent='Select and copy the report, then email it to alabivictordaniel@gmail.com.'; }
      return;
    }
    if (a === 'account') { changeTab('account'); return; }
    if (a === 'manageAccount') { changeTab('account'); return; }
    if (a === 'accountAction') {
      const command=control.dataset.command;
      if(!['signIn','connect','backup','restore','delete','signOut'].includes(command)||accountSummary?.busy||accountSummary?.activeTrip)return;
      const ok=await window.BoothyNative?.accountAction?.(command);
      if(ok===false)toast('Account action unavailable. Refresh and try again.');
      refreshAccount();return;
    }
    if (a === 'refreshAccount') { refreshAccount(); return; }
    if (a === 'toggleSetupItem') {
      const c=setupConfig(),name=control.dataset.name;
      c.items=c.items.includes(name)?c.items.filter(x=>x!==name):[...c.items,name].slice(0,12);
      render();return;
    }
    if (a === 'addSetupItem') {
      let d=$('#add-item');if(!d){d=document.createElement('dialog');d.id='add-item';d.className='belongings-popup';document.body.append(d);}
      d.innerHTML=`<h2>One more thing?</h2><form data-form="addSetupItem"><label class="field">Item name<input name="name" required maxlength="50" autocomplete="off" placeholder="e.g. Water bottle"></label><button class="button primary full" type="submit">Add item</button></form>${button('closeAddItem','Cancel','outline full')}`;d.showModal();return;
    }
    if (a === 'closeAddItem') { $('#add-item')?.close();return; }
    if (a === 'openMenu') { window.BoothyTheme?.sync(); refreshAccount(); $('#app-menu').showModal(); return; }
    if (a === 'closeMenu') { $('#app-menu').close(); return; }
    if (a === 'nativeDiagnostics') { const entries=await window.BoothyNative?.diagnostics(); const out=$('.native-diagnostics'); if(out) out.textContent=Array.isArray(entries) ? entries.slice(0,12).map(e=>new Date(e.time).toLocaleTimeString()+' · '+e.event).join(' / ') : 'Could not load diagnostics.';return; }
    if (a === 'nativePermissions') { window.BoothyNative?.requestPermissions(); return; }
    if (a === 'testVoice') {
      const result = $('.voice-status'); if (result) result.textContent = 'Starting voice…';
      const items = state.ride.items || setupConfig().items.map(name => ({ name, checked: false }));
      const ok = await window.BoothyVoice?.speak(items, false, true);
      if (result?.isConnected) result.textContent = ok ? 'Voice started. Check your speaker or connected headphones.' : 'Voice could not start. Check your device’s speech and volume settings.';
      return;
    }
    if (a === 'stopVoice') { window.BoothyVoice?.stop(); return; }
    if (a === 'confirmCancel') {
      let dialog = $('#cancel-trip');
      if (!dialog) { dialog = document.createElement('dialog'); dialog.id = 'cancel-trip'; dialog.className = 'belongings-popup'; dialog.setAttribute('aria-labelledby', 'cancel-title'); document.body.append(dialog); }
      dialog.innerHTML = `<h2 id="cancel-title">Cancel this trip?</h2><p class="small-copy">This stops its reminders and location tracking.</p><div class="button-row">${button('keepTrip','Keep trip','outline')}${button('cancelRide','Cancel trip','primary')}</div>`; dialog.showModal(); return;
    }
    if (a === 'keepTrip') { $('#cancel-trip')?.close(); return; }
    if (a === 'cancelRide') { $('#cancel-trip')?.close(); closePopup(); setupDraft = null; setupStep = 0; send('cancelRide'); return; }
    if (a === 'openTripMap') return; // Hidden until live maps are ready for release.
    if (a === 'setupBack') { setupStep = 0; render(); return; }
    if (a === 'tryDemo') { setupDraft = { ...state.config, clockMode: 'simulation', destination: 'Demo destination', origin: 'Demo start', duration: 5, items: ['Phone', 'Bag'], transit: { ...state.config.transit, enabled: false } }; setupStep = 0; render(); return; }
    if (a === 'exitDemo') { setupDraft = null; setupStep = 0; render(); return; }
    if (a === 'finishTrip') {
      if (!state.ride.items.every(i => i.checked)) return;
      if (state.ride.transit.status === 'due') { toast('Handle the extra reminder above first.'); return; }
      closePopup(); send('ackEnd'); return;
    }
    if (a === 'newRide') { setupStep = 0; setupDraft = null; }
    if (a === 'stopSound') { send('interactReminder'); window.BoothyVoice?.stop(); window.BoothyDevice?.stopSound(); toast('Sound stopped.'); return; }
    if (a === 'popupDone') { const kind = popupKind; closePopup(); send(kind === 'end' ? 'ackEnd' : 'ackPreArrival'); return; }
    if (a === 'popupClose') { send('interactReminder'); closePopup(); return; }
    if (a === 'openChecklist') { showPopup(state.ride.stage === 'arrived' ? 'end' : 'before'); revealChecklist(); return; }
    if (a === 'popupCheck') {
      revealChecklist(); return;
    }
    if (a === 'popupSnooze') { closePopup(); send('snoozePreArrival'); toast(isReal() ? 'Reminder snoozed for 1 minute. Arrival estimate unchanged.' : 'Snoozed. Advance 1 minute to test it.'); return; }
    if (a === 'toggleTheme') { window.BoothyTheme?.toggle(); return; }
    if (a === 'chooseClock' && state.ride.stage === 'ready') {
      send('configure', { config: { ...state.config, clockMode: control.dataset.value === 'real' ? 'real' : 'simulation' } }); return;
    }
    if (a === 'cancelPhoneTest') {
      window.BoothyNative?.cancelTest();
      clearTimeout(phoneTestTimer); phoneTestTimer = null; phoneTestStatus = 'Test cancelled.'; updatePhoneTest(); return;
    }
    if (a === 'testPhoneLater') {
      if (phoneTestTimer !== null) return;
      if (window.BoothyDevice?.status() !== 'enabled') { toast('Enable phone alerts first.'); return; }
      if (window.BoothyNative?.available) { const ok=await window.BoothyNative.testLater(); if(ok)phoneTestTimer=setTimeout(()=>{phoneTestTimer=null;updatePhoneTest();},22000); phoneTestStatus=ok ? 'Android scheduled the test. Lock your screen now, then check sound, vibration and the notification tray.' : 'Enable alarms and notifications first.';updatePhoneTest();return; }
      const expectedAt = Date.now() + 20000;
      phoneTestStatus = 'Test set. Switch apps now, or lock your screen. Keep Boothy’s tab open.';
      phoneTestTimer = setTimeout(async () => {
        // Clear the pending state only once the delivery request has settled.
        let result;
        try { result = await window.BoothyDevice.testPhone(); } catch { result = 'failed'; }
        phoneTestTimer = null;
        const late = Date.now() - expectedAt > 5000;
        phoneTestStatus = result === 'requested' ? (late ? 'The test was requested late; the browser may have paused Boothy. Check your notification tray.' : 'Phone notification requested. Check for a banner or pull down the notification tray. Delivery is not yet confirmed.') : result === 'blocked' ? 'Notifications are blocked. Check the settings below.' : result === 'off' ? 'Phone alerts are off. Enable them and try again.' : 'The phone notification could not be requested. Check permission and try again.';
        updatePhoneTest();
      }, 20000);
      updatePhoneTest(); return;
    }
    if (a === 'notifications') {
      let status;
      try { status = await window.BoothyDevice?.toggleNotifications(); } catch { toast('Notification permission could not be requested. Check the settings below.'); return; }
      toast(status === 'enabled' ? (window.BoothyNative?.available ? 'Android notifications are enabled.' : 'Phone alerts enabled. Keep Boothy open for the ride timer.') : status === 'off' ? 'Phone alerts are off.' : status === 'blocked' ? 'Notification access is blocked. In-app alerts are still on.' : 'Phone alerts are unavailable in this browser.');
      const panel = document.querySelector('.alert-settings'); if (panel) panel.outerHTML = alertOptions(); else render(); return;
    }
    if (a === 'testAlert') {
      const panel = control.closest('.alert-settings');
      let result = panel?.querySelector('.alert-test-result');
      if (!result && panel) {
        result = document.createElement('p'); result.className = 'status-caption alert-test-result';
        result.setAttribute('role', 'status'); result.setAttribute('aria-live', 'polite'); panel.append(result);
      }
      control.disabled = true;
      if (result) result.textContent = 'Testing your selected alerts…';
      try {
        const report = await window.BoothyDevice?.test();
        if (!report || typeof report !== 'object') throw new Error('Reload required');
        const labels = { off: 'off', started: 'playback started', requested: 'requested from your phone', unavailable: 'unavailable here', blocked: 'blocked by your browser', failed: 'could not start' };
        const summary = `Sound: ${labels[report.sound] || 'unknown'}. Vibration: ${labels[report.vibration] || 'unknown'}. Phone notification: ${labels[report.notification] || 'unknown'}.`;
        const allOff = Object.values(report).every(value => value === 'off');
        const guidance = allOff ? 'Turn on sound or vibration above, then test again.' : 'Did you hear or feel it? If not, check media volume, silent/Do Not Disturb settings and connected headphones. A browser request cannot confirm that you heard or felt an alert.';
        if (result) result.textContent = `${summary} ${guidance}`;
        else toast(`${summary} ${guidance}`);
      } catch {
        const message = 'The alert test could not finish. Reload Boothy and try again.';
        if (result) result.textContent = message; else toast(message);
      } finally { control.disabled = false; }
      return;
    }
    if (a === 'captureParking') {
      if (capturingParking) return;
      const form = document.querySelector('form[data-form="parking"]');
      const locationText = form?.elements.namedItem('location').value.trim() || state.parking?.location || 'My parking spot';
      const note = form?.elements.namedItem('note').value.trim() || state.parking?.note || '';
      capturingParking = true; control.disabled = true; control.textContent = 'Capturing location…';
      try { const coords = await window.BoothyDevice.captureParking(); send('captureParking', { coords, location: locationText, note }); toast('GPS parking spot saved with its accuracy.'); }
      catch (error) { toast(error.message); }
      finally {
        capturingParking = false;
        const captureButton = document.querySelector('[data-action="captureParking"]');
        if (captureButton) { captureButton.disabled = false; captureButton.innerHTML = icon('pin') + 'Save my current GPS spot'; }
      }
      return;
    }
    if (a === 'goRide') { changeTab('ride'); return; }
    if (a === 'parkingPrompt' || a === 'dismissParking') { parkingPrompt = a === 'parkingPrompt'; render(); if (parkingPrompt) $('#notice-region').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (a === 'cancelDetection') { clearTimeout(detectionTimer); detectionTimer = null; }
    if (a === 'depart') window.BoothyDevice?.unlockAudio();
    if (['ackTransit', 'ackPreArrival', 'ackEnd', 'snooze', 'arrive', 'newRide'].includes(a)) window.BoothyDevice?.stopSound();
    const wasChecked = a === 'collect' && state.ride.items?.find(i => i.id === Number(control.dataset.id))?.checked;
    send(a, { id: control.dataset.id });
    if (a === 'collect') {
      const item = state.ride.items?.find(i => i.id === Number(control.dataset.id));
      if (item?.checked && !wasChecked && !state.ride.items.every(i=>i.checked)) window.BoothyDevice?.confirmItem();
      const list = $('#belongings-popup .popup-checklist');
      if (list && !list.hidden) { list.innerHTML = checklistMarkup(); list.querySelector(`[data-id="${control.dataset.id}"]`)?.focus(); }
    }
    if (a === 'newRide') toast('Ready for your next trip.');
    if (a === 'snooze') toast(isReal() ? 'Snoozed for 1 minute.' : 'Snoozed. Advance 1 minute to see the same reminder again.');
  });
  document.addEventListener('submit', async e => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    if (!form.reportValidity()) return;
    if(form.dataset.form === 'feedback') {
      const value=name=>form.elements.namedItem(name)?.value || '';
      const report=window.BoothyFeedback.compose({kind:value('kind'),message:value('message'),expected:value('expected'),phone:value('phone'),screen:value('screen'),version:window.BoothyBoot?.buildVersion || 'web',sound:window.BoothyDevice?.options().sound===true,voice:window.BoothyVoice?.enabled()===true});
      const panel=$('#feedback-draft');panel.hidden=false;
      $('#feedback-report').value=report.body;
      const link=$('#feedback-email');link.href=report.url;
      $('#feedback-result').textContent='Draft ready. Open your email app and send it, or copy the report. Nothing has been sent yet.';
      panel.scrollIntoView({block:'nearest',behavior:'smooth'});return;
    }
    const f = name => form.elements.namedItem(name);
    const text = name => f(name).value.trim();
    const requireText = name => {
      if (text(name)) return true;
      f(name).setCustomValidity('Please enter a message, not just spaces.'); f(name).reportValidity(); return false;
    };
    if (form.dataset.form === 'addSetupItem') {
      const name=text('name');if(!name)return;
      const c=setupConfig();if(c.items.length>=12){toast('Up to 12 items per trip.');return;}
      if(!c.items.some(x=>x.toLowerCase()===name.toLowerCase()))c.items=[...c.items,name];
      $('#add-item')?.close();render();return;
    } else if (form.dataset.form === 'setupRoute') {
      if(!setupConfig().items.some(x=>x.trim())){toast('Choose at least one item.');return;}
      if (!requireText('destination')) return;
      setupDraft = { ...setupConfig(), destination: text('destination'), duration: Number(f('duration').value), origin: text('origin') || 'Starting point', transport: f('transport').value, saveParking: f('saveParking').checked, parkingNote: text('parkingNote') };
      setupStep = 1; render(); $('#view input')?.focus();
    } else if (form.dataset.form === 'belongings') {
      const items = [...new Set(text('items').split(',').map(i => i.trim().slice(0, 50)).filter(Boolean))].slice(0,12);
      if (!items.length) { f('items').setCustomValidity('Add at least one item.'); f('items').reportValidity(); return; }
      send('updateItems', { items }); if (setupDraft) setupDraft.items = items; toast('Your things are saved.');
    } else if (form.dataset.form === 'setupItems') {
      const items = [...new Set(text('items').split(',').map(i => i.trim()).filter(Boolean))].slice(0, 12);
      if (!items.length) { f('items').setCustomValidity('Add at least one item.'); f('items').reportValidity(); return; }
      if (!alertsReviewed && setupConfig().clockMode === 'real') { reviewAlerts(); return; }
      if (window.BoothyNative?.available && setupConfig().clockMode === 'real' && !window.BoothyNative.ready()) { toast('Set up phone reminders from the menu first.'); changeTab('reminders'); return; }
      window.BoothyDevice?.unlockAudio();
      send('configure', { config: { ...setupConfig(), items } });
      send('depart');
    } else if (form.dataset.form === 'extraReminder') {
      const enabled = f('enabled').checked;
      if (enabled && !['transitMessage', 'transitReason'].every(requireText)) return;
      const transit = { ...state.config.transit, enabled, ...(enabled ? { message: text('transitMessage'), reason: text('transitReason'), at: Number(f('at').value) } : {}) };
      send('configure', { config: { ...state.config, transit }, updateTransit: state.ride.stage === 'inTransit' });
      if (setupDraft) setupDraft.transit = transit;
      toast('Reminder saved.');
    } else if (form.dataset.form === 'trip') {
      if (state.ride.stage !== 'ready' || !['origin', 'destination'].every(requireText)) return;
      send('configure', { config: { ...state.config, origin: text('origin'), destination: text('destination'), duration: Number(f('duration').value), transport: f('transport').value, saveParking: f('saveParking').checked, parkingNote: text('parkingNote') } });
      toast('Route and parking details saved.');
    } else if (form.dataset.form === 'reminders') {
      if (!['transitMessage', 'transitReason', 'endMessage', 'endReason', 'items'].every(requireText)) return;
      const items = [...new Set(text('items').split(',').map(i => i.trim()).filter(Boolean))].slice(0, 12);
      if (!items.length) { f('items').setCustomValidity('Add at least one belonging.'); f('items').reportValidity(); return; }
      send('configure', { config: { ...state.config, items, transit: { message: text('transitMessage'), reason: text('transitReason'), at: Number(f('at').value) }, end: { message: text('endMessage'), reason: text('endReason') } }, updateTransit: state.ride.stage === 'inTransit' });
      toast('Reminders saved with their original reasons.'); changeTab('ride');
    } else if (form.dataset.form === 'eta') {
      window.BoothyGoogleMap?.stopRouting(); send('updateEta', { minutes: Number(f('minutes').value) }); toast('Time updated.');
    } else if (form.dataset.form === 'parking') {
      if (!requireText('location')) return;
      send('saveParking', { location: text('location'), note: text('note') }); parkingPrompt = false; render(); toast('Parking note saved on this device.');
    }
  });
  document.addEventListener('input', e => { if(e.target.closest('[data-form=feedback]')) { const draft=$('#feedback-draft'); if(draft)draft.hidden=true; const result=$('#feedback-result'); if(result)result.textContent='Prepare feedback to include your latest changes.'; } if (e.target.closest('[data-form=setupRoute]') && e.target.name) { if (e.target.name === 'destination') delete setupConfig().destinationPoint; setupConfig()[e.target.name] = e.target.type === 'checkbox' ? e.target.checked : e.target.name === 'duration' ? Number(e.target.value) : e.target.value; } if (e.target.name === 'items' && e.target.closest('[data-form=setupItems]')) setupConfig().items = e.target.value.split(','); if (e.target.setCustomValidity) e.target.setCustomValidity(''); });
  document.addEventListener('change', e => {
    if (e.target.matches('[data-voice]')) window.BoothyVoice?.setEnabled(e.target.checked);
    if (e.target.matches('[data-extra-reminder]')) e.target.closest('form').querySelector('fieldset').disabled = !e.target.checked;
    if (e.target.matches('[data-tone]')) window.BoothyDevice?.setOption('tone', e.target.value);
    if (e.target.dataset.alert) window.BoothyDevice?.setOption(e.target.dataset.alert, e.target.checked);
    window.BoothyNative?.sync(state, window.BoothyDevice?.options(), window.BoothyVoice?.enabled());
  });
  function syncClock() {
    if (state.ride.clockMode === 'real' && state.ride.stage === 'inTransit') send('tick', { nowMs: Date.now() });
  }
  document.addEventListener('boothynativestate', event => {
    const restored=M.restore(event.detail), previous=state.ride;
    const meaningful=JSON.stringify({...previous,clockAt:0,elapsed:0})!==JSON.stringify({...restored.ride,clockAt:0,elapsed:0});
    const configChanged=JSON.stringify(state.config)!==JSON.stringify(restored.config)||JSON.stringify(state.parking)!==JSON.stringify(restored.parking);
    state=restored;
    if(previous.id===state.ride.id && !state.ride.items?.every(i=>i.checked) && state.ride.items?.some(i=>i.checked&&previous.items?.some(old=>old.id===i.id&&!old.checked)))window.BoothyDevice?.confirmItem();
    try { localStorage.setItem(KEY,JSON.stringify(state)); } catch {}
    if(meaningful||configChanged)render();else updateClockLabels();
    if(previous.stage!==state.ride.stage&&['arrived','ready'].includes(state.ride.stage))window.BoothyLiveMap?.stop();
    if(state.ride.stage==='arrived'&&previous.stage!=='arrived'&&!state.ride.end?.done)showPopup('end');
    else if(state.ride.preArrival?.status==='due'&&previous.preArrival?.status!=='due')showPopup('before');
    const list=$('#belongings-popup .popup-checklist');if(list&&!list.hidden&&state.ride.items)list.innerHTML=checklistMarkup();
    updateChecklistFeedback();
    if(state.ride.completionAnnounced&&!previous.completionAnnounced)toast('All items collected.');
    if(state.ride.preArrival?.snoozeUntil!==previous.preArrival?.snoozeUntil&&state.ride.preArrival?.snoozeUntil)toast('Reminder snoozed for 1 minute. Arrival estimate unchanged.');
  });
  document.addEventListener('boothyaccountchanged',refreshAccount);
  document.addEventListener('boothynativecapabilities',()=>{if(tab==='reminders')render();});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { syncClock();refreshAccount(); } });
  window.addEventListener('storage', e => {
    if (!window.BoothyNative?.available && e.key === KEY && e.newValue) { state = M.restore(e.newValue); render(); syncClock(); }
  });
  window.addEventListener('hashchange', () => { if (openNotification()) return; const next = location.hash.slice(1); if (['ride', 'things', 'reminders', 'parking', 'help', 'feedback', 'history', 'account', 'welcome'].includes(next) && next !== tab) { tab = next; render(); } });
  window.BoothyBack=()=>{const dialog=document.querySelector('dialog[open]');if(!dialog)return false;if(dialog.id==='belongings-popup'){send('interactReminder');closePopup();}else dialog.close();return true;};
  window.BoothyTheme?.sync();
  document.addEventListener('error',event=>{if(event.target?.matches?.('.profile-avatar img'))event.target.remove();},true);
  const accountButton = document.querySelector('#account-button');
  if (accountButton) accountButton.hidden = false;
  const nativeSaved = window.BoothyNative?.restore();
  if (nativeSaved) state = M.restore(nativeSaved);
  else window.BoothyNative?.init(state,window.BoothyDevice?.options(),window.BoothyVoice?.enabled());
  render();
  if (state.ride.stage === 'detecting') send('depart');
  syncClock();
  openNotification();
  refreshAccount();
  setInterval(syncClock, 1000);
})();

