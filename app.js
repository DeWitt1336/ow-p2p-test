(() => {
  const byId = id => document.getElementById(id);
  const catalog = new Map(HEROES.map(hero => [hero.id, hero]));
  const sides = ['蓝队', '红队'];
  const sideClasses = ['blue-text', 'red-text'];
  const roleNames = { tank: '重装', damage: '输出', support: '支援' };
  const roleMarks = { tank: '◆', damage: '✦', support: '✚' };
  const filterNames = { all: '全部', ...roleNames };
  const audio = byId('background-music');
  const volumeInput = byId('music-volume');
  const volumeKey = 'overwatch-draft-music-volume';
  try {
    const savedVolume = localStorage.getItem(volumeKey);
    if (savedVolume !== null) volumeInput.value = savedVolume;
  } catch {}
  function setMusicVolume() {
    audio.volume = Number(volumeInput.value) / 100;
    const percentage = `${volumeInput.value}%`;
    volumeInput.setAttribute('aria-valuetext', percentage);
    byId('music-volume-value').textContent = percentage;
  }
  setMusicVolume();
  volumeInput.addEventListener('input', () => {
    setMusicVolume();
    try { localStorage.setItem(volumeKey, volumeInput.value); } catch {}
  });
  const dialog = byId('dialog');
  const storageKey = 'overwatch-draft-v1';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (saved && [5, 6].includes(saved.size)) {
        const restored = { locked: [false, false], lastChange: null, maps: [], mapStarted: null, mapIndex: 0, mapResults: [], strongTeam: null, round: Date.now().toString(36),
          ...saved, pickMode: saved.pickMode === 'manual' ? 'manual' : 'random' };
        if (restored.phase === 'ban' && restored.bans.length >= Draft.banWaveLimit(restored)) restored.phase = 'pick';
        if (!restored.maps.length && restored.bans.length) Draft.drawMaps(restored, false);
        return restored;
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
  let mapTimer;
  let autoPickTimer;
  const idPattern = /^[\p{L}\p{N}_.# -]{1,24}$/u;
  const validName = name => typeof name === 'string' && idPattern.test(name) && name === name.trim();
  const manual = () => state.pickMode === 'manual';
  const seriesStarted = () => state.maps.length > 0;
  const selectionTarget = () => state.phase === 'pick' ? Draft.target(state) : selectedSlot;
  const canBan = () => seriesStarted() && state.phase === 'ban' && state.bans.length < Draft.banWaveLimit(state);
  const manualFor = team => Draft.manualFor(state, team);
  const canSelect = () => (state.phase === 'pick' || state.phase === 'reroll') &&
    Boolean(selectionTarget() && manualFor(selectionTarget().team));
  const strongBadge = team => state.strongTeam === team ? '<span class="strong-team-badge">强队 · 随机阵容</span>' : '';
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
  const controlsChange = (actor, team) => actor?.team === team || controls(actor, team, 0);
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
  const canAct = (team, index = activeIndex(), replacing = false) => {
    if (!roomDetails) return true;
    const actor = personalSeat();
    return Boolean(room?.ready() && actor && seatName(actor.team, actor.index) &&
      (replacing ? controlsChange(actor, team) : controls(actor, team, index)));
  };
  const canActOnStage = () => canAct(activeTeam(), activeIndex(), state.phase === 'reroll');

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
        const tag = grant ? 'button' : 'div';
        const buttonProps = grant ? `type="button" data-team="${team}" data-index="${index}" aria-pressed="${selected}" aria-label="${sides[team]}${manualFor(team) ? '更换' : '重抽'}${hero.name}" ${rolling || !canAct(team, index, true) || roomDetails && selectedSlot && selectedSlot.team !== team ? 'disabled' : ''}` : '';
        const displayed = preview ?? hero;
        const roleLabel = manualFor(team) ? (displayed ? roleNames[displayed.role] : `${index + 1} 号位`)
          : roles.filter(r => r === role).length > 1 ? `${roleNames[role]} ${roleCount}` : roleNames[role];
        return `<${tag} class="slot ${hero ? 'filled' : ''} ${next || selected ? 'slot-active' : ''} ${selected ? 'selected' : ''}" data-lock-slot="pick-${team}-${index}" ${buttonProps}>
          <span class="slot-img">${displayed ? portrait(displayed) : manualFor(team) ? '◇' : roleMarks[role]}</span>
          <span class="slot-identity"><span class="slot-name ${displayed ? '' : 'slot-empty'}">${displayed?.name ?? (manualFor(team) ? '待选择' : '待抽取')}</span>${seatIdentity(team, index) ? `<small>${seatIdentity(team, index)}</small>` : ''}</span>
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
      const change = manualFor(team) ? '更换' : '重抽';
      const rerollText = state.retired[team] ? `已${change} · 换下${catalog.get(state.retired[team]).name}` : `剩余 1 次${change}`;
      root.innerHTML = `<header class="team-title"><span class="team-monogram" aria-hidden="true">${short}</span><div><h2>${name}</h2><p>${sides[team]} · ${state.picks[team].length}/${state.size}</p>${strongBadge(team)}</div></header>
        <div class="roster">${roster.join('')}</div>
        <div class="bans"><span>全局禁用</span><div class="ban-icons">${bans.join('')}</div></div>
        ${state.phase === 'reroll' || state.retired[team] ? `<span class="team-reroll">${rerollText}</span>` : ''}`;
    }
  }

  function renderPhases() {
    const { firstPickCount } = Draft;
    const secondWave = state.turn >= firstPickCount && (state.bans.length > 2 || state.phase === 'ban');
    const active = !seriesStarted() || state.phase === 'maps' ? -1
      : state.phase === 'ban' ? (secondWave ? 2 : 0)
      : state.phase === 'pick' ? (state.turn >= firstPickCount ? 3 : 1)
      : state.phase === 'reroll' ? 4 : state.phase === 'exchange' ? 5 : 6;
    const pick = manual() ? '选' : '抽';
    const picksPerTeam = firstPickCount / 2;
    const labels = ['首轮 Ban', `${pick} ${picksPerTeam}`, '次轮 Ban', `${pick} ${state.size - picksPerTeam}`, '阵容确认', '队内交换'];
    const counts = [`${Math.min(state.bans.length, 2)}/2`, `${Math.min(state.turn, firstPickCount)}/${firstPickCount}`,
      `${Math.max(0, state.bans.length - 2)}/2`, `${Math.max(0, state.turn - firstPickCount)}/${state.size * 2 - firstPickCount}`, '', state.phase === 'final' ? '已锁定' : ''];
    byId('phases').innerHTML = labels.map((label, index) => {
      const current = index === Math.min(5, active);
      const done = index < active;
      return `<div class="phase ${current ? 'active' : ''} ${done ? 'done' : ''}" ${current ? 'aria-current="step"' : ''}><b>${label}</b>${counts[index]}</div>`;
    }).join('');
  }

  function actionButton(label, action, type = 'primary', disabled = false) {
    const allowed = action === 'copy' || (action === 'room-start' ? canManage()
      : action === 'series-start' ? canManage()
      : action === 'final' ? canManage() && (!roomDetails || roomAssigned()) : canActOnStage());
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

  function renderLobby() {
    const panel = byId('lobby-roster');
    panel.hidden = !roomDetails || roomAssigned();
    if (panel.hidden) return;
    const names = Object.values(players);
    panel.innerHTML = `<h2>候场玩家 <span>${names.length}/${state.size * 2}</span></h2>
      ${names.length ? `<ul>${names.map(name => `<li>${name}</li>`).join('')}</ul>` : '<p>等待房主同步名单…</p>'}`;
  }

  function renderMaps() {
    const panel = byId('map-board');
    panel.hidden = !seriesStarted();
    if (panel.hidden) return;
    const elapsed = state.phase === 'maps' && !reduceMotion.matches ? Math.max(0, Date.now() - state.mapStarted) : Infinity;
    const drawing = state.phase === 'maps';
    const [blue, red] = Draft.mapWins(state);
    const complete = Draft.seriesFinished(state);
    const seriesLabel = complete ? (blue === red ? '系列赛平局' : `${state.teams[blue > red ? 0 : 1][1]} 赢得系列赛`) : `第 ${state.mapIndex + 1} 张地图`;
    panel.innerHTML = `<header class="series-header"><div><h2>BO5 赛程</h2><p>${drawing ? '正在抽取地图' : seriesLabel}</p></div>
      <div class="series-score" aria-label="系列赛比分"><span class="blue-text">${state.teams[0][0]} <strong>${blue}</strong></span><span aria-hidden="true">:</span><span class="red-text"><strong>${red}</strong> ${state.teams[1][0]}</span></div></header>
      <ol>${state.maps.map(({ type, map, attack }, index) => {
      const time = elapsed - index * Draft.mapBeat;
      const current = !drawing && index === state.mapIndex;
      const active = drawing ? time >= 0 && time < Draft.mapBeat : current;
      const group = Draft.mapTypes[type];
      const mode = time < 0 ? '待抽类型' : time < 570 ? Draft.mapTypes[Math.floor(time / 110) % Draft.mapTypes.length].name : group.name;
      const title = time < 570 ? '待抽地图' : time < 1130 ? group.maps[Math.floor((time - 570) / 110) % group.maps.length] : map;
      const side = time >= 1130 && [0, 1].includes(attack)
        ? `<small class="map-attack ${sideClasses[attack]}">${state.teams[attack][1]} 进攻开</small>` : '';
      const result = state.mapResults[index];
      const status = result === -1 ? '平局' : result !== undefined ? `${state.teams[result][0]} 胜`
        : complete ? '未进行' : current ? state.phase === 'final' ? '对战中' : 'BP 进行中' : '待进行';
      return `<li class="${active ? 'map-active' : ''}" ${current ? 'aria-current="true"' : ''}><span class="map-game">地图 ${index + 1}</span>
        <span>${mode}</span><strong>${title}</strong>${side}${drawing ? '' : `<span class="map-status ${sideClasses[result] ?? ''}">${status}</span>`}</li>`;
    }).join('')}</ol>`;
  }

  function keepMapDrawMoving() {
    if (state.phase !== 'maps') {
      clearInterval(mapTimer);
      mapTimer = null;
      return;
    }
    if (mapTimer) return;
    mapTimer = setInterval(() => {
      if ((!roomDetails || roomDetails.role === 'host') &&
          (reduceMotion.matches || Date.now() - state.mapStarted >= Draft.mapTypes.length * Draft.mapBeat)) {
        state.phase = 'ban';
        save();
        render();
        syncRoom();
      } else renderMaps();
    }, 110);
  }

  function renderStage() {
    if (roomDetails && !roomAssigned()) {
      viewStage({ badge: '联机候场', title: '等待随机分队',
        note: `已登记 ${Object.keys(players).length}/${state.size * 2} 人，房主可以随时开始。`,
        actions: roomDetails.role === 'host' ? actionButton('随机分队', 'room-start') : '' });
      return;
    }
    if (!seriesStarted()) {
      const choices = [[null, '不标记'], [0, '蓝队'], [1, '红队']];
      const marker = `<div class="strong-team-settings"><strong>强队标记</strong><div class="segments" aria-label="强队标记">${choices.map(([team, label]) =>
        `<button type="button" data-strong-team="${team ?? 'none'}" aria-pressed="${state.strongTeam === team}" ${canManage() ? '' : 'disabled'}>${label}</button>`).join('')}</div></div>`;
      viewStage({ badge: 'BO5', title: roomAssigned() ? '分队已完成' : '开始系列赛',
        note: canManage() ? '强队自动随机阵容，换人时只能随机更换。' : '等待房主确认强队标记并开始系列赛。',
        actions: marker + (canManage() ? actionButton('抽地图并开始', 'series-start') : '') });
      return;
    }
    if (state.phase === 'maps') {
      viewStage({ badge: 'BO5', title: '正在抽取地图', note: '依次抽取地图类型和地图，抽完进入首轮 Ban。', effect: 'map-draw' });
      return;
    }
    const team = activeTeam();
    const teamLabel = team < 0 ? '' : seatIdentity(team, activeIndex()) || `${sides[team]} · ${state.teams[team][0]}`;
    const preview = catalog.get(selectedHeroId);
    if (state.phase === 'ban') {
      const wave = state.turn >= Draft.firstPickCount ? '次轮 Ban' : '首轮 Ban';
      viewStage({ badge: `${teamLabel} · ${wave}`, title: preview?.name ?? '选择禁用英雄',
        note: preview ? `${roleNames[preview.role]} · 确认后双方都无法使用` : '本轮每队禁用 1 位英雄。',
        actions: actionButton('确认禁用', 'ban', `primary ${preview ? 'confirm-selection' : ''}`, !preview),
        hero: preview, effect: preview ? 'ban-preview' : '' });
      return;
    }
    if (state.phase === 'pick') {
      const target = Draft.target(state);
      const role = roleNames[target.role];
      if (state.strongTeam === team) {
        viewStage({ badge: `${teamLabel} · 强队`, title: `自动抽取${role}`, note: '系统按职责随机分配英雄。' });
        return;
      }
      if (manualFor(team)) {
        viewStage({ badge: `${teamLabel} · 待选英雄`, title: preview?.name ?? '选择英雄',
          note: preview ? '已预选，可以更换或确认锁定。' : '轮到的队员或队长可从下方选择任意职责的英雄。',
          actions: actionButton('确认选人', 'pick', `primary ${preview ? 'confirm-selection' : ''}`, !preview),
          hero: preview });
        return;
      }
      viewStage({ badge: `${teamLabel} · 待抽${role}`, title: latest?.hero.name ?? '轮到你抽取',
        note: latest ? `${sides[latest.team]}已抽到${roleNames[latest.hero.role]} · ${sides[team]}接着抽${role}` : '轮到的队员或队长可以直接抽取。',
        actions: actionButton(`${sides[team]}抽${role}`, 'pick'), hero: latest?.hero });
      return;
    }
    if (state.phase === 'reroll') {
      const { team: selectedTeam, index } = selectedSlot ?? {};
      const selectedHero = catalog.get(state.picks[selectedTeam]?.[index]);
      if (!selectedHero) {
        viewStage({ badge: '选人完成', title: '确认双方阵容',
          note: state.retired.every(Boolean) ? '双方已用完调整次数。' : '每队可调整一次。点击队友英雄也可以代换。',
          actions: actionButton('进入队内交换', 'final'), hero: latest?.hero });
        return;
      }
      if (manualFor(selectedTeam)) {
        viewStage({ badge: '选人完成', title: preview?.name ?? `更换${selectedHero.name}`,
          note: '从所有职责中选一位英雄替换。',
          actions: actionButton('确认更换', 'reroll', `primary ${preview ? 'confirm-selection' : ''}`, !preview) + actionButton('取消', 'cancel-selection', 'quiet'),
          hero: preview ?? selectedHero });
        return;
      }
      viewStage({ badge: '抽取完成',
        title: `重抽${selectedHero.name}`,
        note: `只在${roleNames[selectedHero.role]}池重抽，被换下的英雄本队本局禁用。`,
        actions: actionButton(`${sides[selectedTeam]}确认重抽`, 'reroll') + actionButton('取消', 'cancel-selection', 'quiet'), hero: selectedHero });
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
    section.hidden = !seriesStarted() || Boolean(roomDetails && !roomAssigned()) || state.phase !== 'ban' && !selecting;
    if (section.hidden) return;
    const target = selectionTarget();
    const role = selecting ? 'all' : filter;
    const alreadyPicked = selecting ? state.picks[target.team] : [];
    byId('pool-note').textContent = selecting ? `${sides[target.team]} · 所有职责`
      : interactive ? '双方全局禁用 · 可跨职责选择' : '四个禁用位已确认';
    const visible = HEROES.filter(hero => (role === 'all' || hero.role === role)
      && (hero.name.includes(query) || hero.english.toLowerCase().includes(query) || hero.id.includes(query)));
    byId('pool').innerHTML = visible.length ? visible.map(hero => {
      const banned = state.bans.includes(hero.id);
      const picked = state.phase === 'ban' && state.picks.some(picks => picks.includes(hero.id));
      const taken = picked || selecting && (alreadyPicked.includes(hero.id) || state.retired[target.team] === hero.id);
      return `<button type="button" data-hero="${hero.id}" class="hero ${banned ? 'banned' : taken ? 'taken' : ''}"
        aria-label="${hero.name}，${roleNames[hero.role]}${banned ? '，已禁用' : picked ? '，已选入阵容' : taken ? '，本队已用' : ''}"
        aria-pressed="${selectedHeroId === hero.id}" ${banned || taken || !interactive || rolling || !canActOnStage() ? 'disabled' : ''}>
        ${portrait(hero, 'loading="lazy"')}<span>${hero.name}</span></button>`;
    }).join('') : '<p class="empty">没有找到匹配的英雄。</p>';
  }

  function renderMatchup() {
    const matchup = byId('matchup');
    const exchanging = state.phase === 'exchange';
    const scored = Draft.mapScored(state);
    const currentMap = state.maps[state.mapIndex];
    const own = personalSeat();
    matchup.classList.toggle('matchup-live', !exchanging);
    const teams = state.teams.map(([short, name], team) => {
      const choosing = exchanging && swapSource?.team === team;
      const roster = state.picks[team].map((id, index) => {
        const hero = catalog.get(id);
        const role = hero.role;
        const usable = exchanging ? state.strongTeam !== team && !state.locked[team] && (!roomDetails ||
          room?.ready() && own?.team === team && own.index !== index) : !scored && canAct(team, index, true);
        const selected = (exchanging ? swapSource : matchSlot)?.team === team && (exchanging ? swapSource : matchSlot)?.index === index;
        const mine = !exchanging && own?.team === team && own.index === index;
        const changed = !exchanging && state.lastChange?.team === team && state.lastChange.index === index;
        return `<li class="matchup-card ${mine ? 'matchup-mine' : ''}">
          <button type="button" class="matchup-pick ${changed ? 'matchup-changed' : ''}" data-match-team="${team}" data-match-index="${index}" aria-pressed="${selected}" ${usable ? '' : 'disabled'}>
          ${portrait(hero)}
          ${exchanging ? `<div class="matchup-card-info"><span>${roleMarks[role]} ${roleNames[role]}</span><strong>${hero.name}</strong>${seatIdentity(team, index) ? `<small>${seatIdentity(team, index)}</small>` : ''}</div>`
            : `<span class="matchup-card-info"><span class="matchup-player"><strong>${seatName(team, index) || `位置 ${index + 1}`}</strong>${mine ? '<span>你</span>' : ''}</span>
              <span class="matchup-hero"><strong>${hero.name}</strong><span>${roleNames[role]}</span></span></span>`}
          </button>
        </li>`;
      }).join('');
      const swapControls = exchanging ? exchangeControls(team, choosing) : '';
      return `<section class="matchup-team ${team ? 'matchup-red' : 'matchup-blue'}" aria-label="${sides[team]}阵容">
        <header class="matchup-team-title">
          <span class="matchup-monogram" aria-hidden="true">${short}</span>
          <div><p>${sides[team]}</p><h3>${name}</h3>${strongBadge(team)}</div>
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
        <div><p>地图 ${state.mapIndex + 1} · ${currentMap?.map ?? ''} · ${state.size}v${state.size}</p><h2 id="matchup-title" tabindex="-1">${exchanging ? '队内交换' : '阵容对抗'}</h2></div>
        ${exchanging ? '' : `<div class="series-actions">${actionButton('复制阵容', 'copy', 'quiet')}
          ${canManage() ? `<button type="button" class="${scored ? 'quiet' : 'primary'}" data-action="map-score">${scored ? '修改赛果' : '记录赛果'}</button>` : ''}</div>`}
      </header>
      ${exchanging ? '' : renderMapProgress()}
      <div class="matchup-sides">${teams[0]}<div class="matchup-vs" aria-hidden="true"><span>VS</span></div>${teams[1]}</div>
      <div class="matchup-bans"><h3>全局禁用</h3><ul>${bans}</ul></div>
      ${exchanging || scored ? '' : renderOwnHero()}`;
  }

  function renderMapProgress() {
    if (!Draft.mapScored(state) || Draft.seriesFinished(state)) return '';
    const next = state.maps[state.mapIndex + 1];
    return `<section class="next-map" aria-label="下一张地图"><p>下一张 · <strong>${next.map}</strong></p>
      ${canManage() ? `<div class="series-actions">
        <button type="button" class="primary" data-action="map-redraft">重新 BP</button>
        <button type="button" class="quiet" data-action="map-continue">沿用阵容</button>
      </div>` : '<p>等待房主推进</p>'}</section>`;
  }

  const activeMatchSlot = () => matchSlot ?? personalSeat();

  function renderOwnHero() {
    const slot = activeMatchSlot();
    const change = state.lastChange;
    const status = change ? `<p class="match-change-note" role="status">${seatIdentity(change.team, change.index) || sides[change.team]} 将${catalog.get(change.from).name}换成了${catalog.get(change.to).name}</p>` : '';
    if (!slot) return roomDetails ? status : `<p class="match-change-note">点选阵容卡，选择要更换的英雄。</p>${status}`;
    const { team, index } = slot;
    const hero = catalog.get(state.picks[team]?.[index]);
    if (!hero) return status;
    const canChange = canAct(team, index, true);
    const own = personalSeat();
    const label = !roomDetails ? '所选英雄' : own?.team === team && own.index === index ? '我的英雄' : '代换英雄';
    const randomDisabled = canChange && Draft.matchCandidates(state, HEROES, team, index).length ? '' : 'disabled';
    const manualDisabled = canChange && Draft.matchCandidates(state, HEROES, team, index, 'manual').length ? '' : 'disabled';
    return `<section class="match-own-hero ${sideClasses[team]}" aria-label="更换英雄">
      <div class="match-own-summary">
        <button type="button" class="match-own-portrait" data-action="random-match" aria-label="随机更换，当前${hero.name}" ${randomDisabled}>${portrait(hero)}</button>
        <div><span>${label}</span><strong>${hero.name}</strong><p>${seatName(team, index) || sides[team]} · ${roleNames[hero.role]}</p></div>
      </div>
      <div class="match-own-actions">
        <button type="button" class="primary" data-action="random-match" ${randomDisabled}>随机更换</button>
        ${state.strongTeam === team ? '' : `<button type="button" class="quiet" data-action="manual-match" ${manualDisabled}>自选更换</button>`}
      </div>
    </section>${status}`;
  }

  function exchangeControls(team, choosing) {
    if (state.locked[team]) return '<div class="exchange-actions"><p>本队已锁定</p></div>';
    const hint = state.strongTeam === team ? '强队按随机分配的阵容锁定' : roomDetails ? '点队友头像，立即交换英雄' : choosing ? '点要换的另一张头像' : '点两张头像交换英雄';
    return `<div class="exchange-actions"><p>${hint}</p>
      <button type="button" class="quiet" data-exchange="lock" data-team="${team}" ${canAct(team, 0) ? '' : 'disabled'}>锁定本队阵容</button></div>`;
  }

  function render() {
    const started = seriesStarted();
    const joined = Object.keys(players).length > 1;
    for (const button of byId('modes').querySelectorAll('button')) {
      button.disabled = started || rolling || joined || roomAssigned() || !canManage();
      button.setAttribute('aria-pressed', Number(button.dataset.size) === state.size);
    }
    for (const button of byId('pick-modes').querySelectorAll('button')) {
      button.disabled = started || rolling || !canManage();
      button.setAttribute('aria-pressed', String(button.dataset.pickMode === state.pickMode));
    }
    byId('title').textContent = manual() ? '英雄自选选秀' : '英雄随机选秀';
    byId('shuffle').disabled = started || rolling || !canManage();
    byId('shuffle').textContent = `战队 · ${state.teams[0][0]} vs ${state.teams[1][0]}`;
    byId('new').disabled = rolling || !canManage();
    const final = state.phase === 'final';
    byId('match-head').hidden = final;
    byId('phases').hidden = final;
    renderPhases();
    renderLobby();
    renderMaps();
    keepMapDrawMoving();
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
    scheduleStrongPick();
  }

  function scheduleStrongPick() {
    clearTimeout(autoPickTimer);
    if (rolling || !canManage() || state.phase !== 'pick' || activeTeam() !== state.strongTeam) return;
    const turn = state.turn;
    const round = state.round;
    autoPickTimer = setTimeout(() => {
      if (!rolling && canManage() && round === state.round && turn === state.turn &&
          state.phase === 'pick' && activeTeam() === state.strongTeam) void selectHero(Draft.target(state), false);
    }, 250);
  }

  function reset(size) {
    const teams = state.teams;
    state = Draft.create(size, [], state.pickMode);
    state.teams = teams;
    clearMapControls();
    save();
    render();
    syncRoom();
    window.scrollTo(0, 0);
  }

  function clearMapControls() {
    filter = 'all';
    selectedHeroId = selectedSlot = latest = null;
    motion = landed = null;
    swapSource = matchSlot = null;
    clearPoolSearch();
  }

  function changeMode(size) {
    if (seriesStarted() || roomAssigned() || rolling || state.size === size) return;
    state.size = size;
    save();
    render();
    renderOnline();
    syncRoom();
  }

  function ask(title, body, confirm, action, cancel = '返回') {
    byId('dialog-title').textContent = title;
    byId('dialog-body').innerHTML = body;
    byId('dialog-confirm').hidden = !action;
    byId('dialog-confirm').textContent = confirm;
    byId('dialog-cancel').textContent = cancel;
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
    if (!isBan) clearPoolSearch();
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
    const useManual = manualFor(team);
    const winner = useManual ? catalog.get(selectedHeroId) : Draft.choose(possible);
    if (!possible.includes(winner)) return;
    if (!useManual && (!reduceMotion.matches || roomDetails)) {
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
    if (!button || seriesStarted() || rolling || !canManage()) return;
    state.pickMode = button.dataset.pickMode;
    save();
    render();
    syncRoom();
  });
  byId('shuffle').addEventListener('click', () => {
    if (seriesStarted() || rolling || !canManage()) return;
    const fields = state.teams.map(([short], team) => `<label>${sides[team]}
      <select data-series-team="${team}">${Draft.teams.map(([code, name]) =>
        `<option value="${code}" ${short === code ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`).join('');
    ask('选择对阵战队', `<div class="team-picker">${fields}</div><button type="button" class="quiet" id="random-teams">随机战队</button>`,
      '确认战队', () => {
        if (seriesStarted() || !canManage()) return;
        state.teams = pickedTeams.map(field => Draft.teams.find(([code]) => code === field.value));
        save();
        render();
        syncRoom();
      });
    const pickedTeams = [...dialog.querySelectorAll('[data-series-team]')];
    const updateOptions = () => pickedTeams.forEach((field, team) => {
      for (const option of field.options) option.disabled = option.value === pickedTeams[1 - team].value;
    });
    for (const field of pickedTeams) field.addEventListener('change', updateOptions);
    byId('random-teams').addEventListener('click', () => {
      const { teams } = Draft.create(state.size, pickedTeams.map(field => [field.value]));
      pickedTeams.forEach((field, team) => { field.value = teams[team][0]; });
      updateOptions();
    });
    updateOptions();
  });
  byId('new').addEventListener('click', () => {
    if (rolling || !canManage()) return;
    if (!seriesStarted()) reset(state.size);
    else ask('开始新的 BO5？', '<p>当前赛程、比分和阵容会清空。</p>', '开始新系列赛', () => reset(state.size));
  });
  byId('rules').addEventListener('click', () => ask('对局规则', `
    <ul><li>蓝队先手。每队先 Ban 1、选 2，再 Ban 1、选剩余英雄。已进入任一队阵容的英雄不能再 Ban。</li>
    <li>随机 BP 按重装、输出、支援顺序抽取。5v5 每队 1 / 2 / 2，6v6 每队 2 / 2 / 2。自选 BP 可选任何职责。</li>
    <li>轮到的队员或队长可以随机抽取，或在自选模式中点选英雄并锁定。</li>
    <li>双方英雄池独立，可以抽到同一个英雄。同一队内不会重复。</li>
    <li>强队在选人回合自动按职责抽取，阵容确认和对战期间只可随机换同职责英雄。</li>
    <li>双方阵容齐全后，每队可调整一位英雄，队友也可以代换。普通队自选更换可跨职责。被换下的英雄本队本局禁用。</li>
    <li>开赛前可自选或随机战队。BO5 先拿三张地图获胜。联机由房主记录每张地图的赛果，再决定下一张是否重新 BP。</li></ul>`, '', null));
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
    const marker = event.target.closest('[data-strong-team]');
    if (marker && canManage() && !seriesStarted() && (!roomDetails || roomAssigned())) {
      state.strongTeam = marker.dataset.strongTeam === 'none' ? null : Number(marker.dataset.strongTeam);
      save();
      render();
      renderOnline();
      syncRoom();
      byId('stage-content').querySelector(`[data-strong-team="${marker.dataset.strongTeam}"]`)?.focus();
      return;
    }
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    if (button.dataset.action === 'room-start') startRoom();
    else if (button.dataset.action === 'series-start' && canManage() && !seriesStarted() && (!roomDetails || roomAssigned())) {
      Draft.drawMaps(state);
      save();
      render();
      syncRoom();
    }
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
    if (['swap', 'team-lock', 'match-change'].includes(action)) {
      return applyLineupAction(action, data, actor);
    }
    if (action === 'final') {
      if (actor !== null && !host) return false;
    } else if (action !== 'slot' && !(state.phase === 'reroll' ? controlsChange(actor, active) : controls(actor, active, activeIndex()))) return false;
    switch (action) {
      case 'preview': {
        const hero = catalog.get(data);
        if (!hero || !canSelect() && !Draft.canBanHero(state, data)) return false;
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
            !controlsChange(actor, team) || !state.picks[team][index] || state.retired[team] ||
            selectedSlot && selectedSlot.team !== team && actor !== null) return false;
        selectedSlot = { team, index };
        selectedHeroId = null;
        clearPoolSearch();
        break;
      }
      case 'ban': {
        const hero = catalog.get(selectedHeroId);
        if (!hero || !Draft.canBanHero(state, hero.id)) return false;
        void lockHero({ hero, team: active, slotKey: `ban-${state.bans.length}`, kind: 'ban',
          commit: () => Draft.ban(state, hero.id) });
        return true;
      }
      case 'pick': {
        if (state.phase !== 'pick' || state.strongTeam === active || manualFor(active) && !selectedHeroId) return false;
        void selectHero(Draft.target(state), false);
        return true;
      }
      case 'reroll':
        if (state.phase !== 'reroll' || !selectedSlot || manualFor(selectedSlot.team) && !selectedHeroId) return false;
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
      case 'swap':
        changed = (actor === null || actor.team === team && actor.index === index) && Draft.swapHeroes(state, team, index, to);
        break;
      case 'team-lock':
        changed = round === state.round && controls(actor, team, 0) && Draft.lockLineup(state, team);
        break;
      case 'match-change':
        changed = round === state.round && ['random', 'manual'].includes(mode) && Number.isInteger(index) &&
          expected === state.picks[team][index] &&
          controlsChange(actor, team)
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
    const button = event.target.closest('[data-action]');
    if (button?.dataset.action === 'copy') return copyResult(button);
    if (button?.dataset.action === 'map-score') return openMapScore();
    if (button?.dataset.action === 'map-redraft' || button?.dataset.action === 'map-continue') {
      if (!canManage() || !Draft.advanceMap(state, button.dataset.action === 'map-redraft')) return;
      clearMapControls();
      save();
      render();
      syncRoom();
      byId('map-board').scrollIntoView({ block: 'nearest' });
      return;
    }
    if (button && !button.disabled && state.phase === 'final' &&
        ['random-match', 'manual-match'].includes(button.dataset.action)) {
      return openMatchChange(activeMatchSlot(), button.dataset.action === 'random-match');
    }
    const exchange = event.target.closest('[data-exchange]');
    if (exchange && !exchange.disabled) {
      return act('team-lock', { team: Number(exchange.dataset.team), round: state.round });
    }
    const card = event.target.closest('[data-match-team]');
    if (!card || card.disabled) return;
    const team = Number(card.dataset.matchTeam);
    const index = Number(card.dataset.matchIndex);
    if (state.phase === 'exchange') {
      if (roomDetails) {
        const own = personalSeat();
        if (own?.team === team && own.index !== index) act('swap', { team, index: own.index, to: index });
        return;
      }
      if (swapSource?.team === team) {
        const from = swapSource.index;
        swapSource = null;
        if (from !== index) act('swap', { team, index: from, to: index });
      } else swapSource = { team, index };
      renderMatchup();
      return;
    }
    matchSlot = { team, index };
    renderMatchup();
    byId('matchup').querySelector('.match-own-hero')?.scrollIntoView({ block: 'nearest' });
    byId('matchup').querySelector('.match-own-portrait')?.focus({ preventScroll: true });
  });

  function openMapScore() {
    if (!canManage() || state.phase !== 'final' || !seriesStarted()) return;
    const { mapIndex, round } = state;
    const current = state.mapResults[mapIndex];
    const options = [0, 1, -1].map(result => `<option value="${result}" ${current === result ? 'selected' : ''}>
      ${result === -1 ? '平局' : `${sides[result]} · ${state.teams[result][1]} 胜`}</option>`).join('');
    ask(`地图 ${mapIndex + 1} · ${state.maps[mapIndex].map}`, `<label class="score-picker">本张地图赛果
      <select id="map-result" required><option value="" disabled ${current === undefined ? 'selected' : ''}>选择胜方或平局</option>${options}</select></label>`,
      '保存赛果', () => {
        const result = byId('map-result').value;
        if (!canManage() || state.round !== round || result === '' || !Draft.scoreMap(state, Number(result))) return;
        save();
        render();
        syncRoom();
      });
  }

  function openMatchChange(slot, random) {
    if (!slot || state.phase !== 'final' || !canAct(slot.team, slot.index, true)) return;
    const { team, index } = slot;
    const expected = state.picks[team][index];
    const hero = catalog.get(expected);
    const mode = random ? 'random' : 'manual';
    const options = Draft.matchCandidates(state, HEROES, team, index, mode);
    if (!hero || !options.length) return;
    const change = { team, index, mode, round: state.round, expected };
    const note = `<p>${seatIdentity(team, index) || sides[team]} · 当前英雄 ${hero.name}</p>`;
    if (random) {
      ask('确认随机换英雄？', note + '<p>将随机更换为同职责英雄。</p>', '确认',
        () => act('match-change', change), '取消');
      return;
    }
    const choices = options.map(option => `<option value="${option.id}">${option.name}</option>`).join('');
    ask('自选更换英雄', note + `<label class="match-replacement-label">新英雄
      <select id="match-replacement" required><option value="">请选择英雄</option>${choices}</select></label>`,
    '确认更换', () => {
      const selected = byId('match-replacement').value;
      if (selected) act('match-change', { ...change, hero: selected });
    }, '取消');
  }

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
          const note = index === 0 ? ' · 队长' : manualFor(team) ? '' : ` · ${roleNames[position]}`;
          const label = `${index + 1} 号${note} · ${seatName(team, index) ?? '空位'}`;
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
    if (!snapshot?.state) return;
    const next = { mapIndex: 0, mapResults: [], strongTeam: null, ...snapshot.state };
    if (![5, 6].includes(next.size) || !['maps', 'ban', 'pick', 'reroll', 'exchange', 'final'].includes(next.phase) ||
        !['manual', 'random'].includes(next.pickMode) || ![null, 0, 1].includes(next.strongTeam) || !Number.isInteger(next.turn) || next.turn < 0 || next.turn > next.size * 2 ||
        !Array.isArray(next.teams) || next.teams.length !== 2 || !next.teams.every(Draft.knownTeam) ||
        !Array.isArray(next.bans) || next.bans.length > 4 || !next.bans.every(knownHero) ||
        !Array.isArray(next.picks) || next.picks.length !== 2 ||
        !next.picks.every(picks => Array.isArray(picks) && picks.length <= next.size && picks.every(knownHero)) ||
        !Array.isArray(next.retired) || next.retired.length !== 2 || !next.retired.every(id => id === null || knownHero(id)) ||
        !Array.isArray(next.locked) || next.locked.length !== 2 || !next.locked.every(lock => typeof lock === 'boolean') ||
        !Array.isArray(next.maps) || ![0, 5].includes(next.maps.length) ||
        !next.maps.every(entry => entry && Draft.mapTypes[entry.type]?.maps.includes(entry.map) &&
          (entry.attack === undefined || Draft.mapTypes[entry.type].attackSide && [0, 1].includes(entry.attack))) ||
        !Number.isInteger(next.mapIndex) || next.mapIndex < 0 || next.mapIndex >= Math.max(1, next.maps.length) ||
        !Array.isArray(next.mapResults) || next.mapResults.length < next.mapIndex || next.mapResults.length > next.maps.length ||
        next.mapResults.length > next.mapIndex + Number(next.phase === 'final') || !next.mapResults.every(result => [-1, 0, 1].includes(result)) ||
        next.phase === 'maps' && (!next.maps.length || !Number.isFinite(next.mapStarted)) ||
        next.lastChange && (!knownHero(next.lastChange.from) || !knownHero(next.lastChange.to) || ![0, 1].includes(next.lastChange.team))) return;
    appliedVersion = snapshot.version;
    const slot = snapshot.selectedSlot;
    const frame = snapshot.motion;
    const settled = snapshot.landed;
    const oldFrame = motion;
    const oldLanded = landed;
    if (next.round !== state.round || next.turn !== state.turn || slot?.team !== selectedSlot?.team || slot?.index !== selectedSlot?.index) clearPoolSearch();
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
    if (swapSource && (next.phase !== 'exchange' || next.locked[swapSource.team])) swapSource = null;
    if (matchSlot && (next.phase !== 'final' || Draft.mapScored(next))) matchSlot = null;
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
      const fresh = Draft.create(state.size, [], state.pickMode);
      fresh.teams = state.teams;
      state = { ...fresh, ...details.state };
      if (!state.maps.length && state.bans.length) Draft.drawMaps(state, false);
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
