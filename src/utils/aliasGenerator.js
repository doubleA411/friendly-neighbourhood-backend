const adjectives = [
  'Neon', 'Silent', 'Swift', 'Iron', 'Golden', 'Shadow', 'Calm', 'Daring',
  'Fierce', 'Gentle', 'Mystic', 'Noble', 'Rapid', 'Sage', 'Vivid', 'Bright',
  'Lone', 'Prime', 'Quiet', 'True', 'Warm', 'Bold', 'Keen', 'Stark',
  'Wild', 'Sleek', 'Vast', 'Grim', 'Wise', 'Brave',
];

const nouns = [
  'Fox', 'Wolf', 'Hawk', 'Bear', 'Lynx', 'Crow', 'Kite', 'Stag', 'Crane',
  'Raven', 'Viper', 'Falcon', 'Heron', 'Bison', 'Tiger', 'Panda', 'Otter',
  'Eagle', 'Cobra', 'Drake', 'Moose', 'Finch', 'Dingo', 'Mamba', 'Osprey',
  'Jackal', 'Condor', 'Ferret', 'Badger', 'Weasel',
];

function generateAlias() {
  const adj  = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  return `${adj}${noun}`;
}

module.exports = generateAlias;
