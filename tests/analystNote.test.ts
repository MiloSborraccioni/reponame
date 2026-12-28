import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnalystNote, type Note } from "../src/analystNote.tsx";

const base: Note = {
  context: "ABC · 2025",
  title: "Sintesi",
  positives: [],
  risks: [],
  watch: "Controllo prioritario",
};

test("la vista compatta conserva conclusione, limiti e verifica anche a sezioni chiuse", () => {
  const html = renderToStaticMarkup(
    createElement(AnalystNote, {
      ...base,
      summary: "Risultato misurato",
      limit: "Dato parziale",
      positives: ["A", "B"],
      risks: ["C"],
      checks: { growth: "Controllo utili", tactical: "Controllo volumi" },
    }),
  );
  const visible = html.replace(/<details.*?<\/details>/gs, "");
  assert.match(
    visible,
    /Sintesi.*Risultato misurato.*Dato parziale.*Controllo prioritario/,
  );
  assert.equal(html.match(/<details class="an-fold"><summary>/g)?.length, 2);
  assert.match(html, /Punti di forza \(2\).*Punti di attenzione \(1\)/);
  assert.match(html, /<h4>Punti di attenzione<\/h4><ul><li>C<\/li>/);
  assert.match(
    html,
    /<dt>Growth<\/dt><dd>Controllo utili.*<dt>Tattica<\/dt><dd>Controllo volumi/,
  );
});

test("nessun comando vuoto e nessuna colonna senza dati", () => {
  assert.doesNotMatch(
    renderToStaticMarkup(createElement(AnalystNote, base)),
    /details|<ul|<dl/,
  );
  const risks = renderToStaticMarkup(
    createElement(AnalystNote, { ...base, risks: ["Rischio"] }),
  );
  assert.doesNotMatch(risks, /Punti di forza|strategia/);
  assert.match(risks, /Punti di attenzione \(1\)/);
});
