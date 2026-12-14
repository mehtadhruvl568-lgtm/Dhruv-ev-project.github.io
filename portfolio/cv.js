"use strict";

const themes = {
  paper:    { name: "Paper",    canvas: "#f1f0ed", page: "#fffefa", ink: "#232621", muted: "#51584f", line: "#dbdcd5", accent: "#843c37" },
  ocean:    { name: "Ocean",    canvas: "#e7eef6", page: "#ffffff", ink: "#142944", muted: "#465b73", line: "#cbd9e9", accent: "#145dac" },
  grove:    { name: "Grove",    canvas: "#e6eee9", page: "#fbfefa", ink: "#18352e", muted: "#425e56", line: "#cbded5", accent: "#147158" },
  orchid:   { name: "Orchid",   canvas: "#eeebf4", page: "#fefcff", ink: "#332742", muted: "#5e526d", line: "#ded6e7", accent: "#77419c" },
  graphite: { name: "Graphite", canvas: "#e9eaeb", page: "#ffffff", ink: "#17191b", muted: "#4b5056", line: "#d5dade", accent: "#353c42" },
  midnight: { name: "Midnight", canvas: "#121820", page: "#1e2835", ink: "#f5f8fc", muted: "#c6d1de", line: "#435264", accent: "#9adbd6" }
};

const fonts = {
  serif: ["Georgia, 'Times New Roman', serif", "'Segoe UI', Arial, sans-serif"],
  modern: ["'Segoe UI', Arial, sans-serif", "'Segoe UI', Arial, sans-serif"],
  book: ["Georgia, serif", "Georgia, 'Times New Roman', serif"],
  mono: ["'Courier New', monospace", "'Segoe UI', Arial, sans-serif"]
};

function safeLink(value) {
  const text = (value || "").trim();
  if (!text) return "";
  try {
    const url = new URL(text.includes(":") ? text : "https://" + text);
    if (url.protocol === "mailto:" && /^[^\s?@]+@[^\s?@]+$/.test(url.pathname)) return url.href;
    if (!["https:", "http:"].includes(url.protocol) || !url.hostname || url.username || url.password) return "";
    return url.href;
  } catch {
    return "";
  }
}

function validateCV(cv) {
  const invalid = () => { throw new Error("Choose a CV file downloaded from this editor."); };
  const strings = (obj, keys) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) invalid();
    for (const key of keys) {
      if (obj[key] !== undefined && typeof obj[key] !== "string") invalid();
    }
  };
  strings(cv, ["name", "headline"]);
  if (cv.version !== 1 || typeof cv.name !== "string" || typeof cv.photo !== "boolean") invalid();
  const d = cv.design;
  strings(d, ["theme", "accent", "font", "layout", "spacing", "size", "shape"]);
  if (!Object.hasOwn(themes, d.theme) || !Object.hasOwn(fonts, d.font) ||
      !/^#[a-f0-9]{6}$/i.test(d.accent) || !["single", "split"].includes(d.layout) ||
      !["tight", "regular", "airy"].includes(d.spacing) || !["small", "regular", "large"].includes(d.size) ||
      !["square", "circle"].includes(d.shape)) invalid();
  if (!Array.isArray(cv.links) || !Array.isArray(cv.sections)) invalid();
  for (const link of cv.links) strings(link, ["title", "url"]);
  for (const section of cv.sections) {
    strings(section, ["title"]);
    if (typeof section.title !== "string" || !["main", "side"].includes(section.column) ||
        !["compact", "entries", "bullets"].includes(section.style) ||
        (section.hidden !== undefined && typeof section.hidden !== "boolean") || !Array.isArray(section.items)) invalid();
    for (const item of section.items) strings(item, ["date", "title", "text", "url", "link"]);
  }
  return cv;
}

async function readPublishedCV(url) {
  const result = await fetch(url, { cache: "no-store" });
  if (!result.ok) throw new Error("Could not load the published CV.");
  return validateCV(await result.json());
}

function renderCV(doc, cv) {
  const design = cv.design;
  const palette = themes[design.theme];
  const root = doc.documentElement;
  for (const key of ["canvas", "page", "ink", "muted", "line"]) {
    root.style.setProperty("--" + key, palette[key]);
  }
  root.style.setProperty("--accent", design.accent);
  root.style.setProperty("--heading", fonts[design.font][0]);
  root.style.setProperty("--body", fonts[design.font][1]);
  root.dataset.layout = design.layout;
  root.dataset.spacing = design.spacing;
  root.dataset.size = design.size;
  root.dataset.font = design.font;
  root.dataset.shape = design.shape;
  const sheet = doc.getElementById("cv");
  const element = (tag, cls, value) => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (value) node.textContent = value;
    return node;
  };
  const name = cv.name.trim() || "Your name";
  doc.title = name + " | Curriculum Vitae";
  const signature = doc.getElementById("initials");
  if (signature) signature.textContent = name.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toLowerCase();
  const header = element("header", "identity");
  const intro = element("div", "intro");
  intro.append(element("p", "eyebrow", "Curriculum vitae"), element("h1", "", name));
  if (cv.headline) intro.append(element("p", "specialty", cv.headline));
  const links = element("div", "profiles");
  for (const link of cv.links) {
    const url = safeLink(link.url);
    if (!url) continue;
    if (links.childElementCount) {
      const divider = element("span", "divider", "/");
      divider.setAttribute("aria-hidden", "true");
      links.append(divider);
    }
    const anchor = element("a", "", link.title || link.url);
    anchor.href = url;
    if (link.title) anchor.append(element("span", "print-url", " · " + url.replace(/^(https?:\/\/(www\.)?|mailto:)/, "")));
    links.append(anchor);
  }
  if (links.childElementCount) intro.append(links);
  header.append(intro);
  if (cv.photo) {
    const image = element("img", "portrait");
    image.src = "https://avatars.githubusercontent.com/u/260246373?s=320";
    image.alt = name + "’s GitHub profile picture";
    image.width = image.height = 240;
    header.append(image);
  }
  const columns = element("div", "columns");
  const primary = element("div", "primary");
  const sidebar = element("aside");
  for (const section of cv.sections) {
    if (section.hidden) continue;
    const block = element("section", section.style);
    const list = element(section.style === "bullets" ? "ul" : "div", "items");
    for (const item of section.items) {
      const entry = element(section.style === "bullets" ? "li" : "article", "entry");
      if (item.date) entry.append(element("p", "label", item.date));
      if (item.title) entry.append(element("h3", "", item.title));
      if (item.text) entry.append(element("p", "details", item.text));
      const url = safeLink(item.url);
      if (url) {
        const anchor = element("a", "", item.link || item.url);
        anchor.href = url;
        entry.append(anchor);
      }
      if (entry.childElementCount) list.append(entry);
    }
    if (!list.childElementCount) continue;
    if (section.title) block.append(element("h2", "", section.title));
    block.append(list);
    const target = design.layout === "split" && section.column === "side" ? sidebar : primary;
    target.append(block);
  }
  if (primary.childElementCount) columns.append(primary);
  if (sidebar.childElementCount) columns.append(sidebar);
  sheet.replaceChildren(header, columns);
  sheet.setAttribute("aria-busy", "false");
}

if (document.getElementById("print")) {
  const printButton = document.getElementById("print");
  printButton.addEventListener("click", () => window.print());
  readPublishedCV("cv.json").then(cv => {
    renderCV(document, cv);
    printButton.disabled = false;
  }).catch(() => {
    document.getElementById("cv").removeAttribute("aria-busy");
    document.getElementById("loading").textContent = "The CV could not load. Please refresh the page.";
  });
}