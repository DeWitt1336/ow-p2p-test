(() => {
  const byId = id => document.getElementById(id);
  const catalog = new Map(HEROES.map(hero => [hero.id, hero]));
  const sides = ['蓝队', '红队'];
  const sideClasses = ['blue-text', 'red-text'];
  const roleNames = { tank: '重装', damage: '输出', support: '支援' };
  const roleMarks = { tank: '◆', damage: '✦', support: '✚' };
  const filterNames = { all: '全部', ...roleNames };
  const audio = byId('background-music');
  audio.volume = 0.45;
  const dialog = byId('dialog');
  const storageKey = 'overwatch-draft-v1';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (saved && [5, 6].includes(saved.size)) {
        return { swaps: [null, null], locked: [false, false], lastChange: null, round: Date.now().toString(36),
          ...saved, pickMode: saved.pickMode === 'manual' ? 'manual' : 'random' };
      }
    } catch {}
    return Draft.create(5);
  }

  let state = restore();
  let filter = 'all';
  let query = '';
  let selectedHeroId = null;
  let selectedSlot = null;
  let latest = null;
  let rolling = false;
  let musicEnabled = true;
  let musicStarted = false;
  let dialogAction = null;
  let room = null;
  let roomDetails = null;
  let roomStatus = '';
  let localState = null;
  let motion = null;
  let landed = null;
  let appliedVersion = null;
  let members = [{}, {}];
  let seatOwners = [{}, {}];
  let players = {};
  let swapSource = null;
  let matchSlot = null;
  let matchMode = 'random';
  let matchHero = '';
  const idPattern = /^[\p{L}\p{N}_.# -]{1,24}$/u;
  const validName = name => typeof name === 'string' && idPattern.test(name) && name === name.trim();
  const manual = () => state.pickMode === 'manual';
  const selectionTarget = () => state.phase === 'pick' ? Draft.target(state) : selectedSlot;
  const canBan = () => state.phase === 'ban' && state.bans.length < Draft.banLimit;
  const canSelect = () => manual() && (state.phase === 'pick' || state.phase === 'reroll' && selectedSlot);
  const pause = delay => new Promise(resolve => setTimeout(resolve, delay));

  function save() {
    if (roomDetails) {
      if (roomDetails.role === 'host') OnlineDraft.rememberHost({ ...roomDetails, state, members, seatOwners, players });
      return;
    }
    try { sessionStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
  }

  const canManage = () => !roomDetails || roomDetails.role === 'host' && room?.ready();
  const activeIndex = () => canBan() ? Math.floor(state.bans.length / 2) : selectionTarget()?.index;
  const controls = (actor, team, index) => actor === null || actor.team === team && (actor.index === 0 || actor.index === index) ||
    actor.admin && [0, 1].includes(team) && !seatName(team, 0);
  function seatFor(key) {
    if (!key) return null;
    for (const team of [0, 1]) {
      const index = Object.keys(seatOwners[team]).find(slot => seatOwners[team][slot] === key);
      if (index !== undefined) return { team, index: Number(index) };
    }
    return null;
  }
  function personalSeat() {
    const seat = seatFor(room?.key);
    return seat ? { ...seat, admin: roomDetails?.role === 'host' } : null;
  }
  const roomAssigned = () => Object.keys(seatOwners[0]).length > 0;
  const seatName = (team, index) => members[team]?.[index];
  const seatIdentity = (team, index) => seatName(team, index) ? `${state.teams[team][0]} · ${seatName(team, index)}` : '';
  const canAct = (team, index = activeIndex()) => {
    if (!roomDetails) return true;
    const actor = personalSeat();
    return Boolean(room?.ready() && actor && seatName(actor.team, actor.index) && controls(actor, team, index));
  };

  function syncRoom() {
    room?.publish({ state, members, seatOwners, players, selectedHeroId, selectedSlot, latest: latest && { ...latest, hero: latest.hero.id }, motion, landed });
  }

  function portrait(hero, extra = '') {
    return `<img src="${hero.image}" alt="" ${extra}>`;
  }

  function activeTeam() {
    if (canBan()) return state.bans.length % 2;
    if (state.phase === 'pick') return Draft.target(state).team;
    if (state.phase === 'reroll' && selectedSlot) return selectedSlot.team;
    return -1;
  }

  function renderTeams() {
    const currentTeam = activeTeam();
    for (const [team, id] of ['blue', 'red'].entries()) {
      const root = byId(id);
      root.classList.toggle('turn', currentTeam === team);
      const [short, name] = state.teams[team];
      const roles = Draft.roles(state.size);
      const roster = roles.map((role, index) => {
        const hero = catalog.get(state.picks[team][index]);
        const grant = state.phase === 'reroll' && !state.retired[team] && hero;
        const selected = selectedSlot?.team === team && selectedSlot.index === index;
        const next = state.phase === 'pick' && team === currentTeam && index === Draft.target(state).index;
        const preview = (next || selected) && canSelect() ? catalog.get(selectedHeroId) : null;
        const roleCount = roles.slice(0, index + 1).filter(r => r === role).length;
        const roleLabel = roles.filter(r => r === role).length > 1 ? `${roleNames[role]} ${roleCount}` : roleNames[role];
        const tag = grant ? 'button' : 'div';
        const buttonProps = grant ? `type="button" data-team="${team}" data-index="${index}" aria-pressed="${selected}" aria-label="${sides[team]}${manual() ? '更换' : '重抽'}${hero.name}" ${rolling || !canAct(team, index) || roomDetails && selectedSlot && selectedSlot.team !== team ? 'disabled' : ''}` : '';
        const displayed = preview ?? hero;
        return `<${tag} class="slot ${hero ? 'filled' : ''} ${next || selected ? 'slot-active' : ''} ${selected ? 'selected' : ''}" data-lock-slot="pick-${team}-${index}" ${buttonProps}>
          <span class="slot-img">${displayed ? portrait(displayed) : roleMarks[role]}</span>
          <span class="slot-identity"><span class="slot-name ${displayed ? '' : 'slot-empty'}">${displayed?.name ?? (manual() ? '待选择' : '待抽取')}</span>${seatIdentity(team, index) ? `<small>${seatIdentity(team, index)}</small>` : ''}</span>
          <span class="slot-role">${roleLabel}</span>
        </${tag}>`;
      });
      const bans = [0, 1].map(index => {
        const turn = index * 2 + team;
        const hero = catalog.get(state.bans[turn]);
        const active = canBan() && state.bans.length === turn;
        const preview = active ? catalog.get(selectedHeroId) : null;
        return `<span class="ban-icon ${active ? 'ban-active' : ''} ${hero ? 'is-banned' : ''}" data-lock-slot="ban-${turn}" title="${hero?.name ?? preview?.name ?? '空禁用位'}" aria-label="${hero?.name ?? preview?.name ?? '空禁用位'}">${hero || preview ? portrait(hero ?? preview) : '×'}</span>`;
      });
      const change = manual() ? '更换' : '重抽';
      const rerollText = state.retired[team] ? `已${change} · 换下${catalog.get(state.retired[team]).name}` : `剩余 1 次${change}`;
      root.innerHTML = `<header class="team-title"><span class="team-monogram" aria-hidden="true">${short}</span><div><h2>${name}</h2><p>${sides[team]} · ${state.picks[team].length}/${state.size}</p></div></header>
        <div class="roster">${roster.join('')}</div>
        <div class="bans"><span>全局禁用</span><div class="ban-icons">${bans.join('')}</div></div>
        ${state.phase === 'reroll' || state.retired[team] ? `<span class="team-reroll">${rerollText}</span>` : ''}`;
    }
  }

  function renderPhases() {
    const active = ['ban', 'pick', 'reroll', 'exchange', 'final'].indexOf(state.phase);
    const counts = [`${state.bans.length}/4`, `${state.turn}/${state.size * 2}`, '', state.phase === 'final' ? '已锁定' : ''];
    byId('phases').innerHTML = ['禁用', manual() ? '自选英雄' : '随机抽取', '阵容确认', '队内交换'].map((label, index) => {
      const current = index === Math.min(3, active);
      const done = index < active;
      return `<div class="phase ${current ? 'active' : ''} ${done ? 'done' : ''}" ${current ? 'aria-current="step"' : ''}><b>${label}</b>${counts[index]}</div>`;
    }).join('');
  }

  function actionButton(label, action, type = 'primary', disabled = false) {
    const allowed = action === 'copy' || (action === 'room-start' ? canManage()
      : ['start', 'final'].includes(action) ? canManage() && (!roomDetails || roomAssigned()) : canAct(activeTeam()));
    return `<button type="button" data-action="${action}" class="${type}" ${disabled || !allowed ? 'disabled' : ''}>${label}</button>`;
  }

  function viewStage({ badge, title, note, actions = '', hero = null, effect = '', locked = null }) {
    const team = activeTeam();
    const spotlight = byId('spotlight');
    byId('stage').dataset.effect = effect;
    const image = spotlight.querySelector('img');
    if (!hero) spotlight.replaceChildren();
    if (hero && image?.getAttribute('src') !== hero.image) spotlight.innerHTML = portrait(hero);
    byId('stage-content').innerHTML = `<div class="turn-mark ${sideClasses[team] ?? ''}">${badge}</div>
      <h2>${title}</h2><p>${note}</p>${locked ? `<span class="lock-stamp">${locked}</span>` : ''}${actions ? `<div class="stage-actions">${actions}</div>` : ''}`;
  }

  function renderStage() {
    if (roomDetails && !roomAssigned()) {
      viewStage({ badge: '联机候场', title: '等待随机分队',
        note: `已登记 ${Object.keys(players).length}/${state.size * 2} 人，房主可以随时开始。`,
        actions: roomDetails.role === 'host' ? actionButton('随机分队并开始 BP', 'room-start') : '' });
      return;
    }
    const team = activeTeam();
    const teamLabel = team < 0 ? '' : seatIdentity(team, activeIndex()) || `${sides[team]} · ${state.teams[team][0]}`;
    const preview = catalog.get(selectedHeroId);
    if (state.phase === 'ban') {
      if (state.bans.length === Draft.banLimit) {
        viewStage({ badge: '禁用完成', title: '全局禁用已生效', note: `接下来由蓝队队长先${manual() ? '选' : '抽'}重装。`, actions: actionButton(manual() ? '开始选人' : '开始抽取', 'start') });
        return;
      }
      viewStage({ badge: preview ? `${teamLabel} · 预选禁用` : teamLabel, title: preview?.name ?? '选择禁用英雄',
        note: preview ? `${roleNames[preview.role]} · 确认后双方都无法使用` : '从下方英雄池任选一位，双方各 Ban 2 位。',
        actions: actionButton('确认禁用', 'ban', `primary ${preview ? 'confirm-selection' : ''}`, !preview),
        hero: preview, effect: preview ? 'ban-preview' : '' });
      return;
    }
    if (state.phase === 'pick') {
      const role = roleNames[Draft.target(state).role];
      if (manual()) {
        viewStage({ badge: `${teamLabel} · 待选${role}`, title: preview?.name ?? `选择${role}英雄`,
          note: preview ? '已预选，可以更换或确认锁定。' : `请当前队长从下方英雄池选择${role}。`,
          actions: actionButton('确认选人', 'pick', `primary ${preview ? 'confirm-selection' : ''}`, !preview),
          hero: preview });
        return;
      }
      viewStage({ badge: `${teamLabel} · 待抽${role}`, title: latest?.hero.name ?? '轮到你抽取',
        note: latest ? `${sides[latest.team]}已抽到${roleNames[latest.hero.role]} · ${sides[team]}接着抽${role}` : '请当前队伍的队长点击抽取。',
        actions: actionButton(`${sides[team]}抽${role}`, 'pick'), hero: latest?.hero });
      return;
    }
    if (state.phase === 'reroll') {
      const { team: selectedTeam, index } = selectedSlot ?? {};
      const selectedHero = catalog.get(state.picks[selectedTeam]?.[index]);
      if (manual()) {
        viewStage({ badge: '选人完成', title: preview?.name ?? (selectedHero ? `更换${selectedHero.name}` : '确认双方阵容'),
          note: selectedHero ? `从${roleNames[selectedHero.role]}池选一位替换英雄。`
            : state.retired.every(Boolean) ? '双方已用完更换次数，可以锁定阵容。' : '每队可点选一个已选英雄，在同职责内手动更换一次。',
          actions: selectedHero ? actionButton('确认更换', 'reroll', `primary ${preview ? 'confirm-selection' : ''}`, !preview) + actionButton('取消', 'cancel-selection', 'quiet')
            : actionButton('进入队内交换', 'final'), hero: preview ?? selectedHero ?? latest?.hero });
        return;
      }
      viewStage({ badge: '抽取完成',
        title: selectedHero ? `重抽${selectedHero.name}` : latest?.replacement ? latest.hero.name : '确认双方阵容',
        note: selectedHero ? `只在${roleNames[selectedHero.role]}池重抽，被换下的英雄本队本局禁用。`
          : state.retired.every(Boolean) ? '双方已用完重抽次数，可以锁定阵容。' : '每队可点选阵容中的一位英雄，重抽一次。',
        actions: selectedHero ? actionButton(`${sides[selectedTeam]}确认重抽`, 'reroll') + actionButton('取消', 'cancel-selection', 'quiet')
          : actionButton('进入队内交换', 'final'), hero: selectedHero ?? latest?.hero });
      return;
    }
  }

  function renderFilters() {
    byId('filters').hidden = Boolean(canSelect());
    byId('filters').innerHTML = Object.entries(filterNames).map(([key, label]) =>
      `<button type="button" class="filter" data-filter="${key}" aria-pressed="${key === filter}">${label}</button>`).join('');
  }

  function renderPool() {
    const selecting = canSelect();
    const interactive = canBan() || selecting;
    const section = byId('pool-section');
    section.hidden = state.phase !== 'ban' && !selecting;
    if (section.hidden) return;
    const target = selectionTarget();
    const role = selecting ? Draft.roles(state.size)[target.index] : filter;
    const alreadyPicked = selecting ? state.picks[target.team] : [];
    byId('pool-note').textContent = selecting ? `${sides[target.team]} · ${roleNames[role]}英雄`
      : interactive ? '双方全局禁用 · 可跨职责选择' : '四个禁用位已确认';
    const visible = HEROES.filter(hero => (role === 'all' || hero.role === role)
      && (hero.name.includes(query) || hero.english.toLowerCase().includes(query) || hero.id.includes(query)));
    byId('pool').innerHTML = visible.length ? visible.map(hero => {
      const banned = state.bans.includes(hero.id);
      const taken = selecting && (alreadyPicked.includes(hero.id) || state.retired[target.team] === hero.id);
      return `<button type="button" data-hero="${hero.id}" class="hero ${banned ? 'banned' : taken ? 'taken' : ''}"
        aria-label="${hero.name}，${roleNames[hero.role]}${banned ? '，已禁用' : taken ? '，本队已用' : ''}"
        aria-pressed="${selectedHeroId === hero.id}" ${banned || taken || !interactive || rolling || !canAct(activeTeam()) ? 'disabled' : ''}>
        ${portrait(hero, 'loading="lazy"')}<span>${hero.name}</span></button>`;
    }).join('') : '<p class="empty">没有找到匹配的英雄。</p>';
  }

  function renderMatchup() {
    const matchup = byId('matchup');
    const exchanging = state.phase === 'exchange';
    const teams = state.teams.map(([short, name], team) => {
      const proposal = state.swaps[team];
      const choosing = exchanging && swapSource?.team === team;
      const roster = state.picks[team].map((id, index) => {
        const hero = catalog.get(id);
        const role = hero.role;
        const usable = exchanging ? !state.locked[team] && !proposal && (choosing || canAct(team, index)) : canAct(team, index);
        const selected = (exchanging ? swapSource : matchSlot)?.team === team && (exchanging ? swapSource : matchSlot)?.index === index;
        const marked = exchanging && (proposal?.from === index || proposal?.to === index);
        const changed = !exchanging && state.lastChange?.team === team && state.lastChange.index === index;
        return `<li class="matchup-card">
          <button type="button" class="matchup-pick ${marked ? 'swap-marked' : ''} ${changed ? 'matchup-changed' : ''}" data-match-team="${team}" data-match-index="${index}" aria-pressed="${selected}" ${usable ? '' : 'disabled'}>
          ${portrait(hero)}
          <div class="matchup-card-info"><span>${roleMarks[role]} ${roleNames[role]}</span><strong>${hero.name}</strong>${seatIdentity(team, index) ? `<small>${seatIdentity(team, index)}</small>` : ''}</div>
          </button>
        </li>`;
      }).join('');
      const swapControls = exchanging ? exchangeControls(team, proposal, choosing) : '';
      return `<section class="matchup-team ${team ? 'matchup-red' : 'matchup-blue'}" aria-label="${sides[team]}阵容">
        <header class="matchup-team-title">
          <span class="matchup-monogram" aria-hidden="true">${short}</span>
          <div><p>${sides[team]}</p><h3>${name}</h3></div>
        </header>
        <ul class="matchup-roster">${roster}</ul>
        ${swapControls}
      </section>`;
    });
    const bans = state.bans.map(id => {
      const hero = catalog.get(id);
      return `<li>${portrait(hero)}<span>${hero.name}</span></li>`;
    }).join('');
    matchup.dataset.size = state.size;
    matchup.innerHTML = `<header class="matchup-heading">
        <div><p>${state.size}v${state.size} · ${manual() ? '自选' : '随机'} BP</p><h2 id="matchup-title" tabindex="-1">${exchanging ? '队内交换' : '阵容对抗'}</h2></div>
        ${exchanging ? '' : actionButton('复制阵容', 'copy', 'quiet')}
      </header>
      <div class="matchup-sides">${teams[0]}<div class="matchup-vs" aria-hidden="true"><span>VS</span></div>${teams[1]}</div>
      <div class="matchup-bans"><h3>全局禁用</h3><ul>${bans}</ul></div>`;
  }

  function exchangeControls(team, proposal, choosing) {
    const button = (label, action, allowed = true) =>
      `<button type="button" class="quiet" data-exchange="${action}" data-team="${team}" ${allowed ? '' : 'disabled'}>${label}</button>`;
    if (state.locked[team]) return '<div class="exchange-actions"><p>本队已锁定</p></div>';
    if (proposal) {
      const [from, to] = [proposal.from, proposal.to].map(index => catalog.get(state.picks[team][index]).name);
      const approve = canAct(team, proposal.to);
      return `<div class="exchange-actions"><p>${from} ↔ ${to}</p>${button('同意交换', 'accept', approve)}
        ${button('拒绝 / 取消', 'decline', approve || canAct(team, proposal.from))}</div>`;
    }
    return `<div class="exchange-actions"><p>${choosing ? '点选想交换的队友' : '点自己的英雄发起交换'}</p>
      ${button('锁定本队阵容', 'lock', canAct(team, 0))}</div>`;
  }

  function renderMatchControls() {
    const panel = byId('match-controls');
    panel.hidden = state.phase !== 'final';
    if (panel.hidden) return;
    const change = state.lastChange;
    const { team, index } = matchSlot ?? {};
    const current = catalog.get(state.picks[team]?.[index]);
    const options = current ? Draft.matchCandidates(state, HEROES, team, index) : [];
    const summary = change ? `${seatIdentity(change.team, change.index) || sides[change.team]} 将${catalog.get(change.from).name}换成了${catalog.get(change.to).name}` : '';
    panel.innerHTML = `<div class="pool-head"><div><h2 id="match-controls-title">对战中换英雄</h2>
      <p>${current ? `${seatIdentity(team, index) || sides[team]} · 当前 ${current.name} · ${roleNames[current.role]}` : '点选上方的英雄卡，再随机或自选同职责英雄。'}</p></div></div>
      ${current ? `<form id="match-change-form" class="match-change-form">
        <label>换人方式 <select name="mode"><option value="random" ${matchMode === 'random' ? 'selected' : ''}>随机</option><option value="manual" ${matchMode === 'manual' ? 'selected' : ''}>自选</option></select></label>
        ${matchMode === 'manual' ? `<label>新英雄 <select name="hero" required><option value="">请选择</option>${options.map(hero =>
          `<option value="${hero.id}" ${matchHero === hero.id ? 'selected' : ''}>${hero.name}</option>`).join('')}</select></label>` : ''}
        <button type="submit" class="primary" ${options.length ? '' : 'disabled'}>${matchMode === 'random' ? '随机换英雄' : '确认更换'}</button>
      </form>` : ''}
      ${summary ? `<p class="match-change-note" role="status">${summary}</p>` : ''}`;
  }

  function render() {
    const started = state.bans.length > 0;
    const joined = Object.keys(players).length > 1;
    for (const button of byId('modes').querySelectorAll('button')) {
      button.disabled = started || rolling || joined || !canManage();
      button.setAttribute('aria-pressed', Number(button.dataset.size) === state.size);
    }
    for (const button of byId('pick-modes').querySelectorAll('button')) {
      button.disabled = started || rolling || !canManage();
      button.setAttribute('aria-pressed', String(button.dataset.pickMode === state.pickMode));
    }
    byId('title').textContent = manual() ? '英雄自选选秀' : '英雄随机选秀';
    byId('shuffle').disabled = started || rolling || !canManage();
    byId('new').disabled = rolling || !canManage();
    renderPhases();
    const showingLineups = state.phase === 'exchange' || state.phase === 'final';
    byId('draft-arena').hidden = showingLineups;
    byId('matchup').hidden = !showingLineups;
    if (showingLineups) renderMatchup();
    else {
      renderTeams();
      if (motion) paintMotion();
      else renderStage();
      renderFilters();
    }
    renderPool();
    renderMatchControls();
  }

  function reset(size) {
    state = Draft.create(size, state.teams, state.pickMode);
    filter = 'all';
    query = '';
    selectedHeroId = selectedSlot = latest = null;
    motion = landed = null;
    swapSource = matchSlot = null;
    matchMode = 'random';
    matchHero = '';
    byId('search').value = '';
    save();
    render();
    syncRoom();
    window.scrollTo(0, 0);
  }

  function changeMode(size) {
    if (state.bans.length || rolling || state.size === size) return;
    state.size = size;
    save();
    render();
    renderOnline();
    syncRoom();
  }

  function ask(title, body, confirm, action) {
    byId('dialog-title').textContent = title;
    byId('dialog-body').innerHTML = body;
    byId('dialog-confirm').hidden = !action;
    byId('dialog-confirm').textContent = confirm;
    dialogAction = action;
    dialog.returnValue = '';
    dialog.showModal();
  }

  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'ok') dialogAction?.();
    dialogAction = null;
  });

  function announce(message) { byId('live').textContent = message; }

  function paintMotion() {
    const { heroId, team, kind, replacement } = motion;
    const hero = catalog.get(heroId);
    const isBan = kind === 'ban';
    const locked = kind === 'rolling' ? null : isBan ? '禁用已锁定' : '英雄已锁定';
    viewStage({ badge: seatIdentity(team, activeIndex()) || `${sides[team]} · ${state.teams[team][0]}`, title: hero.name,
      note: kind === 'rolling' ? replacement ? '正在重抽…' : '正在抽取…'
        : isBan ? '双方全局禁用' : roleNames[hero.role], hero, effect: kind, locked });
  }

  function setMotion(frame) {
    motion = frame;
    paintMotion();
    syncRoom();
  }

  async function animateFlight(hero, team, slotKey, isBan) {
    const target = document.querySelector(`[data-lock-slot="${slotKey}"]`);
    if (!reduceMotion.matches) {
      await pause(360);
      const from = byId('spotlight').querySelector('img')?.getBoundingClientRect();
      const to = (target?.querySelector('.slot-img') ?? target)?.getBoundingClientRect();
      const height = window.innerHeight;
      if (from && to && from.bottom > 0 && from.top < height && to.bottom > 0 && to.top < height) {
        const token = document.createElement('img');
        token.src = hero.image;
        token.alt = '';
        token.className = `lock-token ${isBan ? 'lock-token-ban' : sideClasses[team]}`;
        const size = Math.min(125, from.height * 0.55);
        const left = from.left + (from.width - size) / 2;
        const top = Math.min(Math.max(from.top + from.height * 0.16, 8), height - size);
        Object.assign(token.style, { left: `${left}px`, top: `${top}px`, width: `${size}px`, height: `${size}px` });
        document.body.append(token);
        try {
          await token.animate([
            { transform: 'translate(0, 0) scale(1)', opacity: 1 },
            { transform: `translate(${to.left + (to.width - size) / 2 - left}px, ${to.top + (to.height - size) / 2 - top}px) scale(${to.width / size})`, opacity: 0.88 }
          ], { duration: 570, easing: 'cubic-bezier(.28,.03,.33,1)' }).finished;
        } catch {} finally { token.remove(); }
      } else {
        await pause(380);
      }
    }
  }

  function seatHero(slotKey) {
    document.querySelector(`[data-lock-slot="${slotKey}"]`)?.classList.add('slot-locked');
  }

  async function lockHero({ hero, team, slotKey, kind, commit, replacement = false }) {
    rolling = true;
    byId('new').disabled = true;
    setMotion({ heroId: hero.id, team, slotKey, kind });
    const isBan = kind === 'ban';
    await animateFlight(hero, team, slotKey, isBan);
    commit();
    if (!isBan) latest = { hero, team, replacement };
    selectedHeroId = selectedSlot = null;
    motion = null;
    landed = { slotKey, heroId: hero.id, stamp: Date.now() };
    rolling = false;
    if (manual() && !isBan) clearPoolSearch();
    save();
    render();
    seatHero(slotKey);
    syncRoom();
    announce(`${sides[team]}已${isBan ? '禁用' : '锁定'}${hero.name}。`);
    if (!isBan || !canBan()) byId('stage-content').querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }

  async function selectHero(destination, replacement) {
    if (rolling) return;
    const { team, index } = destination;
    const possible = Draft.candidates(state, HEROES, team, index);
    if (!possible.length) {
      announce('该职责已没有可抽取的英雄。');
      return;
    }
    const winner = manual() ? catalog.get(selectedHeroId) : Draft.choose(possible);
    if (!possible.includes(winner)) return;
    if (!manual() && (!reduceMotion.matches || roomDetails)) {
      rolling = true;
      byId('new').disabled = true;
      renderTeams();
      const frames = possible.filter(hero => hero !== winner);
      for (const delay of [85, 95, 110, 135, 165, 220]) {
        const hero = Draft.choose(frames) ?? winner;
        setMotion({ heroId: hero.id, team, kind: 'rolling', replacement });
        await pause(delay);
      }
    }
    await lockHero({ hero: winner, team, slotKey: `pick-${team}-${index}`, kind: 'pick-lock', replacement,
      commit: () => replacement ? Draft.reroll(state, HEROES, team, index, winner) : Draft.pick(state, HEROES, winner) });
  }

  function clearPoolSearch() {
    query = '';
    byId('search').value = '';
  }

  async function copyResult(button) {
    const lines = state.teams.map((team, index) => {
      const heroes = state.picks[index].map((id, slot) => {
        const name = seatIdentity(index, slot);
        const hero = catalog.get(id);
        return `${roleNames[hero.role]} ${hero.name}${name ? `（${name}）` : ''}`;
      });
      return `${sides[index]} ${team[1]}：${heroes.join(' / ')}`;
    });
    const bans = state.bans.map(id => catalog.get(id).name).join(' / ');
    const summary = [`守望先锋 ${state.size}v${state.size} ${manual() ? '自选' : '随机'} BP`, ...lines, `禁用：${bans}`].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      button.textContent = '已复制';
      announce('阵容已复制。');
    } catch {
      const box = document.createElement('textarea');
      ask('复制阵容', '', '', null);
      box.value = summary;
      box.readOnly = true;
      box.rows = 6;
      box.style.width = '100%';
      byId('dialog-body').append(box);
      box.select();
    }
  }

  function syncMusic() {
    const playing = !audio.paused && !audio.muted;
    byId('music').setAttribute('aria-pressed', String(playing));
    byId('music-text').textContent = playing ? '音乐开' : musicStarted ? '音乐关' : '音乐';
  }

  async function startMusic() {
    if (!musicEnabled) return;
    try {
      await audio.play();
      musicStarted = true;
    } catch {}
    syncMusic();
  }

  document.addEventListener('click', event => {
    if (!musicStarted && !event.target.closest('#music')) startMusic();
  });
  byId('music').addEventListener('click', () => {
    if (!audio.paused) {
      musicEnabled = false;
      audio.pause();
      syncMusic();
      return;
    }
    musicEnabled = true;
    startMusic();
  });

  byId('modes').addEventListener('click', event => {
    const button = event.target.closest('[data-size]');
    if (button && canManage()) changeMode(Number(button.dataset.size));
  });
  byId('pick-modes').addEventListener('click', event => {
    const button = event.target.closest('[data-pick-mode]');
    if (!button || state.bans.length || rolling || !canManage()) return;
    state.pickMode = button.dataset.pickMode;
    save();
    render();
    syncRoom();
  });
  byId('shuffle').addEventListener('click', () => {
    if (state.bans.length || rolling || !canManage()) return;
    state.teams = Draft.create(state.size, state.teams).teams;
    save();
    render();
    syncRoom();
  });
  byId('new').addEventListener('click', () => {
    if (rolling || !canManage()) return;
    if (!state.bans.length || state.phase === 'final') reset(state.size);
    else ask('开始新一局？', '<p>当前局的禁用和阵容会清空。</p>', '开始新局', () => reset(state.size));
  });
  byId('rules').addEventListener('click', () => ask('对局规则', `
    <ul><li>蓝队先手，双方交替 Ban，各禁用 2 位英雄。可跨职责，禁用对双方生效。</li>
    <li>双方按重装、输出、支援顺序交替选人。5v5 每队 1 / 2 / 2，6v6 每队 2 / 2 / 2。</li>
    <li>随机模式由当前队长点击抽取，自选模式由当前队长点选英雄再锁定。</li>
    <li>双方英雄池独立，可以抽到同一个英雄。同一队内不会重复。</li>
    <li>双方阵容齐全后，每队可调整一位英雄。随机模式重抽一次，自选模式手动更换一次，均限同职责。被换下的英雄本队本局禁用。</li>
    <li>队名随机取自英雄联盟电竞战队。全程由队长手动推进。</li></ul>`, '', null));
  byId('search').addEventListener('input', event => {
    query = event.target.value.trim().toLowerCase();
    renderPool();
  });
  byId('filters').addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    filter = button.dataset.filter;
    renderFilters();
    byId('filters').querySelector('[aria-pressed=true]').focus();
    renderPool();
  });
  byId('pool').addEventListener('click', event => {
    const button = event.target.closest('[data-hero]');
    if (button && !button.disabled) act('preview', button.dataset.hero);
  });
  byId('stage-content').addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    if (button.dataset.action === 'room-start') startRoom();
    else act(button.dataset.action);
  });

  function act(action, data) {
    if (!roomDetails) return applyAction(action, data, null);
    if (!room?.ready()) return;
    if (roomDetails.role === 'guest' && personalSeat()) void room.command(action, data);
    if (roomDetails.role === 'host' && personalSeat()) applyAction(action, data, personalSeat(), true);
  }

  function applyAction(action, data, actor, host = false) {
    if (rolling) return false;
    const active = activeTeam();
    if (['swap-request', 'swap-accept', 'swap-decline', 'team-lock', 'match-change'].includes(action)) {
      return applyLineupAction(action, data, actor);
    }
    if (['start', 'final'].includes(action)) {
      if (actor !== null && !host) return false;
    } else if (action !== 'slot' && !controls(actor, active, activeIndex())) return false;
    switch (action) {
      case 'preview': {
        const hero = catalog.get(data);
        if (!hero || state.bans.includes(data) || !canBan() && !canSelect()) return false;
        if (canSelect()) {
          const { team, index } = selectionTarget();
          if (!Draft.candidates(state, HEROES, team, index).includes(hero)) return false;
        }
        selectedHeroId = selectedHeroId === data ? null : data;
        renderTeams();
        renderStage();
        for (const element of byId('pool').querySelectorAll('[data-hero]')) {
          element.setAttribute('aria-pressed', String(element.dataset.hero === selectedHeroId));
        }
        syncRoom();
        return true;
      }
      case 'slot': {
        const { team, index } = data ?? {};
        if (state.phase !== 'reroll' || ![0, 1].includes(team) || !Number.isInteger(index) ||
            !controls(actor, team, index) || !state.picks[team][index] || state.retired[team] ||
            selectedSlot && selectedSlot.team !== team && actor !== null) return false;
        selectedSlot = { team, index };
        selectedHeroId = null;
        clearPoolSearch();
        break;
      }
      case 'ban': {
        const hero = catalog.get(selectedHeroId);
        if (!hero || !canBan() || state.bans.includes(hero.id)) return false;
        void lockHero({ hero, team: active, slotKey: `ban-${state.bans.length}`, kind: 'ban',
          commit: () => Draft.ban(state, hero.id) });
        return true;
      }
      case 'start':
        if (!Draft.start(state)) return false;
        clearPoolSearch();
        byId('stage').scrollIntoView({ block: 'nearest' });
        break;
      case 'pick': {
        if (state.phase !== 'pick' || manual() && !selectedHeroId) return false;
        void selectHero(Draft.target(state), false);
        return true;
      }
      case 'reroll':
        if (state.phase !== 'reroll' || !selectedSlot || manual() && !selectedHeroId) return false;
        void selectHero(selectedSlot, true);
        return true;
      case 'cancel-selection':
        if (state.phase !== 'reroll' || !selectedSlot) return false;
        selectedSlot = null;
        selectedHeroId = null;
        break;
      case 'final':
        if (!Draft.beginExchange(state)) return false;
        selectedSlot = selectedHeroId = null;
        break;
      default:
        return false;
    }
    save();
    render();
    syncRoom();
    if (state.phase === 'exchange') {
      byId('matchup-title').focus({ preventScroll: true });
      byId('matchup').scrollIntoView({ block: 'nearest' });
    } else if (action !== 'slot' || actor === null || host) {
      byId('stage-content').querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    }
    return true;
  }

  function applyLineupAction(action, data, actor) {
    const { team, index, to, mode, hero, round, expected } = data ?? {};
    if (![0, 1].includes(team)) return false;
    let changed = false;
    switch (action) {
      case 'swap-request':
        changed = controls(actor, team, index) && Draft.requestSwap(state, team, index, to);
        break;
      case 'swap-accept':
      case 'swap-decline': {
        const proposal = state.swaps[team];
        const accept = action === 'swap-accept';
        changed = Boolean(proposal && (controls(actor, team, proposal.to) || !accept && controls(actor, team, proposal.from))
          && Draft.settleSwap(state, team, accept));
        break;
      }
      case 'team-lock':
        changed = round === state.round && controls(actor, team, 0) && Draft.lockLineup(state, team);
        break;
      case 'match-change':
        changed = round === state.round && ['random', 'manual'].includes(mode) && Number.isInteger(index) &&
          expected === state.picks[team][index] && controls(actor, team, index)
          && Draft.matchChange(state, HEROES, team, index, mode, hero);
        break;
    }
    if (!changed) return false;
    save();
    render();
    syncRoom();
    return true;
  }
  byId('matchup').addEventListener('click', event => {
    const button = event.target.closest('[data-action="copy"]');
    if (button) return copyResult(button);
    const exchange = event.target.closest('[data-exchange]');
    if (exchange && !exchange.disabled) {
      const action = exchange.dataset.exchange;
      return act(action === 'lock' ? 'team-lock' : 'swap-' + action, { team: Number(exchange.dataset.team), round: state.round });
    }
    const card = event.target.closest('[data-match-team]');
    if (!card || card.disabled) return;
    const team = Number(card.dataset.matchTeam);
    const index = Number(card.dataset.matchIndex);
    if (state.phase === 'exchange') {
      if (swapSource?.team === team) {
        const from = swapSource.index;
        swapSource = null;
        if (from !== index) act('swap-request', { team, index: from, to: index });
      } else swapSource = { team, index };
      renderMatchup();
      return;
    }
    matchSlot = { team, index };
    matchHero = '';
    renderMatchup();
    renderMatchControls();
    byId('match-controls').scrollIntoView({ block: 'nearest' });
  });
  byId('match-controls').addEventListener('change', event => {
    if (event.target.name === 'mode') {
      matchMode = event.target.value;
      matchHero = '';
      renderMatchControls();
    } else if (event.target.name === 'hero') matchHero = event.target.value;
  });
  byId('match-controls').addEventListener('submit', event => {
    event.preventDefault();
    if (!matchSlot || !canAct(matchSlot.team, matchSlot.index) || matchMode === 'manual' && !matchHero) return;
    const hero = matchHero;
    matchHero = '';
    const expected = state.picks[matchSlot.team][matchSlot.index];
    act('match-change', { ...matchSlot, mode: matchMode, hero, round: state.round, expected });
  });
  for (const id of ['blue', 'red']) {
    byId(id).addEventListener('click', event => {
      const button = event.target.closest('[data-index]');
      if (!button || rolling || state.phase !== 'reroll') return;
      if (button.disabled) return;
      act('slot', { team: Number(button.dataset.team), index: Number(button.dataset.index) });
      byId('stage').scrollIntoView({ block: 'nearest' });
    });
  }

  const onlineDialog = byId('online-dialog');
  let viewerName = '';
  let nameRequested = false;
  let joiningProfile = false;
  const connectionLabels = {
    connecting: '正在连接房间…',
    waiting: '已连接，等待房主同步…',
    ready: '已同步',
    disconnected: '连接中断，正在重试…',
    full: '房间可能已满，正在重试…'
  };

  function renderOnline() {
    const role = roomDetails?.role;
    const actor = personalSeat();
    const joined = players[room?.key];
    const name = actor ? seatIdentity(actor.team, actor.index) : joined || (role === 'host' ? roomDetails.name : viewerName);
    const label = actor ? `${sides[actor.team]}${actor.index === 0 ? '队长' : ` ${actor.index + 1} 号位`}` : viewerName ? '观战' : name ? `候场 ${Object.keys(players).length}/${state.size * 2}` : '等待加入';
    const text = role ? `${name ? `${name} · ` : ''}${label} · ${connectionLabels[roomStatus] ?? '正在连接房间…'}` : '';
    byId('online-notice').hidden = !text;
    byId('online-notice').textContent = text;
    byId('online-status').textContent = text;
    byId('online-entry').hidden = Boolean(role);
    byId('online-session').hidden = !role;
    byId('online-invites').hidden = role !== 'host';
    byId('online-profile').hidden = !role || role === 'host' || Boolean(name);
    byId('online-profile').querySelector('button').disabled = role === 'guest' && !room?.ready();
    byId('join-as-player').hidden = roomAssigned();
    byId('room-start').hidden = roomAssigned();
    byId('room-start').disabled = !canManage();
    if (role === 'host') {
      if (!roomAssigned()) {
        byId('invite-seats').innerHTML = Object.entries(players).map(([key, player]) =>
          `<div class="lobby-player"><span>${player}</span>${key === roomDetails.key ? '' :
            `<button class="quiet" data-remove-player="${key}" type="button" aria-label="移出 ${player}">移出</button>`}</div>`).join('');
        return;
      }
      const groups = sides.map((side, team) => {
        const buttons = Draft.roles(state.size).map((position, index) => {
          const note = index ? roleNames[position] : '队长';
          const label = `${index + 1} 号 · ${note} · ${seatName(team, index) ?? '空位'}`;
          return `<span>${label}</span>`;
        }).join('');
        return `<section><h3>${side}</h3>${buttons}</section>`;
      });
      byId('invite-seats').innerHTML = groups.join('');
    }
    byId('online').textContent = role ? '房间' : '联机';
  }

  const knownHero = id => typeof id === 'string' && catalog.has(id);
  const validSlot = key => typeof key === 'string' && /^(ban-[0-3]|pick-[01]-[0-5])$/.test(key);

  function applySnapshot(snapshot) {
    if (snapshot?.version === appliedVersion) return;
    const next = snapshot?.state;
    if (!next || ![5, 6].includes(next.size) || !['ban', 'pick', 'reroll', 'exchange', 'final'].includes(next.phase) ||
        !['manual', 'random'].includes(next.pickMode) || !Number.isInteger(next.turn) || next.turn < 0 || next.turn > next.size * 2 ||
        !Array.isArray(next.teams) || next.teams.length !== 2 || !next.teams.every(Draft.knownTeam) ||
        !Array.isArray(next.bans) || next.bans.length > 4 || !next.bans.every(knownHero) ||
        !Array.isArray(next.picks) || next.picks.length !== 2 ||
        !next.picks.every(picks => Array.isArray(picks) && picks.length <= next.size && picks.every(knownHero)) ||
        !Array.isArray(next.retired) || next.retired.length !== 2 || !next.retired.every(id => id === null || knownHero(id)) ||
        !Array.isArray(next.locked) || next.locked.length !== 2 || !next.locked.every(lock => typeof lock === 'boolean') ||
        !Array.isArray(next.swaps) || next.swaps.length !== 2 ||
        !next.swaps.every((swap, team) => swap === null || [swap.from, swap.to].every(index => Number.isInteger(index) && next.picks[team][index])) ||
        next.lastChange && (!knownHero(next.lastChange.from) || !knownHero(next.lastChange.to) || ![0, 1].includes(next.lastChange.team))) return;
    appliedVersion = snapshot.version;
    const slot = snapshot.selectedSlot;
    const frame = snapshot.motion;
    const settled = snapshot.landed;
    const oldFrame = motion;
    const oldLanded = landed;
    if (next.turn !== state.turn || slot?.team !== selectedSlot?.team || slot?.index !== selectedSlot?.index) clearPoolSearch();
    state = next;
    members = [0, 1].map(team => Object.fromEntries(
      Draft.roles(state.size).map((_, index) => [index, snapshot.members?.[team]?.[index]])
        .filter(([, name]) => validName(name))
    ));
    seatOwners = [0, 1].map(team => Object.fromEntries(
      Draft.roles(state.size).map((_, index) => [index, snapshot.seatOwners?.[team]?.[index]])
        .filter(([, key]) => typeof key === 'string' && /^[\w-]{87}$/.test(key))
    ));
    players = Object.fromEntries(Object.entries(snapshot.players ?? {}).filter(([key, name]) => /^[\w-]{87}$/.test(key) && validName(name)));
    if (swapSource && (next.phase !== 'exchange' || next.locked[swapSource.team] || next.swaps[swapSource.team])) swapSource = null;
    if (matchSlot && next.phase !== 'final') matchSlot = null;
    if (matchSlot && matchHero && !Draft.matchCandidates(state, HEROES, matchSlot.team, matchSlot.index).some(hero => hero.id === matchHero)) matchHero = '';
    selectedHeroId = knownHero(snapshot.selectedHeroId) ? snapshot.selectedHeroId : null;
    selectedSlot = slot && [0, 1].includes(slot.team) && Number.isInteger(slot.index) && next.picks[slot.team][slot.index] ? slot : null;
    const prior = snapshot.latest;
    latest = prior && [0, 1].includes(prior.team) && knownHero(prior.hero) ? { ...prior, hero: catalog.get(prior.hero) } : null;
    motion = frame && ['rolling', 'ban', 'pick-lock'].includes(frame.kind) && [0, 1].includes(frame.team) &&
      knownHero(frame.heroId) && (frame.kind === 'rolling' || validSlot(frame.slotKey)) ? frame : null;
    landed = settled && validSlot(settled.slotKey) && knownHero(settled.heroId) && Number.isFinite(settled.stamp) ? settled : null;
    rolling = Boolean(motion);
    render();
    if (landed && oldLanded?.stamp !== landed.stamp) seatHero(landed.slotKey);
    if (motion?.slotKey && (oldFrame?.slotKey !== motion.slotKey || oldFrame.heroId !== motion.heroId)) {
      void animateFlight(catalog.get(motion.heroId), motion.team, motion.slotKey, motion.kind === 'ban');
    }
    renderOnline();
    if (players[room?.key] && joiningProfile) {
      nameRequested = false;
      joiningProfile = false;
      if (onlineDialog.open) onlineDialog.close();
    }
  }

  function receivePlayer(action, data, key) {
    const actor = seatFor(key);
    if (action === 'join') {
      if (players[key] || roomAssigned() || Object.keys(players).length >= state.size * 2 || !validName(data) ||
          Object.values(players).some(name => name.toLowerCase() === data.toLowerCase())) return false;
      players[key] = data;
      save();
      renderOnline();
      render();
      syncRoom();
      return true;
    }
    if (action === 'leave-lobby') return removeWaitingPlayer(key);
    if (!actor || actor.index >= state.size || !seatName(actor.team, actor.index)) return false;
    return applyAction(action, data, actor);
  }

  function removeWaitingPlayer(key) {
    if (roomAssigned() || !players[key] || key === roomDetails.key) return false;
    delete players[key];
    save();
    renderOnline();
    render();
    syncRoom();
    return true;
  }

  function startRoom() {
    if (roomDetails?.role !== 'host' || !canManage() || roomAssigned()) return;
    const teams = Draft.randomTeams(players, state.size);
    if (!teams) return;
    members = teams.members;
    seatOwners = teams.owners;
    save();
    renderOnline();
    render();
    syncRoom();
    if (onlineDialog.open) onlineDialog.close();
  }

  async function enterRoom(details) {
    if (roomDetails || !details) return;
    roomDetails = details;
    roomStatus = 'connecting';
    localState = state;
    if (details.role === 'host') {
      state = details.state ?? Draft.create(state.size, state.teams, state.pickMode);
      members = details.members ?? [{}, {}];
      seatOwners = details.seatOwners ?? [{}, {}];
      players = details.players ?? { [details.key]: details.name };
    }
    selectedHeroId = selectedSlot = latest = motion = landed = null;
    renderOnline();
    render();
    if (details.role !== 'host') {
      joiningProfile = true;
      if (!onlineDialog.open) onlineDialog.showModal();
    }
    try {
      const connected = await OnlineDraft.connect(details, status => {
        const changed = roomStatus !== status;
        roomStatus = status;
        if (changed) {
          renderOnline();
          render();
        }
      }, applySnapshot, receivePlayer);
      if (roomDetails !== details) {
        connected.stop();
        return;
      }
      room = connected;
      if (details.role === 'host') {
        byId('shared-room-link').value = OnlineDraft.inviteLink(details);
        save();
        syncRoom();
      }
      room.open();
    } catch {
      leaveRoom();
      byId('online-status').textContent = '无法加入房间，请确认链接有效，并用 HTTPS 打开网页。';
      if (!onlineDialog.open) onlineDialog.showModal();
    }
  }

  function leaveRoom() {
    room?.stop();
    room = roomDetails = null;
    roomStatus = '';
    if (localState) state = localState;
    localState = null;
    appliedVersion = null;
    members = [{}, {}];
    seatOwners = [{}, {}];
    players = {};
    swapSource = matchSlot = null;
    matchHero = '';
    viewerName = '';
    nameRequested = false;
    joiningProfile = false;
    rolling = false;
    selectedHeroId = selectedSlot = latest = motion = landed = null;
    OnlineDraft.rememberHost(null);
    if (OnlineDraft.invitation()) history.replaceState(null, '', location.pathname + location.search);
    clearPoolSearch();
    renderOnline();
    render();
  }

  byId('online').addEventListener('click', () => onlineDialog.showModal());
  byId('online-close').addEventListener('click', () => onlineDialog.close());
  byId('room-start').addEventListener('click', startRoom);
  byId('online-leave').addEventListener('click', async () => {
    if (rolling && roomDetails?.role === 'host') {
      byId('online-status').textContent = '请等当前锁定动画结束，再退出房间。';
      return;
    }
    if (roomDetails?.role === 'guest' && !roomAssigned() && players[room?.key]) {
      await room.command('leave-lobby');
    }
    leaveRoom();
  });
  byId('online-create').addEventListener('click', async event => {
    if (rolling) return;
    const button = event.currentTarget;
    button.disabled = true;
    const name = byId('host-name').value.trim();
    if (!validName(name)) {
      button.disabled = false;
      byId('online-status').textContent = '请填写游戏 ID，可用中英文、数字和 # . _ -。';
      byId('host-name').focus();
      return;
    }
    try { await enterRoom(await OnlineDraft.createHost(name)); }
    catch { byId('online-status').textContent = '无法创建房间，请用 HTTPS 打开此页面。'; }
    finally { button.disabled = false; }
  });
  byId('online-join').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const url = new URL(byId('online-link').value.trim());
      const params = new URLSearchParams(url.hash.slice(1));
      if (!params.has('room') || !params.has('key')) throw Error();
      history.replaceState(null, '', url.hash);
      void enterRoom(OnlineDraft.invitation());
    } catch { byId('online-status').textContent = '请粘贴房主发给你的完整邀请链接。'; }
  });
  byId('online-profile').addEventListener('submit', event => {
    event.preventDefault();
    const name = byId('player-name').value.trim();
    if (!validName(name)) {
      byId('online-status').textContent = '请填写游戏 ID，可用中英文、数字和 # . _ -。';
      return;
    }
    if (event.submitter?.value === 'viewer') {
      viewerName = name;
      joiningProfile = false;
      renderOnline();
      onlineDialog.close();
      return;
    }
    nameRequested = true;
    byId('online-status').textContent = '正在登记…';
    void room?.command('join', name);
    setTimeout(() => {
      if (!players[room?.key] && nameRequested) {
        nameRequested = false;
        byId('online-status').textContent = '登记失败。请检查人数是否已满，或换一个未使用的 ID。';
      }
    }, 2500);
  });
  byId('invite-seats').addEventListener('click', event => {
    const member = event.target.closest('[data-remove-player]');
    if (member && canManage()) removeWaitingPlayer(member.dataset.removePlayer);
  });
  byId('copy-room-link').addEventListener('click', async () => {
    const input = byId('shared-room-link');
    try {
      await navigator.clipboard.writeText(input.value);
      byId('online-status').textContent = '邀请链接已复制。';
    } catch {
      input.focus();
      input.select();
      byId('online-status').textContent = '链接已选中，请手动复制。';
    }
  });

  render();
  const resume = OnlineDraft.invitation() ?? OnlineDraft.savedHost();
  if (resume) void enterRoom(resume);
  else save();
})();
