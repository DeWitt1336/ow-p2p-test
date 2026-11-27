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
  const choose = items => items[Math.floor(Math.random() * items.length)];

  function create(size, previous = [], pickMode = 'random') {
    const blue = choose(TEAMS.filter(team => team[0] !== previous[0]?.[0]));
    const red = choose(TEAMS.filter(team => team !== blue && team[0] !== previous[1]?.[0]));
    return {
      size, teams: [blue, red], phase: 'ban', bans: [], picks: [[], []],
      retired: [null, null], turn: 0, pickMode,
      swaps: [null, null], locked: [false, false], lastChange: null,
      round: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
    };
  }

  function ban(state, id) {
    if (state.phase !== 'ban' || state.bans.length >= banLimit || state.bans.includes(id)) return false;
    state.bans.push(id);
    return true;
  }

  function start(state) {
    if (state.phase !== 'ban' || state.bans.length !== banLimit) return false;
    state.phase = 'pick';
    return true;
  }

  function target(state) {
    const team = state.turn % 2;
    const index = Math.floor(state.turn / 2);
    return { team, index, role: roles(state.size)[index] };
  }

  function candidates(state, catalog, team, index) {
    const unavailable = new Set([...state.bans, ...state.picks[team], state.retired[team]]);
    return catalog.filter(hero => hero.role === roles(state.size)[index] && !unavailable.has(hero.id));
  }

  function pick(state, catalog, hero) {
    if (state.phase !== 'pick') return false;
    const { team, index } = target(state);
    if (!candidates(state, catalog, team, index).includes(hero)) return false;
    state.picks[team].push(hero.id);
    state.turn++;
    if (state.turn === state.size * 2) state.phase = 'reroll';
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

  function beginExchange(state) {
    if (state.phase !== 'reroll') return false;
    state.phase = 'exchange';
    return true;
  }

  function requestSwap(state, team, from, to) {
    const lineup = state.picks[team];
    if (state.phase !== 'exchange' || state.locked[team] || state.swaps[team] || from === to ||
        !Number.isInteger(from) || !Number.isInteger(to) || !lineup?.[from] || !lineup[to]) return false;
    state.swaps[team] = { from, to };
    return true;
  }

  function settleSwap(state, team, accept) {
    const proposal = state.swaps[team];
    if (state.phase !== 'exchange' || state.locked[team] || !proposal) return false;
    if (accept) {
      const roster = state.picks[team];
      [roster[proposal.from], roster[proposal.to]] = [roster[proposal.to], roster[proposal.from]];
    }
    state.swaps[team] = null;
    return true;
  }

  function lockLineup(state, team) {
    if (state.phase !== 'exchange' || state.locked[team] || state.swaps[team]) return false;
    state.locked[team] = true;
    if (state.locked.every(Boolean)) state.phase = 'final';
    return true;
  }

  function matchCandidates(state, catalog, team, index) {
    if (state.phase !== 'final') return [];
    const role = catalog.find(hero => hero.id === state.picks[team]?.[index])?.role;
    const unavailable = new Set([...state.bans, ...state.picks[team], state.retired[team]]);
    return catalog.filter(hero => hero.role === role && !unavailable.has(hero.id));
  }

  function matchChange(state, catalog, team, index, mode, id) {
    const pool = matchCandidates(state, catalog, team, index);
    const hero = mode === 'random' ? choose(pool) : pool.find(option => option.id === id);
    if (!hero) return false;
    const from = state.picks[team][index];
    state.picks[team][index] = hero.id;
    state.lastChange = { team, index, from, to: hero.id, mode };
    return true;
  }

  function randomTeams(players, size) {
    const shuffled = Object.entries(players);
    if (!shuffled.length || shuffled.length > size * 2) return null;
    for (let index = shuffled.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
    }
    const half = Math.ceil(shuffled.length / 2);
    const teams = [shuffled.slice(0, half), shuffled.slice(half)];
    return {
      members: teams.map(team => Object.fromEntries(team.map(([, name], index) => [index, name]))),
      owners: teams.map(team => Object.fromEntries(team.map(([key], index) => [index, key])))
    };
  }

  return { create, roles, banLimit, choose, ban, start, target, candidates, pick, reroll,
    knownTeam, beginExchange, requestSwap, settleSwap, lockLineup, matchCandidates, matchChange, randomTeams };
})();

if (typeof module !== 'undefined') module.exports = Draft;
