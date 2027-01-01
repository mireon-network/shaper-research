"use strict";

const $ = (selector) => document.querySelector(selector);
const number = (value) => value.toLocaleString("ru-RU", { maximumFractionDigits: 1, useGrouping: "min2" });
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const SLOWEST = 1500;
const lanes = [...document.querySelectorAll(".lane")];

const play = $("#play");
play.hidden = false;
play.addEventListener("click", () => {
  if (play.ariaDisabled === "true") return;
  play.ariaDisabled = "true";
  const start = performance.now();
  const frame = (now) => {
    const elapsed = Math.max(0, now - start);
    let running = false;
    for (const lane of lanes) {
      const total = Number(lane.dataset.ms);
      const done = elapsed >= total;
      running ||= !done;
      const shown = done ? total : reduced.matches ? 0 : elapsed;
      lane.style.setProperty("--w", `${(shown / SLOWEST) * 100}%`);
      lane.classList.toggle("waiting", !done);
      const output = lane.querySelector("output");
      const text = done ? `${total} мс` : "ждём…";
      if (output.textContent !== text) output.textContent = text;
    }
    if (running) requestAnimationFrame(frame);
    else {
      play.ariaDisabled = "false";
      play.textContent = "Ещё раз";
    }
  };
  requestAnimationFrame(frame);
});

const load = (from, count) => Array.from({ length: count }, (_, i) => ["load", from + i * 10]);
const QUEUES = {
  current: {
    belt: [...load(0, 10), ["voice", 102]],
    rejected: ["web", "первый пакет страницы"],
  },
  b2: {
    belt: [["web", 0], ...load(10, 9), ...Array.from({ length: 10 }, (_, i) => ["web", 100 + i * 10])],
    rejected: ["voice", "пакет звонка"],
    text: "Страница проходит вперёд своей загрузки, и для неё очередь удлинена до 200 мс. Страницы открываются быстро. Но если новых соединений много, они занимают и вторую половину, и звонку с остальным UDP места не остаётся.",
  },
  k: {
    belt: [["web", 0], ...load(10, 9), ["voice", 102]],
    rejected: ["web", "часть первых пакетов страниц"],
    text: "Страница по-прежнему проходит вперёд, но предел для крупных пакетов снова 100 мс. Звонок и UDP сохраняют место. Плата: когда очередь полна, часть первых пакетов страниц отбрасывается, как и сейчас.",
  },
};
QUEUES.current.text = $("#queue-text").textContent;

function drawQueue(mode) {
  const { belt, rejected, text } = QUEUES[mode];
  $("#belt").replaceChildren(
    ...belt.map(([kind, at]) => {
      const packet = element("span", undefined, `packet ${kind}`);
      packet.style.setProperty("--at", at);
      return packet;
    }),
  );
  $("#rejected-packet").className = `packet ${rejected[0]}`;
  $("#rejected-text").textContent = rejected[1];
  $("#queue-text").textContent = text;
}
for (const id of ["#queue-switch", "#queue", "#queue-legend"]) $(id).hidden = false;
$("#queue-switch").addEventListener("change", (event) => drawQueue(event.target.value));
drawQueue($("#queue-switch input:checked").value);

const { programs, scenarios } = window.MEASUREMENTS;
const METRICS = [
  ["ttfb", "Первый байт страницы, p95"],
  ["page", "Страница целиком, p95"],
  ["call", "RTT звонка, p95"],
];

function chart(scenario, [key, title]) {
  const values = scenario[key];
  const target = scenario.target[key];
  const top = Math.max(...values, target ?? 0);
  const table = element("table", undefined, "bars");
  table.append(element("caption", `${title}, мс`));
  const body = table.createTBody();
  programs.forEach((program, i) => {
    const row = body.insertRow();
    const name = element("th", program);
    name.scope = "row";
    const bar = element("span", undefined, `bar p${i}`);
    bar.style.setProperty("--w", `${(values[i] / top) * 100}%`);
    const plot = element("td");
    plot.append(bar);
    if (target) {
      const line = element("span", undefined, "target");
      line.style.setProperty("--w", `${(target / top) * 100}%`);
      plot.append(line);
    }
    row.append(name, plot, element("td", number(values[i])));
  });
  const box = element("div");
  box.append(table);
  if (target) box.append(element("p", `Черта — цель, ${number(target)} мс`, "conditions"));
  if (key === "call" && scenario.loss.some(Boolean)) {
    const lost = programs.map((program, i) => `${program} ${number(scenario.loss[i])}%`).join(", ");
    box.append(element("p", `Потери звонка, худший повтор: ${lost}`, "alarm"));
  }
  return box;
}

function drawScenario(id) {
  const scenario = scenarios.find((item) => item.id === id);
  const each = (values) => programs.map((program, i) => `${program} ${values[i]}`).join(", ");
  $("#charts").replaceChildren(...METRICS.map((metric) => chart(scenario, metric)));
  $("#scenario-note").textContent = scenario.note;
  const failed = scenario.failed.some(Boolean) ? ` Не открылись: ${each(scenario.failed)}.` : "";
  $("#scenario-conditions").textContent =
    `${scenario.conditions}. Ждали первый байт дольше 0,5 с, из ${scenario.pages} страниц: ${each(scenario.slow)}.${failed} ` +
    "У каждого графика своя шкала от нуля.";
}

const scenarioSwitch = $("#scenario-switch");
for (const { id, name } of scenarios) {
  const label = element("label");
  const input = element("input");
  Object.assign(input, { type: "radio", name: "scenario", value: id, checked: id === "reality-20" });
  label.append(input, element("span", name));
  scenarioSwitch.append(label);
}
scenarioSwitch.hidden = false;
scenarioSwitch.addEventListener("change", (event) => drawScenario(event.target.value));
drawScenario("reality-20");

const COLUMNS = [
  ["Первый байт p95, мс", "ttfb"],
  ["Страница p95, мс", "page"],
  ["RTT звонка p95, мс", "call"],
  ["Потери звонка, %", "loss"],
  ["Дольше 0,5 с", "slow"],
  ["Не открылись", "failed"],
];
const table = $("#numbers");
const head = table.createTHead().insertRow();
for (const title of ["Сценарий", "Программа", ...COLUMNS.map(([name]) => name), "Страниц"]) {
  const cell = element("th", title);
  cell.scope = "col";
  head.append(cell);
}
const rows = table.createTBody();
for (const scenario of scenarios) {
  programs.forEach((program, i) => {
    const row = rows.insertRow();
    const name = element("th", scenario.name);
    name.scope = "row";
    row.append(name, element("td", program));
    for (const [, key] of COLUMNS) row.append(element("td", number(scenario[key][i])));
    row.append(element("td", scenario.pages));
  });
}
$("#all-numbers").hidden = false;
