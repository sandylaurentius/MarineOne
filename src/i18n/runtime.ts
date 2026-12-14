/**
 * Language runtime. In Bahasa Indonesia mode a MutationObserver translates every English text node and the
 * placeholder / title / aria-label / alt attributes as React renders them, so components keep rendering English
 * source text. Free text typed by users (inputs, textareas) and anything inside [data-no-translate] is left as is.
 * Switching language remounts the app (see main.tsx), so English is restored from the components themselves.
 */
import { applyLang, LANG_KEY, persistLang, storedLang, type Lang } from './lang';
import { createTranslator, type Translator } from './translate';

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const SKIP = 'script,style,textarea,code,pre,[data-no-translate],[contenteditable="true"]';

let translator: Translator | null = null;
let stopObserver: (() => void) | null = null;

async function loadIndonesian(): Promise<Translator> {
  if (!translator) {
    const dict = (await import('./id.json')).default as Record<string, string>;
    translator = createTranslator(dict);
  }
  return translator;
}

function observe(tr: Translator): () => void {
  const written = new WeakMap<Node, string>();
  const writtenAttr = new WeakMap<Element, Map<string, string>>();
  const text = (node: Text) => {
    const v = node.nodeValue;
    if (!v || written.get(node) === v || !/[A-Za-z]/.test(v)) return;
    if (node.parentElement?.closest(SKIP)) return;
    const t = tr.text(v);
    if (t !== v) {
      written.set(node, t);
      node.nodeValue = t;
    }
  };
  const attr = (el: Element, name: string) => {
    const v = el.getAttribute(name);
    if (!v || writtenAttr.get(el)?.get(name) === v) return;
    if (el.matches('[data-no-translate]') || el.parentElement?.closest(SKIP)) return;
    const t = tr.text(v);
    if (t !== v) {
      let m = writtenAttr.get(el);
      if (!m) writtenAttr.set(el, (m = new Map()));
      m.set(name, t);
      el.setAttribute(name, t);
    }
  };
  const walk = (root: Node) => {
    if (root.nodeType === Node.TEXT_NODE) return text(root as Text);
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    const el = root as Element;
    for (const a of ATTRS) if (el.hasAttribute(a)) attr(el, a);
    el.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach((e) => {
      for (const a of ATTRS) if (e.hasAttribute(a)) attr(e, a);
    });
    const it = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = it.nextNode(); n; n = it.nextNode()) text(n as Text);
  };
  const mo = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach(walk);
      else if (r.type === 'characterData') text(r.target as Text);
      else if (r.attributeName) attr(r.target as Element, r.attributeName);
    }
  });
  walk(document.body);
  mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  return () => mo.disconnect();
}

/** Switches the display language. The Indonesian dictionary is loaded on first use. */
export async function setLanguage(lang: Lang, persist = true) {
  const tr = lang === 'id' ? await loadIndonesian() : null;
  if (persist) persistLang(lang);
  stopObserver?.();
  stopObserver = tr ? observe(tr) : null;
  applyLang(lang);
}

/** Applies the stored language before the first render and follows changes made in other tabs. */
export async function initLanguage() {
  window.addEventListener('storage', (e) => {
    if (e.key === LANG_KEY) void setLanguage(e.newValue === 'id' ? 'id' : 'en', false).catch(() => undefined);
  });
  try {
    await setLanguage(storedLang(), false);
  } catch {
    await setLanguage('en', false);
  }
}
