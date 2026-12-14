"use strict";

const byId = id => document.getElementById(id);
const draftKey = "dhruv-portfolio-editor-v1";
const preview = byId("preview");
const pane = byId("form");
const dialog = byId("publishDialog");
let cv;
let published;
let base;
let tab = "profile";
let activeSection = null;
let phone = false;
let changedElsewhere = false;

function node(tag, text = "", cls = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function button(title, handler, cls = "") {
  const el = node("button", title, cls);
  el.type = "button";
  el.addEventListener("click", handler);
  return el;
}

function announce(text) {
  byId("notice").textContent = text;
  byId("notice").hidden = !text;
}

function persist() {
  if (changedElsewhere) {
    byId("status").textContent = "Draft only in this tab";
    return;
  }
  try {
    localStorage.setItem(draftKey, JSON.stringify({ base, cv }));
    byId("status").textContent = "Draft saved in this browser";
  } catch {
    byId("status").textContent = "Draft only in this tab";
    announce("Browser storage is unavailable. Download your update before closing the tab.");
  }
}

function positionFrame() {
  const doc = preview.contentDocument;
  if (!doc?.getElementById("cv")) return;
  const stage = byId("paper").parentElement;
  const width = phone ? 390 : 990;
  const scale = Math.min(1, (stage.clientWidth - 32) / width);
  if (scale <= 0) return;
  preview.style.width = width + "px";
  const height = Math.ceil(doc.getElementById("cv").getBoundingClientRect().height) + 1;
  preview.style.height = height + "px";
  preview.style.transform = "scale(" + scale + ")";
  byId("paper").style.width = Math.ceil(width * scale) + "px";
  byId("paper").style.height = Math.ceil(height * scale) + "px";
}

function updatePreview() {
  if (!cv || !preview.contentDocument?.getElementById("cv")) return;
  renderCV(preview.contentDocument, cv);
  positionFrame();
}

function change(rebuild = false) {
  persist();
  updatePreview();
  if (rebuild) showPanel();
}

function field(label, obj, key, options = {}) {
  const wrap = node("label", "", "field");
  wrap.append(node("span", label));
  let input;
  if (options.choices) {
    input = node("select");
    for (const [value, title] of Object.entries(options.choices)) input.add(new Option(title, value));
  } else {
    input = node(options.area ? "textarea" : "input");
    if (options.area) input.rows = options.area;
    else input.type = options.type || "text";
    if (options.hint) input.placeholder = options.hint;
    if (options.url) input.inputMode = "url";
  }
  input.value = obj[key] || "";
  wrap.append(input);
  const error = node("small", "", "invalid");
  if (options.url) wrap.append(error);
  input.addEventListener(options.choices ? "change" : "input", () => {
    obj[key] = input.value;
    if (options.url) {
      const invalid = input.value.trim() && !safeLink(input.value);
      error.textContent = invalid ? "Enter a web address or mailto link." : "";
      input.setAttribute("aria-invalid", String(!!invalid));
    }
    change(!!options.rebuild);
    if (options.onChange) options.onChange();
  });
  return wrap;
}

function toggle(text, obj, key) {
  const wrap = node("label", "", "toggle");
  const input = node("input");
  input.type = "checkbox";
  input.checked = !!obj[key];
  input.onchange = () => {
    obj[key] = input.checked;
    change(true);
  };
  wrap.append(input, node("span", text));
  return wrap;
}

function move(array, a, b) {
  [array[a], array[b]] = [array[b], array[a]];
  change(true);
}

function actions(array, item, label, group = array) {
  const bar = node("div", "", "actions");
  const index = array.indexOf(item);
  const position = group.indexOf(item);
  for (const [step, name] of [[-1, "Up"], [1, "Down"]]) {
    const sibling = group[position + step];
    const control = button(name, () => move(array, index, array.indexOf(sibling)), "quiet");
    control.disabled = !sibling;
    control.setAttribute("aria-label", "Move " + label + " " + name.toLowerCase());
    bar.append(control);
  }
  const remove = button("Remove", () => {
    if (!confirm("Remove " + label + " from this draft?")) return;
    array.splice(index, 1);
    if (activeSection === item) activeSection = null;
    change(true);
  }, "quiet danger");
  remove.setAttribute("aria-label", "Remove " + label);
  bar.append(remove);
  return bar;
}

function addAndFocus(list, item) {
  list.push(item);
  change(true);
  const blocks = pane.querySelectorAll(".entry-box");
  blocks[blocks.length - 1]?.querySelector("input,textarea")?.focus();
}

function profilePanel() {
  pane.append(node("h2", "Personal details"), field("Full name", cv, "name"),
    field("Headline", cv, "headline", { area: 2 }));
  const photo = node("div", "", "photo");
  const settings = node("a", "Change photo on GitHub");
  settings.href = "https://github.com/settings/profile";
  settings.target = "_blank";
  settings.rel = "noopener";
  photo.append(toggle("Show my GitHub photo", cv, "photo"), settings);
  pane.append(photo, node("h2", "Profile links"));
  for (const [i, link] of cv.links.entries()) {
    const box = node("div", "", "entry-box");
    box.append(field("Link name", link, "title"), field("Web address", link, "url", { url: true }),
      actions(cv.links, link, "profile link " + (i + 1)));
    pane.append(box);
  }
  pane.append(button("Add link", () => addAndFocus(cv.links, { title: "", url: "" }), "add"));
}

function sectionsPanel() {
  if (activeSection) {
    sectionPanel(activeSection);
    return;
  }
  pane.append(node("h2", "CV sections"));
  const split = cv.design.layout === "split";
  const groups = split ? [["main", "Main column"], ["side", "Side column"]] : [["all", "Reading order"]];
  for (const [key, label] of groups) {
    pane.append(node("h3", label));
    const group = split ? cv.sections.filter(section => section.column === key) : cv.sections;
    if (!group.length) pane.append(node("p", "Choose this column in any section’s settings.", "hint"));
    for (const section of group) {
      const row = node("div", "", "section-row");
      const title = section.title || "Untitled section";
      const open = button(title, () => {
        activeSection = section;
        showPanel(true);
      }, "open-section");
      const count = section.items.length;
      open.append(node("span", section.hidden ? "Hidden" : count + (count === 1 ? " entry" : " entries")));
      row.append(open, actions(cv.sections, section, title, group));
      pane.append(row);
    }
  }
  pane.append(button("Add section", () => {
    activeSection = { title: "", style: "entries", column: "main", items: [{}] };
    cv.sections.push(activeSection);
    change(true);
    pane.scrollTop = 0;
    pane.querySelector("input")?.focus();
  }, "add"));
}

function sectionPanel(section) {
  pane.append(button("All sections", () => {
    activeSection = null;
    showPanel(true);
  }, "quiet back"));
  pane.append(field("Section heading", section, "title", { hint: "Experience, publications, certifications…" }));
  const choices = node("div", "", "pair");
  choices.append(field("Display", section, "style", { choices: { entries: "Detailed", compact: "Compact", bullets: "Bullet list" } }));
  if (cv.design.layout === "split") {
    choices.append(field("Column", section, "column", { choices: { main: "Main", side: "Side" } }));
  }
  pane.append(choices, toggle("Hide this section", section, "hidden"));
  if (section.hidden) pane.append(node("p", "Hidden entries stay in your local draft and are left out of the public file.", "hint"));
  pane.append(node("h2", "Entries"));
  for (const [i, item] of section.items.entries()) {
    const box = node("div", "", "entry-box");
    box.append(field("Title", item, "title", { hint: "Optional" }),
      field("Date or subtitle", item, "date", { hint: "Optional" }),
      field("Description", item, "text", { area: 4 }));
    const details = node("details");
    details.open = !!item.url;
    details.append(node("summary", "Entry link"),
      field("Link name", item, "link"), field("Web address", item, "url", { url: true }));
    box.append(details, actions(section.items, item, "entry " + (i + 1)));
    pane.append(box);
  }
  pane.append(button("Add entry", () => addAndFocus(section.items, {}), "add"));
}

function contrastRatio(one, two) {
  function luminance(color) {
    const [r, g, b] = color.slice(1).match(/../g).map(hex => {
      const component = parseInt(hex, 16) / 255;
      return component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const a = luminance(one);
  const b = luminance(two);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

function designPanel() {
  const d = cv.design;
  pane.append(node("h2", "Theme"));
  const grid = node("div", "", "themes");
  for (const [key, palette] of Object.entries(themes)) {
    const choice = button("", () => {
      d.theme = key;
      d.accent = palette.accent;
      change(true);
    }, "swatch");
    choice.setAttribute("aria-pressed", String(d.theme === key));
    const sample = node("span", "Aa", "sample");
    sample.style.backgroundColor = palette.page;
    sample.style.color = palette.accent;
    sample.style.borderColor = palette.line;
    choice.append(sample, node("span", palette.name));
    grid.append(choice);
  }
  const warning = node("p", "", "invalid");
  const checkContrast = () => {
    warning.textContent = contrastRatio(d.accent, themes[d.theme].page) < 4.5
      ? "Low contrast. Try a colour that stands out more against the page." : "";
  };
  checkContrast();
  pane.append(grid, field("Accent colour", d, "accent", { type: "color", onChange: checkContrast }), warning,
    node("h2", "Typography & layout"),
    field("Font style", d, "font", { choices: { serif: "Classic serif", modern: "Modern sans", book: "Book", mono: "Monospace headings" } }),
    field("Layout", d, "layout", { choices: { split: "Two columns", single: "One column" } }),
    field("Text size", d, "size", { choices: { small: "Small", regular: "Regular", large: "Large" } }),
    field("Spacing", d, "spacing", { choices: { tight: "Compact", regular: "Regular", airy: "Spacious" } }),
    field("Photo shape", d, "shape", { choices: { square: "Rounded square", circle: "Circle" } }));
}

function showPanel(top = false) {
  const scrollTop = top ? 0 : pane.scrollTop;
  for (const btn of document.querySelectorAll("[data-tab]")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.tab === tab));
  }
  pane.replaceChildren();
  if (tab === "profile") profilePanel();
  if (tab === "sections") sectionsPanel();
  if (tab === "design") designPanel();
  pane.scrollTop = scrollTop;
}

function tidyDates(data) {
  for (const section of data.sections) {
    for (const item of section.items) {
      if (item.date) item.date = item.date.replace(/\s*·\s*$/, "").trim();
    }
  }
  return data;
}

function publicCopy() {
  return tidyDates(structuredClone({ ...cv, sections: cv.sections.filter(section => !section.hidden) }));
}

function validateLinks(data) {
  if (!data.name.trim()) return "Enter your name in Profile before publishing.";
  const links = [...data.links, ...data.sections.flatMap(section => section.items)];
  for (const link of links) {
    if (link.url?.trim() && !safeLink(link.url)) return "Check the link for " + (link.title || link.url) + ".";
  }
  for (const section of data.sections) {
    if (!section.title.trim()) return "Give each visible section a heading before publishing.";
    if (!section.items.some(item => [item.title, item.text, item.date, item.url].some(text => text?.trim()))) {
      return "Add an entry to “" + section.title + "” or hide it before publishing.";
    }
  }
  return "";
}

function setDraft(data) {
  cv = data;
  activeSection = null;
  changedElsewhere = false;
  base = JSON.stringify(published);
  announce("");
  change(true);
}

async function checkLive() {
  const result = byId("checkResult");
  result.textContent = "Checking…";
  try {
    published = await readPublishedCV("../cv.json");
    const latest = JSON.stringify(published);
    if (latest === JSON.stringify(publicCopy())) {
      base = latest;
      persist();
      result.textContent = "The live CV matches your draft.";
      byId("conflict").hidden = true;
    } else if (latest !== base) {
      result.textContent = "The live CV has other changes. Review it before publishing.";
    } else {
      result.textContent = "Your update is not live yet. Check again after GitHub finishes deploying.";
    }
  } catch {
    result.textContent = "Could not reach the live CV. Try again later.";
  }
}

byId("publish").onclick = async () => {
  const error = validateLinks(publicCopy());
  if (error) {
    announce(error);
    return;
  }
  announce("");
  const warning = byId("conflict");
  byId("checkResult").textContent = "";
  warning.hidden = true;
  byId("manual").hidden = true;
  byId("copyStatus").textContent = "";
  byId("prepared").value = "";
  dialog.showModal();
  try {
    published = await readPublishedCV("../cv.json");
    const latest = JSON.stringify(published);
    if (latest !== base && latest !== JSON.stringify(publicCopy())) {
      warning.textContent = "The public CV changed since this draft began. Check the live version before replacing it.";
      warning.hidden = false;
    }
  } catch {
    warning.textContent = "The live version could not be checked. You can still download a copy.";
    warning.hidden = false;
  }
};

function prepareUpdate() {
  return JSON.stringify(publicCopy(), null, 2) + "\n";
}

byId("copy").onclick = async () => {
  const text = prepareUpdate();
  const status = byId("copyStatus");
  byId("manual").hidden = true;
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Copied. Open GitHub below.";
  } catch {
    const selection = byId("prepared");
    selection.value = text;
    byId("manual").hidden = false;
    selection.focus();
    selection.select();
    status.textContent = "Copy the selection below.";
  }
};

byId("download").onclick = () => {
  const file = new Blob([prepareUpdate()], { type: "application/json" });
  const link = node("a");
  link.href = URL.createObjectURL(file);
  link.download = "cv.json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  byId("checkResult").textContent = "Backup prepared.";
};

byId("close").onclick = () => dialog.close();
byId("check").onclick = checkLive;
byId("printDraft").onclick = () => preview.contentWindow.print();
byId("switchView").onclick = () => {
  const visible = document.body.classList.toggle("show-preview");
  byId("switchView").textContent = visible ? "Edit" : "Preview";
  positionFrame();
};
for (const id of ["desktop", "phone"]) {
  byId(id).onclick = () => {
    phone = id === "phone";
    byId("desktop").setAttribute("aria-pressed", String(!phone));
    byId("phone").setAttribute("aria-pressed", String(phone));
    positionFrame();
  };
}
byId("tabs").onclick = event => {
  const target = event.target.closest("[data-tab]");
  if (!target || !cv) return;
  tab = target.dataset.tab;
  if (tab === "sections") activeSection = null;
  showPanel(true);
};

byId("restore").onclick = async () => {
  if (!confirm("Replace this browser’s draft, including hidden sections, with the current public CV?")) return;
  try {
    published = await readPublishedCV("../cv.json");
    setDraft(structuredClone(published));
  } catch {
    announce("Could not load the live CV. Your draft is still here.");
  }
};
byId("import").onclick = () => byId("file").click();
byId("file").onchange = async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const data = validateCV(JSON.parse(await file.text()));
    if (confirm("Replace this browser’s draft with the selected backup?")) setDraft(data);
  } catch {
    announce("This backup could not be read. Choose a cv.json file from this editor.");
  }
};
window.addEventListener("storage", event => {
  if (event.key !== draftKey || !cv) return;
  changedElsewhere = true;
  announce("Another tab changed this draft. Reload to use its changes before continuing.");
});
preview.addEventListener("load", updatePreview);
new ResizeObserver(positionFrame).observe(byId("paper").parentElement);

async function start() {
  try {
    published = await readPublishedCV("../cv.json");
  } catch {
    pane.replaceChildren(node("p", "Could not open the published CV."), button("Try again", start));
    byId("status").textContent = "Connection failed";
    return;
  }
  base = JSON.stringify(published);
  cv = structuredClone(published);
  byId("status").textContent = "Loaded from live CV";
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey));
    if (draft) {
      const saved = tidyDates(validateCV(draft.cv));
      if (JSON.stringify(saved) !== draft.base) {
        cv = saved;
        const matchesPublic = JSON.stringify(publicCopy()) === base;
        if (draft.base !== base && !matchesPublic) {
          announce("The live CV has changed. Review your saved draft or reset it to the live version.");
          base = draft.base;
        }
        byId("status").textContent = matchesPublic ? "Matches live CV" : "Restored browser draft";
      }
    }
  } catch {
    announce("Could not restore your saved draft. The live version is open.");
  }
  for (const id of ["switchView", "publish", "printDraft", "import", "restore"]) byId(id).disabled = false;
  showPanel(true);
  updatePreview();
}
start();
