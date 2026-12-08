const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");

const source = readFileSync(join(__dirname, "..", "pi-hole-slim-card.js"), "utf8");

class Element extends EventTarget {
  dataset = {};
  style = { setProperty() {} };
  classes = new Set();
  classList = {
    toggle: (name, enabled) => enabled ? this.classes.add(name) : this.classes.delete(name),
  };
  children = new Map();

  attachShadow() {}

  querySelector(selector) {
    if (!this.children.has(selector)) this.children.set(selector, new Element());
    return this.children.get(selector);
  }

  setAttribute() {}
}

function setup() {
  const opened = [];
  let handler;
  let defineHandler;
  const handlerReady = new Promise((resolve) => { defineHandler = resolve; });
  const registry = new Map();
  runInNewContext(source, {
    URL, CustomEvent, HTMLElement: Element,
    customElements: {
      define: (name, element) => registry.set(name, element),
      get: (name) => registry.get(name),
      whenDefined: () => handlerReady,
    },
    document: {
      createElement: () => ({ firstElementChild: new Element() }),
      body: { querySelector: () => handler },
    },
    window: { open: (url) => opened.push(url) },
  });
  const card = new (registry.get("pi-hole-slim-card"))();
  card._renderStructure = () => {
    if (card._rendered) return;
    card._haCard = new Element();
    card._cardElement = new Element();
    card._titleElement = new Element();
    for (const { key } of card.constructor.getStubConfig().sections) {
      card._createSectionElement({ key, accent: "blue" });
    }
    card._rendered = true;
  };
  return {
    card, opened, handlerReady,
    defineHandler(value) {
      handler = value;
      registry.set("action-handler", Element);
      defineHandler(Element);
    },
  };
}

test("only the affected values update on new HA state; new config redraws their values", () => {
  const { card } = setup();
  const sections = [{ key: "total_queries", entity: "sensor.total", sub_entity: "sensor.footer" }];
  card.setConfig({ sections, status_switch: "switch.pi_hole" });
  const elements = card._tileElements.get("total_queries");
  const states = {
    "sensor.total": { state: "500" },
    "sensor.footer": { state: "10" },
    "switch.pi_hole": { state: "off" },
  };
  card.hass = { states };
  assert.equal(elements.value.textContent, "500");
  assert.equal(elements.footerText.textContent, "10");
  assert.ok(card._cardElement.classes.has("card--status-dimmed"));

  const formatted = [];
  const formatNumber = card._formatNumber.bind(card);
  card._formatNumber = (value, options) => {
    formatted.push(value);
    return formatNumber(value, options);
  };
  card.hass = { states: { ...states, "sensor.unrelated": { state: "123" } } };
  assert.deepEqual(formatted, []);
  card.hass = { states: { ...states, "sensor.footer": { state: "11" }, "switch.pi_hole": { state: "on" } } };
  assert.deepEqual(formatted, [11]);
  assert.equal(elements.footerText.textContent, "11");
  assert.ok(!card._cardElement.classes.has("card--status-dimmed"));
  card.setConfig({ sections: [{ ...sections[0], unit: "queries" }] });
  assert.equal(elements.value.textContent, "500 queries");
});

test("long-press URLs require a valid HTTP(S) destination", () => {
  const { card } = setup();
  for (const [base, url, expected] of [
    ["", "/queries", ""],
    ["pi.hole/admin", "/queries", ""],
    ["http://pi.hole/admin?old=1#top", "/queries?type=blocked", "http://pi.hole/admin/queries?type=blocked"],
    ["https://pi.hole/admin", "", "https://pi.hole/admin"],
    ["", "https://pi.hole/admin/queries", "https://pi.hole/admin/queries"],
    ["https://pi.hole/admin", "ftp://pi.hole/admin", ""],
    ["https://pi.hole/admin", "blob:https://pi.hole/id", ""],
    ["https://pi.hole/admin", "//other.example/path", ""],
  ]) {
    card.setConfig({ pi_hole_url: base, sections: [{ key: "total_queries", entity: "sensor.total", url }] });
    assert.equal(card._tileElements.get("total_queries").mainButton.dataset.holdUrl, expected);
  }
});

test("tap works before HA loads its handler, and keyboard activation stays a tap after hold", async () => {
  const { card, opened, handlerReady, defineHandler } = setup();
  card.isConnected = true;
  card.setConfig({
    pi_hole_url: "http://pi.hole/admin",
    sections: [{ key: "total_queries", entity: "sensor.total", sub_entity: "sensor.footer" }],
  });
  const { mainButton, footerButton } = card._tileElements.get("total_queries");
  const details = [];
  card.addEventListener("hass-more-info", (event) => details.push(event.detail.entityId));
  mainButton.dispatchEvent(new CustomEvent("click", { detail: 1 }));
  assert.deepEqual(details, ["sensor.total"]);

  const hold = () => new CustomEvent("action", { detail: { action: "hold" } });
  const bound = new Map();
  const gotKeydown = () => assert.fail("HA's pointer handler received keyboard activation");
  defineHandler({
    bind(button, options) {
      bound.set(button, options.hasHold);
      button.addEventListener("keydown", gotKeydown);
      button.addEventListener("click", () => button.dispatchEvent(hold()));
    },
  });
  await handlerReady;
  assert.equal(bound.get(footerButton), true);
  footerButton.dispatchEvent(hold());
  assert.deepEqual(opened, ["http://pi.hole/admin/queries"]);
  const keydown = Object.assign(new Event("keydown", { cancelable: true }), { key: "Enter" });
  footerButton.dispatchEvent(keydown);
  assert.equal(keydown.defaultPrevented, false);
  footerButton.dispatchEvent(new CustomEvent("click", { detail: 0 }));
  assert.deepEqual(details, ["sensor.total", "sensor.footer"]);
  assert.equal(opened.length, 1);
  mainButton.dispatchEvent(new CustomEvent("action", { detail: { action: "tap" } }));
  assert.equal(details.at(-1), "sensor.total");

  card.setConfig({ sections: [{ key: "total_queries", entity: "sensor.total" }] });
  assert.equal(bound.get(footerButton), false);
  footerButton.dispatchEvent(hold());
  assert.equal(opened.length, 1);
});
