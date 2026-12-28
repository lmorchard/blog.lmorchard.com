// Normalize HTML that came back out of the DOM before it is stored.
//
// The editor stores raw-HTML blocks byte-for-byte as the author wrote them.
// A DOM parse plus serialization (innerHTML -> outerHTML) is not byte-stable:
// the serializer always escapes `&` inside attribute values as `&amp;`, and
// that distinction is gone by the time the DOM exists. So a block that reads
// `?a=1&b=2` in the source comes back as `?a=1&amp;b=2` after any path that
// round-trips through the DOM (paste, clipboard HTML, custom-element wrapping),
// while a plain load/save keeps the source bytes. The result is a spurious diff
// on every paste.
//
// This pass restores the author-written form by decoding `&amp;` once, only
// inside quoted attribute values. Text nodes, comments, and raw-text elements
// (`script`, `style`, ...) are copied unchanged, because there an `&amp;` is
// literal content, not an escape.

const RAW_TEXT_ELEMENTS = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noscript']);

const isNameStart = ch => /[A-Za-z]/.test(ch);
const isNameChar = ch => /[A-Za-z0-9_:.-]/.test(ch);

/**
 * Decode `&amp;` inside quoted attribute values of serialized HTML.
 *
 * @param {string} html serialized markup (e.g. `el.outerHTML`)
 * @returns {string}
 */
export function normalizeAttributeAmpersands(html) {
  if (typeof html !== 'string' || html === '') return html ?? '';
  let out = '';
  let i = 0;

  while (i < html.length) {
    const ch = html[i];

    if (ch === '<') {
      // Comments are opaque.
      if (html.startsWith('<!--', i)) {
        const end = html.indexOf('-->', i + 4);
        if (end === -1) {
          out += html.slice(i);
          break;
        }
        out += html.slice(i, end + 3);
        i = end + 3;
        continue;
      }

      const isClosing = html[i + 1] === '/' && isNameStart(html[i + 2] ?? '');
      const isOpening = isNameStart(html[i + 1] ?? '');
      if (!isClosing && !isOpening) {
        out += ch;
        i += 1;
        continue;
      }

      const tagEnd = findTagEnd(html, i + 1);
      if (tagEnd === -1) {
        out += html.slice(i);
        break;
      }
      const tag = html.slice(i, tagEnd);
      out += isOpening ? normalizeTagAttributes(tag) : tag;
      i = tagEnd;

      if (isOpening) {
        const name = /^<([A-Za-z][A-Za-z0-9:-]*)/.exec(tag)?.[1]?.toLowerCase();
        const selfClosing = /\/>$/.test(tag);
        if (name && RAW_TEXT_ELEMENTS.has(name) && !selfClosing) {
          const close = findClosingTag(html, name, i);
          const bodyEnd = close === -1 ? html.length : close;
          out += html.slice(i, bodyEnd);
          i = bodyEnd;
        }
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/** Index just past the `>` that ends the tag starting at `start` (a name char), honoring quotes. */
function findTagEnd(html, start) {
  let quote = null;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i + 1;
    }
  }
  return -1;
}

/** Index of the `</name` that closes a raw-text element, or -1. */
function findClosingTag(html, name, from) {
  const lower = html.toLowerCase();
  const needle = `</${name}`;
  let at = from;
  while (at < html.length) {
    const found = lower.indexOf(needle, at);
    if (found === -1) return -1;
    const after = html[found + needle.length];
    if (after === undefined || after === '>' || after === '/' || /\s/.test(after)) return found;
    at = found + needle.length;
  }
  return -1;
}

/** Rewrite `name="value"` / `name='value'` inside one tag, decoding `&amp;` in each value. */
function normalizeTagAttributes(tag) {
  return tag.replace(
    /(\s[A-Za-z_:][A-Za-z0-9_:.-]*\s*=\s*)("([^"]*)"|'([^']*)')/g,
    (match, prefix, quoted, doubleQuoted, singleQuoted) => {
      const value = doubleQuoted ?? singleQuoted;
      const quote = doubleQuoted === undefined ? "'" : '"';
      return `${prefix}${quote}${value.split('&amp;').join('&')}${quote}`;
    },
  );
}
