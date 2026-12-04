// Injects a 42-concept "Cell Division" map (6 sections) into the first path, with keywords,
// pictures, links and evidence for 30 concepts at mixed levels. Returns the path id.
// Usage: page.evaluate(open(...).read() + "; seedBigMap(withIcons)")
function seedBigMap(withIcons, withParents) {
  const M = window.__msp, p = M.app().paths[0], now = Date.now();
  const S = [
    ["s1", "The Genome (6.1)", "📚", [["Genome", "🧬", ["all cell DNA", "circular in bacteria", "linear molecules"]], ["Chromosome", "🧶", ["DNA + proteins", "46 in humans"]], ["Genes and locus", "📍", ["code proteins", "nucleotide segments", "locus = location"]], ["Diploid and haploid", "👯", ["two sets (2n)", "one set (n)", "somatic cells", "23 chromosomes"]], ["Gametes", "🥚", ["sex cells", "haploid", "sperm and egg"]], ["Homologous chromosomes", "🧦", ["matched pairs", "same locus", "one per parent", "different alleles"]], ["Karyotype", "🖼️", ["chromosome photo", "sorted by size"]]]],
    ["s2", "Interphase (6.2)", "⏳", [["Cell cycle", "🔄", ["growth + division", "two daughter cells", "interphase + M phase"]], ["G1 phase", "🌱", ["cell grows", "organelles made"]], ["S phase", "📑", ["DNA copied", "chromatids form"]], ["G2 phase", "🔋", ["energy stored", "proteins for mitosis"]], ["Sister chromatids and centromere", "👭", ["identical copies", "joined at centromere", "split in anaphase"]], ["Centrioles and centrosome", "🎯", ["centriole pair", "makes microtubules", "absent in plants"]], ["Histones", "🧵", ["spools for DNA", "nucleosomes"]]]],
    ["s3", "Mitosis and Cytokinesis (6.2)", "✂️", [["Mitosis", "✂️", ["nuclear division", "5 stages", "identical diploid cells"]], ["Prophase", "🌀", ["first phase", "chromosomes condense", "envelope breaks"]], ["Metaphase plate", "📏", ["equatorial plane", "midway between poles"]], ["Anaphase", "↔️", ["centromeres split", "chromatids separate", "cell elongates"]], ["Telophase", "🏁", ["nuclei re-form", "chromosomes relax"]], ["Cytokinesis", "🔪", ["splits cytoplasm", "animal: furrow", "plant: cell plate"]], ["Cleavage furrow", "🪢", ["actin ring", "pinches inward", "animal cells"]], ["Mitosis versus meiosis", "🆚", ["mitosis: identical", "meiosis: gametes", "no diversity"]]]],
    ["s4", "G0 and Cell Cycle Control (6.2)", "🛑", [["G0 phase", "😴", ["quiescent", "resting state", "exits cycle", "nerve, heart cells"]], ["Length of the cell cycle", "⏱️", ["variable", "embryo: hours", "epithelial: 2-4 days"]], ["Cell cycle checkpoints", "🚦", ["stop points", "three internal", "check conditions"]], ["G1 checkpoint", "🚧", ["size, nutrients", "DNA damage?"]], ["G2 checkpoint", "🛂", ["before M phase", "DNA fully copied", "DNA undamaged"]], ["M checkpoint", "🧷", ["spindle checkpoint", "end of metaphase", "kinetochore attachment"]], ["Cyclins and CDKs", "🔑", ["regulator proteins", "rise and fall", "activate CDKs"]]]],
    ["s5", "Cancer and the Cell Cycle (6.3)", "🎗️", [["Cancer as uncontrolled division", "🎗️", ["uncontrolled division", "oncogenes", "mutated p53"]], ["Proto-oncogenes", "🚗", ["normal genes", "positive regulators", "oncogenic when mutated"]], ["Oncogenes", "💥", ["mutated proto-oncogenes", "speeds cycle", "Cdk too early"]], ["Tumor suppressor genes", "🛡️", ["negative regulators", "halt cycle", "prevent cancer"]], ["p53", "👮", ["guardian of the genome", "apoptosis"]], ["Rb protein", "🧱", ["binds E2F", "blocks G1 → S"]]]],
    ["s6", "Prokaryotic Cell Division (6.4)", "🦠", [["Binary fission", "🦠", ["prokaryotes", "fast, simple", "no mitosis"]], ["Prokaryotic chromosome", "⭕", ["single circle", "nucleoid region"]], ["FtsZ protein", "💍", ["ring at middle", "like tubulin"]], ["Septum", "🧱", ["new dividing wall"]], ["Plasmids", "🧩", ["extra DNA rings", "antibiotic resistance"]], ["Chromatin", "🧶", ["loose DNA + histones", "condenses for mitosis"]], ["Nucleoid", "🔵", ["no membrane", "DNA region"]]]],
  ];
  const sections = [], concepts = [], keywords = {}, icons = { "m:0": "🧬" };
  let n = 0;
  for (const [sid, name, sico, cs] of S) {
    sections.push({ id: sid, name, goal: "" }); icons["s:" + sid] = sico;
    for (const [cname, cico, kws] of cs) {
      const id = "c" + (++n);
      concepts.push({ id, name: cname, section: sid, explain: cname + " explained.", facts: kws.map((k) => k + "."), importance: 2, tested: true, prereqs: [] });
      keywords[id] = kws; icons["c:" + id] = cico;
    }
  }
  const L = [[15, 8, "part-of", "part of"], [23, 8, "contrasts", "exits"], [26, 9, "regulates", "checks"], [27, 11, "regulates", "checks"], [28, 17, "regulates", "checks"], [29, 25, "regulates", "drive"],
    [32, 30, "causes", "causes"], [33, 30, "regulates", "prevents"], [10, 12, "causes", "makes"], [18, 12, "leads-to", "splits"], [36, 15, "contrasts", "simpler than"], [37, 2, "contrasts", "unlike"],
    [5, 22, "example-of", "made by meiosis"], [41, 14, "part-of", "wraps"], [24, 8, "part-of", "times"], [16, 19, "sequence", "…then"]];
  const links = L.map(([a, b, type], i) => ({ from: "c" + a, to: "c" + b, type, text: "Link " + i }));
  const parents = { c2: "c1", c3: "c2", c5: "c4", c6: "c2", c7: "c2", c9: "c8", c10: "c8", c11: "c8", c12: "c10", c16: "c15", c17: "c15", c18: "c15", c19: "c15", c21: "c20",
    c26: "c25", c27: "c25", c28: "c25", c32: "c31", c34: "c33", c35: "c33", c38: "c36", c39: "c36" };
  p.map = { ...p.map, sections, concepts, links };
  p.mind = { maps: [{ title: "Cell Division", concepts: concepts.map((c) => c.id) }], keywords, linkLabels: L.map((x) => x[3]), icons: withIcons ? icons : undefined, parents: withParents === false ? undefined : parents, v: withParents === false ? 1 : 3, at: now };
  p.log = []; p.meta = {};
  concepts.forEach((c, i) => {
    if (i % 7 === 6 || i > 39) return;                            // a few not met yet
    const lvl = i % 4;                                              // 0 solid, 1 learning, 2 learning, 3 shaky
    p.log.push({ t: now - 3600e3, c: [c.id], o: lvl === 3 ? 0.15 : 0.92, w: 2, k: "quiz" });
    p.log.push({ t: now - 1800e3, c: [c.id], o: lvl === 3 ? 0.2 : 0.95, w: 2, k: "quiz" });
    p.meta[c.id] = { taught: true, ...(lvl === 0 ? { tested: { ok: true, at: now } } : {}) };
  });
  p.mindSeen = { c: concepts.slice(0, 20).map((c) => c.id), k: concepts.slice(0, 14).map((c) => c.id) };
  M.update();
  return p.id;
}
