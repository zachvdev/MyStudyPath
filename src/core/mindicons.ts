/* Pictures on the mind map. Opus picks one emoji per map, section and concept (MindData.icons);
   until it has (or if it can't be reached), a small dictionary of common study words gives
   many concepts a picture anyway. Order matters: the first match wins. */
import type { Path } from "./types";

const GUESS: [RegExp, string][] = [
  // life sciences
  [/\b(dna|gene|genes|genome|genetic|chromosom|chromatid|allele|helix|mutation|heredit|inherit)/, "🧬"],
  [/\b(cancer|tumou?r|oncogen|malignan)/, "🎗️"],
  [/\b(checkpoint|stop|halt|arrest|brake)/, "🛑"],
  [/\b(mitosis|meiosis|cytokinesis|division|divide|split|cleav)/, "✂️"],
  [/\b(replicat|copy|copies|duplicat)/, "📑"],
  [/\b(cell|cells|cellular|organelle|nucle)/, "🔬"],
  [/\b(bacteri|virus|microb|pathogen|infect|immun)/, "🦠"],
  [/\b(protein|enzyme|amino)/, "🧩"],
  [/\b(photosynth|plant|leaf|chlorophyll|seed|flower)/, "🌱"],
  [/\b(heart|cardi|circulat)/, "❤️"],
  [/\b(blood|vein|artery)/, "🩸"],
  [/\b(brain|neuro|nerve|memory|cognit|mind)/, "🧠"],
  [/\b(bone|skelet)/, "🦴"],
  [/\b(evolution|natural selection|species|darwin)/, "🐒"],
  [/\b(ecosystem|ecolog|habitat|food (web|chain))/, "🌳"],
  [/\b(growth|grow|develop)/, "🌱"],
  // physical sciences
  [/\b(atom|nucle(us|ar)|electron|proton|neutron|quantum)/, "⚛️"],
  [/\b(molecul|bond|compound)/, "🧪"],
  [/\b(reaction|chemical|catalys|acid|base|ph\b)/, "⚗️"],
  [/\b(energy|electric|current|voltage|power|battery)/, "⚡"],
  [/\b(light|optic|photon|lens|wave)/, "💡"],
  [/\b(heat|thermo|temperature|fire|combust)/, "🔥"],
  [/\b(water|ocean|sea|river|liquid|fluid)/, "💧"],
  [/\b(force|motion|newton|gravity|velocity|accelerat|momentum)/, "🍎"],
  [/\b(magnet)/, "🧲"],
  [/\b(planet|earth|geograph|continent|global)/, "🌍"],
  [/\b(climate|weather|atmospher|carbon)/, "🌡️"],
  [/\b(rock|mineral|geolog|tectonic|earthquake)/, "🪨"],
  [/\b(volcan)/, "🌋"],
  [/\b(star|galax|universe|cosmo|astronom)/, "⭐"],
  [/\b(sun|solar)/, "☀️"],
  [/\b(moon|lunar|orbit)/, "🌙"],
  // maths and computing
  [/\b(equation|algebra|formula|solve)/, "➗"],
  [/\b(graph|function|slope|trend|increase)/, "📈"],
  [/\b(statistic|data|survey|chart|average|mean|median)/, "📊"],
  [/\b(probabilit|chance|random|dice)/, "🎲"],
  [/\b(geometr|angle|triangle|shape|area|volume)/, "📐"],
  [/\b(number|integer|fraction|decimal|count)/, "🔢"],
  [/\b(code|program|software|computer|algorithm)/, "💻"],
  [/\b(network|internet|web)/, "🌐"],
  [/\b(security|encrypt|password|privacy)/, "🔒"],
  // people, history and society
  [/\b(war|battle|conflict|military)/, "⚔️"],
  [/\b(revolution|protest|rights|independence)/, "✊"],
  [/\b(king|queen|empire|monarch|royal|dynasty)/, "👑"],
  [/\b(government|state|senate|parliament|congress|constitution|democra)/, "🏛️"],
  [/\b(law|legal|court|justice|rule)/, "⚖️"],
  [/\b(election|vote|voting|ballot)/, "🗳️"],
  [/\b(money|price|cost|finance|tax|bank|budget)/, "💰"],
  [/\b(market|trade|economy|economic|supply|demand)/, "📦"],
  [/\b(industr|factory|production|manufactur)/, "🏭"],
  [/\b(city|urban|town)/, "🏙️"],
  [/\b(travel|transport|migration|explor)/, "🧭"],
  [/\b(religio|church|faith|belief)/, "🕊️"],
  [/\b(emotion|feeling|happi|love)/, "💗"],
  [/\b(sleep|dream)/, "😴"],
  [/\b(health|medic|disease|drug|treatment)/, "💊"],
  [/\b(food|nutri|diet|digest)/, "🍽️"],
  // language and arts
  [/\b(poem|poetry|verse|rhyme)/, "📜"],
  [/\b(story|novel|narrat|plot|character|literature|book)/, "📖"],
  [/\b(word|vocabular|language|speech|grammar|sentence|verb|noun)/, "💬"],
  [/\b(writ|essay|argument|thesis)/, "✍️"],
  [/\b(music|song|rhythm|melod)/, "🎵"],
  [/\b(art|paint|draw|design|color|colour)/, "🎨"],
  // general ideas
  [/\b(time|timeline|period|era|age|clock)/, "⏳"],
  [/\b(cycle|loop|repeat|phase)/, "🔄"],
  [/\b(signal|communicat|message)/, "📡"],
  [/\b(balance|equilibri|homeosta)/, "⚖️"],
  [/\b(structure|build|architect)/, "🏗️"],
  [/\b(compare|versus|vs\b|differ)/, "🆚"],
  [/\b(cause|effect|result|consequen)/, "➡️"],
  [/\b(key|important|principle|rule)/, "🔑"],
];

export function guessIcon(text: string): string {
  const t = String(text || "").toLowerCase();
  for (const [re, e] of GUESS) if (re.test(t)) return e;
  return "";
}

/* key: "m:<map index>", "s:<section id>" or "c:<concept id>". */
export function mindIcon(p: Path, key: string, text: string): string {
  return (p.mind && p.mind.icons && p.mind.icons[key]) || guessIcon(text);
}
