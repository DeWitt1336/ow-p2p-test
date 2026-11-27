const Draft = (() => {
  const TEAMS = [
    ['T1', 'T1'], ['GEN', 'Gen.G'], ['DK', 'Dplus KIA'], ['HLE', 'Hanwha Life'],
    ['KT', 'KT Rolster'], ['BLG', 'Bilibili Gaming'], ['TES', 'Top Esports'],
    ['JDG', 'JD Gaming'], ['EDG', 'EDward Gaming'], ['IG', 'Invictus Gaming'],
    ['WBG', 'Weibo Gaming'], ['FNC', 'Fnatic'], ['G2', 'G2 Esports'], ['MKOI', 'Movistar KOI'],
    ['C9', 'Cloud9'], ['TL', 'Team Liquid'], ['CFO', 'CTBC Flying Oyster'], ['PSG', 'PSG Talon']
  ];
  const roles = size => size === 6
    ? ['tank', 'tank', 'damage', 'damage', 'support', 'support']
    : ['tank', 'damage', 'damage', 'support', 'support'];
  const banLimit = 4;
  const firstPickCount = 4;
  const mapTypes = [
    { name: '控制', maps: ['漓江塔', '伊利奥斯', '尼泊尔', '绿洲城', '釜山', '南极半岛', '萨摩亚'] },
    { name: '运载目标', attackSide: true, maps: ['多拉多', '66号公路', '监测站：直布罗陀', '渣客镇', '里阿尔托', '哈瓦那', '皇家赛道', '香巴里寺院'] },
    { name: '混合', attackSide: true, maps: ['国王大道', '好莱坞', '努巴尼', '艾兴瓦尔德', '暴雪世界', '中城', '帕拉伊苏'] },
    { name: '机动推进', maps: ['新皇后街', '斗兽场', '埃斯佩兰萨', '鲁纳塞彼'] },
    { name: '闪点作战', maps: ['新渣客城', '苏拉瓦萨', '阿特利斯'] }
  ];
  const mapBeat = 1450;
  const choose = items => items[Math.floor(Math.random() * items.length)];
  const manualFor = (state, team) => state.pickMode === 'manual' && state.strongTeam !== team;
  const banWaveLimit = state => state.turn >= firstPickCount ? banLimit : 2;
  const newRound = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

  function shuffle(items) {
    const result = items.slice();
    for (let index = result.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
  }

  function drawMaps(state, animate = true) {
    const attackingTeams = shuffle([0, 1]);
    state.maps = shuffle(mapTypes.map((_, index) => index))
      .map(type => ({
        type, map: choose(mapTypes[type].maps),
        ...(mapTypes[type].attackSide ? { attack: attackingTeams.shift() } : {})
      }));
    state.mapStarted = Date.now();
    if (animate) state.phase = 'maps';
  }

  function create(size, previous = [], pickMode = 'random') {
    const blue = choose(TEAMS.filter(team => team[0] !== previous[0]?.[0]));
    const red = choose(TEAMS.filter(team => team !== blue && team[0] !== previous[1]?.[0]));
    return {
      size, teams: [blue, red], phase: 'ban', bans: [], picks: [[], []],
      retired: [null, null], turn: 0, pickMode, strongTeam: null,
      locked: [false, false], lastChange: null, maps: [], mapStarted: null,
      mapIndex: 0, mapResults: [], round: newRound()
    };
  }

  function canBanHero(state, id) {
    return state.phase === 'ban' && state.bans.length < banWaveLimit(state) &&
      !state.bans.includes(id) && !state.picks.some(picks => picks.includes(id));
  }

  function ban(state, id) {
    if (!canBanHero(state, id)) return false;
    state.bans.push(id);
    if (state.bans.length === banWaveLimit(state)) state.phase = 'pick';
    return true;
  }

  function target(state) {
    const team = state.turn % 2;
    const index = Math.floor(state.turn / 2);
    return { team, index, role: roles(state.size)[index] };
  }

  function candidates(state, catalog, team, index) {
    const unavailable = new Set([...state.bans, ...state.picks[team], state.retired[team]]);
    const role = roles(state.size)[index];
    return catalog.filter(hero => (manualFor(state, team) || hero.role === role) && !unavailable.has(hero.id));
  }

  function pick(state, catalog, hero) {
    if (state.phase !== 'pick') return false;
    const { team, index } = target(state);
    if (!candidates(state, catalog, team, index).includes(hero)) return false;
    state.picks[team].push(hero.id);
    state.turn++;
    if (state.turn === state.size * 2) state.phase = 'reroll';
    else if (state.turn === firstPickCount && state.bans.length === 2) state.phase = 'ban';
    return true;
  }

  function reroll(state, catalog, team, index, hero) {
    if (state.phase !== 'reroll' || state.retired[team] || !state.picks[team]?.[index]) return false;
    if (!candidates(state, catalog, team, index).includes(hero)) return false;
    state.retired[team] = state.picks[team][index];
    state.picks[team][index] = hero.id;
    return true;
  }

  function knownTeam(team) {
    return Array.isArray(team) && TEAMS.some(([short, name]) => team[0] === short && team[1] === name);
  }

  function mapWins(state) {
    return [0, 1].map(team => state.mapResults.filter(result => result === team).length);
  }

  function seriesFinished(state) {
    return state.mapResults.length > 0 && (mapWins(state).includes(3) || state.mapResults.length === state.maps.length);
  }

  function mapScored(state) {
    return state.mapIndex < state.mapResults.length;
  }

  function scoreMap(state, result) {
    if (state.phase !== 'final' || !state.maps[state.mapIndex] || ![-1, 0, 1].includes(result)) return false;
    state.mapResults[state.mapIndex] = result;
    return true;
  }

  function advanceMap(state, redoBP) {
    if (state.phase !== 'final' || !mapScored(state) || seriesFinished(state) || !state.maps[state.mapIndex + 1]) return false;
    state.mapIndex++;
    state.round = newRound();
    state.lastChange = null;
    if (redoBP) {
      Object.assign(state, { phase: 'ban', bans: [], picks: [[], []], retired: [null, null], turn: 0, locked: [false, false] });
    }
    return true;
  }

  function beginExchange(state) {
    if (state.phase !== 'reroll') return false;
    state.phase = 'exchange';
    return true;
  }

  function swapHeroes(state, team, from, to) {
    const lineup = state.picks[team];
    if (state.phase !== 'exchange' || state.strongTeam === team || state.locked[team] || from === to ||
        !Number.isInteger(from) || !Number.isInteger(to) || !lineup?.[from] || !lineup[to]) return false;
    [lineup[from], lineup[to]] = [lineup[to], lineup[from]];
    return true;
  }

  function lockLineup(state, team) {
    if (state.phase !== 'exchange' || state.locked[team]) return false;
    state.locked[team] = true;
    if (state.locked.every(Boolean)) state.phase = 'final';
    return true;
  }

  function matchCandidates(state, catalog, team, index, mode = 'random') {
    if (state.phase !== 'final' || mapScored(state) || mode === 'manual' && state.strongTeam === team) return [];
    const role = catalog.find(hero => hero.id === state.picks[team]?.[index])?.role;
    if (!role) return [];
    const unavailable = new Set([...state.bans, ...state.picks[team], state.retired[team]]);
    return catalog.filter(hero => (mode === 'manual' || hero.role === role) && !unavailable.has(hero.id));
  }

  function matchChange(state, catalog, team, index, mode, id) {
    const pool = matchCandidates(state, catalog, team, index, mode);
    const hero = mode === 'random' ? choose(pool) : pool.find(option => option.id === id);
    if (!hero) return false;
    const from = state.picks[team][index];
    state.picks[team][index] = hero.id;
    state.lastChange = { team, index, from, to: hero.id, mode };
    return true;
  }

  function randomTeams(players, size) {
    const shuffled = shuffle(Object.entries(players));
    if (!shuffled.length || shuffled.length > size * 2) return null;
    const half = Math.ceil(shuffled.length / 2);
    const teams = [shuffled.slice(0, half), shuffled.slice(half)];
    return {
      members: teams.map(team => Object.fromEntries(team.map(([, name], index) => [index, name]))),
      owners: teams.map(team => Object.fromEntries(team.map(([key], index) => [index, key])))
    };
  }

  return { create, roles, manualFor, banLimit, firstPickCount, banWaveLimit, canBanHero, choose, ban, target, candidates, pick, reroll,
    teams: TEAMS, knownTeam, beginExchange, swapHeroes, lockLineup, matchCandidates, matchChange, randomTeams,
    drawMaps, mapTypes, mapBeat, mapWins, mapScored, seriesFinished, scoreMap, advanceMap };
})();

if (typeof module !== 'undefined') module.exports = Draft;
