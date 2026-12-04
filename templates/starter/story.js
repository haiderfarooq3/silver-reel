// A starter silver-reel piece: three shots, one per voice line. Replace the script, re-run voice, then build your scenes.
// Each scenes.<line id> builds a fresh set for that line. S.at('word') gives the local time of a spoken word.
const { scenes, split, THREE, core } = REEL;
const { mesh, geo, toon } = core;

scenes.open = (S) => { // "Spring, 1910. A small town by the sea."
  S.card({ kicker: 'Spring, 1910', title: 'A Town by the Sea', sub: 'A newsreel made in code' });
};

scenes.news = (S) => { // "A man in a bowler hat walks down to the harbour."
  S.sky({ palette: 'day', shadowSize: 10 });
  S.ground('road');
  S.prop('house', { at: [-3.5, 0, -5], face: 15 });
  S.prop('house', { at: [3.2, 0, -6], face: -10 });
  S.prop('lamp', { at: [1.2, 0, -1.2] });
  S.scatter((R) => S.tree('round', { scale: R.r(1, 1.6), seed: R.i(0, 99) }), { count: 12, area: [-30, 30, -40, -12] });
  const man = S.human({ outfit: 'suit', hat: 'bowler', mustache: 'brown', at: [-3, 0, 0.5], face: 90 });
  man.act('walk').move({ from: [-3, 0, 0.5], to: [2, 0, 0.8] });
  S.cam.move({ from: { pos: [0.5, 1.5, 6], look: [0, 1.1, 0] }, to: { pos: [0.2, 1.4, 4.6], look: [0.3, 1.1, 0] } }).shake(0.006);
  S.callout('1910', { at: 'bowler', y: 0.2 });
};

scenes.paper = (S) => { // "By morning, the whole town is talking."
  S.paper({ masthead: 'THE HARBOUR HERALD', date: 'SATURDAY, APRIL 2, 1910', head: 'STRANGER IN A BOWLER HAT', deck: 'Whole town talking' });
};
