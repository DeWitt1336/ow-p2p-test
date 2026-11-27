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
      retired: [null, null], turn: 0, pickMode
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

  return { create, roles, banLimit, choose, ban, start, target, candidates, pick, reroll, knownTeam };
})();

if (typeof module !== 'undefined') module.exports = Draft;
