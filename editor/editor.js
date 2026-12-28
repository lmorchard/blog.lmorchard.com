import { LitElement, html } from 'lit';
import { Editor, Node, Extension, mergeAttributes } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { DOMParser as PMDOMParser } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import { Markdown } from 'tiptap-markdown';
import yaml from 'js-yaml';
import { normalizeAttributeAmpersands } from './html-normalize.js';

// --- Custom TipTap Extensions for Blog Conventional Patterns ---

// Display-only URL resolution for bundle assets. A raw <img src="x.jpg"> or
// <stl-viewer src="x.stl"> in a post bundle points at a file next to index.md,
// which resolves against the editor page (404) until the post is published.
// Map relative paths to the dev asset endpoint for display; never touch the
// stored attribute.
function resolveDisplaySrc(rawSrc) {
  if (!rawSrc) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(rawSrc) || rawSrc.startsWith('//') || rawSrc.startsWith('/') || rawSrc.startsWith('#')) {
    return rawSrc;
  }
  const filename = rawSrc.replace(/^\.\//, '');
  const editorEl = document.querySelector('blog-editor');
  const postPath = editorEl?.selectedPath || '';
  if (postPath) {
    return `/__api/asset?path=${encodeURIComponent(postPath)}&name=${encodeURIComponent(filename)}`;
  }
  return rawSrc;
}

// 1. Fold Block (<!--more-->)
export const FoldBlock = Node.create({
  name: 'foldBlock',
  group: 'block',
  atom: true,

  parseHTML() {
    return [
      {
        tag: 'div[data-block-type="fold"]',
      },
      {
        tag: 'hr[data-block-type="fold"]',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-block-type': 'fold', class: 'fold-widget' }),
      ['span', { class: 'fold-badge' }, '— Homepage / Excerpt Fold (<!--more-->) —'],
    ];
  },

  addStorage() {
    return {
      markdown: {
        serialize(state, node) {
          state.write('<!--more-->\n\n');
        },
      },
    };
  },
});

// 2. Code Figure Block (<figure class="code-block">)
export const CodeFigureBlock = Node.create({
  name: 'codeFigure',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      caption: { default: '' },
      lang: { default: 'text' },
      code: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure.code-block',
        getAttrs: el => {
          if (typeof el === 'string') return false;
          const caption = el.querySelector('figcaption')?.textContent || '';
          const codeEl = el.querySelector('code');
          const preEl = el.querySelector('pre');
          const langMatch = codeEl?.className?.match(/language-(\w+)/);
          const lang = langMatch ? langMatch[1] : 'text';
          const code = (codeEl || preEl)?.textContent || '';
          return { caption, lang, code };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'figure',
      { class: 'code-block' },
      ['figcaption', {}, HTMLAttributes.caption || ''],
      [
        'pre',
        {},
        [
          'code',
          { class: HTMLAttributes.lang ? `language-${HTMLAttributes.lang}` : '' },
          HTMLAttributes.code || '',
        ],
      ],
    ];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      const container = document.createElement('div');
      container.className = 'code-figure-widget';

      const header = document.createElement('div');
      header.className = 'code-figure-header';

      const label = document.createElement('span');
      label.textContent = 'Code Figure:';
      label.style.fontWeight = 'bold';

      const captionInput = document.createElement('input');
      captionInput.type = 'text';
      captionInput.placeholder = 'Filename / Caption (optional)';
      captionInput.value = node.attrs.caption || '';

      const langSelect = document.createElement('select');
      const langs = ['text', 'go', 'javascript', 'html', 'css', 'python', 'bash', 'json', 'yaml', 'markdown'];
      langs.forEach(l => {
        const opt = document.createElement('option');
        opt.value = l;
        opt.textContent = l;
        if (l === (node.attrs.lang || 'text')) opt.selected = true;
        langSelect.appendChild(opt);
      });

      header.appendChild(label);
      header.appendChild(captionInput);
      header.appendChild(langSelect);

      const body = document.createElement('div');
      body.className = 'code-figure-body';
      const textarea = document.createElement('textarea');
      textarea.value = node.attrs.code || '';
      textarea.placeholder = 'Enter code here...';
      body.appendChild(textarea);

      container.appendChild(header);
      container.appendChild(body);

      const updateAttrs = () => {
        if (typeof getPos === 'function') {
          editor.commands.command(({ tr }) => {
            tr.setNodeMarkup(getPos(), undefined, {
              caption: captionInput.value,
              lang: langSelect.value,
              code: textarea.value,
            });
            return true;
          });
        }
      };

      captionInput.addEventListener('input', updateAttrs);
      langSelect.addEventListener('change', updateAttrs);
      textarea.addEventListener('input', updateAttrs);

      return {
        dom: container,
        update: updatedNode => {
          if (updatedNode.type.name !== 'codeFigure') return false;
          captionInput.value = updatedNode.attrs.caption || '';
          langSelect.value = updatedNode.attrs.lang || 'text';
          textarea.value = updatedNode.attrs.code || '';
          return true;
        },
      };
    };
  },

  addStorage() {
    return {
      markdown: {
        serialize(state, node) {
          const caption = node.attrs.caption ? `  <figcaption>${node.attrs.caption}</figcaption>\n` : '';
          const langClass = node.attrs.lang ? ` class="language-${node.attrs.lang}"` : '';
          const htmlStr = `<figure class="code-block">\n${caption}  <pre><code${langClass}>${node.attrs.code}</code></pre>\n</figure>\n\n`;
          state.write(htmlStr);
        },
      },
    };
  },
});

// 3. Image Figure Block (<figure> or <figure class="wide"> with <img> and <figcaption>)
export const ImageFigureBlock = Node.create({
  name: 'imageFigure',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: '' },
      alt: { default: '' },
      caption: { default: '' },
      wide: { default: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure',
        priority: 55,
        getAttrs: el => {
          if (typeof el === 'string') return false;
          if (el.classList.contains('code-block')) return false;
          // Do not match if the figure contains custom web components, iframes, or non-image media
          const hasCustomOrEmbed = Array.from(el.querySelectorAll('*')).some(c =>
            c.tagName.includes('-') || ['IFRAME', 'VIDEO', 'AUDIO', 'SCRIPT', 'STYLE'].includes(c.tagName.toUpperCase())
          );
          if (hasCustomOrEmbed) return false;

          const img = el.querySelector('img');
          if (!img) return false;

          const src = img.getAttribute('src') || '';
          const alt = img.getAttribute('alt') || '';
          const caption = el.querySelector('figcaption')?.innerHTML || '';
          const wide = el.classList.contains('wide');
          return { src, alt, caption, wide };
        },
      },
      {
        tag: 'img',
        priority: 50,
        getAttrs: el => {
          if (typeof el === 'string') return false;
          const src = el.getAttribute('src') || '';
          const alt = el.getAttribute('alt') || '';
          return { src, alt, caption: '', wide: false };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const classes = ['image-figure'];
    if (HTMLAttributes.wide) classes.push('wide');
    const figureAttrs = { class: classes.join(' ') };
    const imgAttrs = {
      src: HTMLAttributes.src || '',
      alt: HTMLAttributes.alt || '',
    };
    if (HTMLAttributes.caption) {
      return [
        'figure',
        figureAttrs,
        ['img', imgAttrs],
        ['figcaption', {}, HTMLAttributes.caption],
      ];
    }
    return ['figure', figureAttrs, ['img', imgAttrs]];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      const figure = document.createElement('figure');
      figure.className = `image-figure-widget ${node.attrs.wide ? 'wide' : ''}`;

      // Pinned toolbar (only visible when .is-active)
      const toolbar = document.createElement('div');
      toolbar.className = 'figure-toolbar';

      const moveUpBtn = document.createElement('button');
      moveUpBtn.className = 'figure-tool-btn';
      moveUpBtn.textContent = '↑';
      moveUpBtn.title = 'Move image up past previous block';
      moveUpBtn.type = 'button';

      const moveDownBtn = document.createElement('button');
      moveDownBtn.className = 'figure-tool-btn';
      moveDownBtn.textContent = '↓';
      moveDownBtn.title = 'Move image down past next block';
      moveDownBtn.type = 'button';

      const wideLabel = document.createElement('label');
      wideLabel.className = 'figure-toolbar-item';
      const wideCheck = document.createElement('input');
      wideCheck.type = 'checkbox';
      wideCheck.checked = !!node.attrs.wide;
      wideLabel.appendChild(wideCheck);
      wideLabel.appendChild(document.createTextNode(' Wide'));

      const altWrap = document.createElement('div');
      altWrap.className = 'figure-toolbar-item';
      const altInput = document.createElement('input');
      altInput.type = 'text';
      altInput.className = 'figure-alt-input';
      altInput.placeholder = 'Alt description...';
      altInput.value = node.attrs.alt || '';
      altWrap.appendChild(altInput);

      const delBtn = document.createElement('button');
      delBtn.className = 'figure-del-btn';
      delBtn.textContent = '✕';
      delBtn.title = 'Delete image figure';
      delBtn.type = 'button';

      toolbar.appendChild(moveUpBtn);
      toolbar.appendChild(moveDownBtn);
      toolbar.appendChild(wideLabel);
      toolbar.appendChild(altWrap);
      toolbar.appendChild(delBtn);

      // Image
      const img = document.createElement('img');
      img.alt = node.attrs.alt || '';

      img.src = resolveDisplaySrc(node.attrs.src);

      // Figcaption (inline editable)
      const figcaption = document.createElement('figcaption');
      figcaption.className = 'figure-caption';
      figcaption.contentEditable = 'true';
      figcaption.setAttribute('data-placeholder', 'Click to add caption...');
      figcaption.innerHTML = node.attrs.caption || '';

      figure.appendChild(toolbar);
      figure.appendChild(img);
      figure.appendChild(figcaption);

      // Active state on click
      const setActive = active => {
        figure.classList.toggle('is-active', active);
      };

      figure.addEventListener('click', e => {
        e.stopPropagation();
        setActive(true);
      });

      document.addEventListener('click', e => {
        if (!figure.contains(e.target)) {
          setActive(false);
        }
      });

      const updateAttrs = () => {
        if (typeof getPos === 'function') {
          editor.commands.command(({ tr }) => {
            tr.setNodeMarkup(getPos(), undefined, {
              src: node.attrs.src,
              alt: altInput.value,
              caption: figcaption.innerHTML === '<br>' ? '' : figcaption.innerHTML.trim(),
              wide: wideCheck.checked,
            });
            return true;
          });
        }
      };

      wideCheck.addEventListener('change', () => {
        figure.classList.toggle('wide', wideCheck.checked);
        updateAttrs();
      });

      altInput.addEventListener('input', () => {
        img.alt = altInput.value;
        updateAttrs();
      });

      figcaption.addEventListener('input', updateAttrs);

      moveUpBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (typeof getPos === 'function') {
          const pos = getPos();
          const $pos = editor.state.doc.resolve(pos);
          if ($pos.nodeBefore) {
            const beforePos = pos - $pos.nodeBefore.nodeSize;
            const targetNode = editor.state.doc.nodeAt(pos);
            editor.commands.command(({ tr }) => {
              tr.delete(pos, pos + targetNode.nodeSize);
              tr.insert(beforePos, targetNode);
              return true;
            });
            setTimeout(() => {
              figure.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 30);
          }
        }
      });

      moveDownBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (typeof getPos === 'function') {
          const pos = getPos();
          const targetNode = editor.state.doc.nodeAt(pos);
          const nextPos = pos + targetNode.nodeSize;
          const $next = editor.state.doc.resolve(nextPos);
          if ($next.nodeAfter) {
            editor.commands.command(({ tr }) => {
              tr.delete(pos, pos + targetNode.nodeSize);
              tr.insert(pos + $next.nodeAfter.nodeSize, targetNode);
              return true;
            });
            setTimeout(() => {
              figure.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 30);
          }
        }
      });

      delBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (typeof getPos === 'function') {
          editor.commands.command(({ tr }) => {
            tr.delete(getPos(), getPos() + 1);
            return true;
          });
        }
      });

      return {
        dom: figure,
        update: updatedNode => {
          if (updatedNode.type.name !== 'imageFigure') return false;
          altInput.value = updatedNode.attrs.alt || '';
          if (document.activeElement !== figcaption) {
            figcaption.innerHTML = updatedNode.attrs.caption || '';
          }
          wideCheck.checked = !!updatedNode.attrs.wide;
          figure.classList.toggle('wide', wideCheck.checked);
          img.src = resolveDisplaySrc(updatedNode.attrs.src);
          img.alt = updatedNode.attrs.alt || '';
          return true;
        },
      };
    };
  },

  addStorage() {
    return {
      markdown: {
        serialize(state, node) {
          const wideClass = node.attrs.wide ? ' class="wide"' : '';
          const caption = node.attrs.caption ? `\n<figcaption>${node.attrs.caption}</figcaption>\n` : '\n';
          const htmlStr = `<figure${wideClass}>\n\n![${node.attrs.alt || ''}](${node.attrs.src})${caption}</figure>\n\n`;
          state.write(htmlStr);
        },
      },
    };
  },
});

// 4. Raw HTML Block (preserves <nav>, embeds, web components, comments, and unhandled HTML)
export const RawHtmlBlock = Node.create({
  name: 'rawHtml',
  group: 'block',
  atom: true,
  priority: 30,

  addAttributes() {
    return {
      html: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-raw-html]',
        priority: 100,
        getAttrs: el => {
          const raw = el.getAttribute('data-raw-html');
          try {
            return { html: decodeURIComponent(raw) };
          } catch (_) {
            return { html: raw || '' };
          }
        },
      },
      {
        tag: 'nav, iframe, script, style, video, audio, details, aside, section, article, header, footer',
        priority: 40,
        getAttrs: el => ({ html: normalizeAttributeAmpersands(el.outerHTML) }),
      },
      {
        tag: 'figure',
        priority: 40,
        getAttrs: el => {
          if (typeof el === 'string' || !el.tagName) return false;
          if (el.classList.contains('code-block')) return false;
          const hasCustomOrEmbed = Array.from(el.querySelectorAll('*')).some(c =>
            c.tagName.includes('-') || ['IFRAME', 'VIDEO', 'AUDIO', 'SCRIPT', 'STYLE'].includes(c.tagName.toUpperCase())
          );
          if (!hasCustomOrEmbed && el.querySelector('img')) return false;
          return { html: normalizeAttributeAmpersands(el.outerHTML) };
        },
      },
      {
        tag: 'div',
        priority: 35,
        getAttrs: el => {
          if (typeof el === 'string' || !el.tagName) return false;
          if (el.getAttribute('data-block-type') === 'fold') return false;
          if (el.hasAttribute('data-raw-html')) return false;
          if (el.className || el.getAttribute('style') || el.id) {
            return { html: normalizeAttributeAmpersands(el.outerHTML) };
          }
          return false;
        },
      },
      {
        tag: 'stl-viewer, image-gallery, youtube-embed, rotating-tagline, vector-avatar, mermaid-diagram',
        priority: 40,
        getAttrs: el => ({ html: normalizeAttributeAmpersands(el.outerHTML) }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-raw-html': encodeURIComponent(HTMLAttributes.html), class: 'raw-html-widget' }, HTMLAttributes.html];
  },

  addNodeView() {
    return ({ node }) => {
      const el = document.createElement('div');
      const htmlContent = node.attrs.html || '';
      const trimmed = htmlContent.trim();

      if (trimmed.startsWith('<!--') && trimmed.endsWith('-->')) {
        el.className = 'raw-html-rendered-block raw-html-comment-badge';
        el.textContent = trimmed;
      } else {
        el.className = 'raw-html-rendered-block';
        el.innerHTML = htmlContent;
        if (htmlContent.includes('class="wide"') || htmlContent.includes("class='wide'")) {
          el.classList.add('wide');
        }

        // Resolve bundle-relative media so drafts render before publishing
        // (#64). Display only: node.attrs.html keeps the relative paths.
        for (const media of el.querySelectorAll('img, video, audio, source, iframe, embed, stl-viewer')) {
          for (const attr of ['src', 'poster']) {
            if (media.hasAttribute(attr)) {
              media.setAttribute(attr, resolveDisplaySrc(media.getAttribute(attr)));
            }
          }
        }

        // Lazy-load or initialize any known first-party web components inside
        const customNodes = el.querySelectorAll('stl-viewer, youtube-embed, image-gallery, mermaid-diagram');
        for (const customNode of customNodes) {
          const name = customNode.tagName.toLowerCase();
          import(`/public/js/components/${name}.js`).catch(() => {
            import(`/js/components/${name}.js`).catch(() => {});
          });
        }
      }

      return { dom: el };
    };
  },

  addStorage() {
    return {
      markdown: {
        parse: {
          setup(md) {
            // #69: markdown-it's html_block rule closes at the first blank
            // line. That splits a container whose children are BLANK-LINE
            // SEPARATED markdown — e.g. <image-gallery>, whose opening tag,
            // each ![alt](src), and closing tag would tokenize as separate
            // blocks. Fold such a span into ONE html_block token BEFORE the
            // default rule sees it, so RawHtmlBlock captures the whole thing.
            //
            // Only web-component tags qualify. A <div class="…"> wrapper
            // (e.g. weeknote-miscellanea) is deliberately NOT folded: its
            // children are markdown that the editor renders and edits as real
            // nodes, and folding it would store raw markdown inside an HTML
            // container and render it as literal text. The wrapper's
            // open/list/close split round-trips intact without folding.
            const FOLDABLE_BLOCK_TAGS = ['image-gallery'];
            md.block.ruler.before('html_block', 'foldable_html_block', (state, startLine, endLine, silent) => {
              const start = state.bMarks[startLine] + state.tShift[startLine];
              const max = state.eMarks[startLine];
              const line = state.src.slice(start, max);

              const tag = FOLDABLE_BLOCK_TAGS.find(t => new RegExp(`^<${t}(\\s|>|$)`, 'i').test(line));
              if (!tag) return false;

              // Scan forward for the matching closing tag (tolerate nesting).
              const openRe = new RegExp(`<${tag}(\\s|>|$)`, 'gi');
              const closeRe = new RegExp(`</${tag}\\s*>`, 'gi');
              let lineNo = startLine;
              let depth = 0;
              let closeLine = -1;
              while (lineNo < endLine) {
                const ls = state.bMarks[lineNo] + state.tShift[lineNo];
                const le = state.eMarks[lineNo];
                const text = state.src.slice(ls, le);
                openRe.lastIndex = 0;
                closeRe.lastIndex = 0;
                let m;
                while ((m = openRe.exec(text))) depth++;
                while ((m = closeRe.exec(text))) depth--;
                if (depth <= 0) {
                  closeLine = lineNo;
                  break;
                }
                lineNo++;
              }
              if (closeLine === -1) return false; // unterminated: let default rules handle it
              if (silent) return true;

              const spanStart = state.bMarks[startLine] + state.tShift[startLine];
              const spanEnd = state.eMarks[closeLine];
              const content = state.src.slice(spanStart, spanEnd) + '\n';

              const token = state.push('html_block', '', 0);
              token.map = [startLine, closeLine + 1];
              token.content = content;

              state.line = closeLine + 1;
              return true;
            });

            const defaultHtmlBlock = md.renderer.rules.html_block || ((tokens, idx) => tokens[idx].content);
            md.renderer.rules.html_block = (tokens, idx, options, env, self) => {
              const raw = tokens[idx].content;
              const trimmed = raw.trim();

              if (trimmed === '<!--more-->') {
                return '<div data-block-type="fold"></div>\n';
              }

              if (trimmed.includes('class="code-block"')) {
                return defaultHtmlBlock(tokens, idx, options, env, self);
              }

              // Allow unclosed figure opening tags (or closing figure tags) to pass through to default HTML rendering
              // so that <figure>\n\n![alt](src)\n<figcaption>...</figcaption>\n</figure> pairs correctly!
              if ((trimmed.startsWith('<figure') && !trimmed.includes('</figure>')) || trimmed === '</figure>' || trimmed.endsWith('</figure>')) {
                // If it's a figure that contains custom components/embeds (like <figure class="wide"><stl-viewer>...</figure>),
                // we DO want to encode it into data-raw-html!
                if (
                  trimmed.includes('</figure>') &&
                  (trimmed.includes('<stl-viewer') ||
                    trimmed.includes('<iframe') ||
                    trimmed.includes('<video') ||
                    trimmed.includes('<audio') ||
                    trimmed.includes('<div') ||
                    trimmed.includes('<script') ||
                    trimmed.includes('<style') ||
                    trimmed.includes('<image-gallery'))
                ) {
                  return `<div data-raw-html="${encodeURIComponent(raw)}"></div>\n`;
                }
                return defaultHtmlBlock(tokens, idx, options, env, self);
              }

              return `<div data-raw-html="${encodeURIComponent(raw)}"></div>\n`;
            };
          },
          updateDOM(body) {
            // 1. Comments
            const walker = body.ownerDocument.createTreeWalker(body, 128 /* SHOW_COMMENT */);
            const comments = [];
            while (walker.nextNode()) {
              comments.push(walker.currentNode);
            }
            for (const comment of comments) {
              const val = (comment.nodeValue || '').trim();
              if (val === 'more') {
                const placeholder = body.ownerDocument.createElement('div');
                placeholder.setAttribute('data-block-type', 'fold');
                comment.parentNode.replaceChild(placeholder, comment);
              } else {
                const placeholder = body.ownerDocument.createElement('div');
                placeholder.setAttribute('data-raw-html', encodeURIComponent(`<!--${comment.nodeValue}-->`));
                comment.parentNode.replaceChild(placeholder, comment);
              }
            }

            // 2. Custom web components & arbitrary HTML containers not already inside a data-raw-html
            const customEls = Array.from(body.querySelectorAll('*')).filter(el => {
              const tag = el.tagName.toUpperCase();
              return (
                el.tagName.includes('-') ||
                ['NAV', 'IFRAME', 'SCRIPT', 'STYLE', 'VIDEO', 'AUDIO', 'DETAILS'].includes(tag) ||
                (tag === 'FIGURE' && !el.classList.contains('code-block') && !el.classList.contains('image-figure') && !el.querySelector('img'))
              );
            });

            for (const el of customEls) {
              if (el.closest('[data-raw-html]') || (el.parentElement && el.parentElement.tagName.includes('-'))) {
                continue;
              }
              const div = body.ownerDocument.createElement('div');
              div.setAttribute('data-raw-html', encodeURIComponent(normalizeAttributeAmpersands(el.outerHTML)));
              el.parentNode.replaceChild(div, el);
            }
          },
        },
        serialize(state, node) {
          state.write(node.attrs.html.trim() + '\n\n');
        },
      },
    };
  },
});

// 5. Clipboard router (fixes #70; extends to multi-type paste in #75)
//
// One entry point for every paste, dispatching on the clipboard's actual MIME
// types rather than reading text/plain and hoping. Order matters — the most
// specific payload wins:
//
//   1. image files      clipboardData.files with an image/* type
//                       → hand to the host, which uploads and inserts a <figure>
//   2. URL over a       text/uri-list (or a bare URL in text/plain) pasted over a
//      selection        non-empty selection → wrap the selection in a link
//   3. our own markup   text/html containing a first-party component
//                       (<image-gallery>, …) → insert as a raw-HTML block
//   4. rich HTML        any other text/html → parse through the editor schema,
//                       which keeps only what the schema knows (a conservative
//                       allow-list by construction); complex HTML wants Raw
//                       Markdown mode instead
//   5. markdown/plain   text/plain that parses to structured blocks → insert as
//                       blocks (#70); a lone paragraph falls through so pasting
//                       an ordinary word still lands at the caret
//
// Branches 3–5 all end in the same block-placement logic; the differences are
// which payload they read and how they turn it into a slice.
export const BlockPasteHandler = Extension.create({
  name: 'blockPasteHandler',

  addOptions() {
    return { host: null };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    const host = this.options.host;

    // Build a ProseMirror slice from an HTML string, using the editor's OWN
    // schema — so the nodes always match the document, and anything the schema
    // does not know is dropped rather than smuggled in.
    const sliceFromHtml = (view, html) => {
      const dom = new window.DOMParser().parseFromString(html, 'text/html');
      return PMDOMParser.fromSchema(view.state.schema).parseSlice(dom.body, {
        preserveWhitespace: false,
      });
    };

    // Markdown → HTML (via the editor's markdown-it) → slice.
    const sliceFromMarkdown = (view, text) => {
      const md = editor.storage?.markdown;
      if (!md?.parser) return null;
      return sliceFromHtml(view, md.parser.parse(text, { inline: false }));
    };

    // Tags whose presence in pasted HTML means "this is ours; treat as a raw
    // block" rather than trying to inline it.
    const OWN_COMPONENT_TAGS = [
      'image-gallery',
      'stl-viewer',
      'youtube-embed',
      'rotating-tagline',
      'vector-avatar',
      'mermaid-diagram',
    ];

    // Insert a slice as BLOCKS: joined into the caret's list when the paste is
    // the same list type, else after the caret's outermost block. Never fused
    // into the caret's line.
    //
    // `allowSingleParagraph` distinguishes the two callers. Rich HTML that parses
    // to one paragraph IS a block worth inserting on its own line; plain text
    // that parses to one paragraph is just a word or phrase and must stay inline.
    const insertBlocks = (view, slice, allowSingleParagraph) => {
      const pastedNodes = slice.content.content;
      const isStructuredBlock = pastedNodes.some(n => n.isBlock && n.type.name !== 'paragraph');
      const isMultiBlock = pastedNodes.length > 1;
      const isSingleParagraph =
        pastedNodes.length === 1 &&
        pastedNodes[0].isBlock &&
        pastedNodes[0].type.name === 'paragraph';
      if (!isStructuredBlock && !isMultiBlock && !(allowSingleParagraph && isSingleParagraph)) {
        return false;
      }

      const { state } = view;
      const { selection } = state;
      const $from = selection.$from;

      const listTypeName =
        pastedNodes.length === 1 && pastedNodes[0].isBlock ? pastedNodes[0].type.name : null;
      if (listTypeName === 'bulletList' || listTypeName === 'orderedList') {
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === listTypeName) {
            // `$from.after(d)` is the position after the list node; one step
            // back is inside it, before the closing token.
            const listInnerEnd = $from.after(d) - 1;
            view.dispatch(state.tr.insert(listInnerEnd, pastedNodes[0].content).scrollIntoView());
            return true;
          }
        }
      }

      const insertAfter = $from.depth > 0 ? $from.after(1) : selection.to;
      view.dispatch(state.tr.insert(insertAfter, slice.content).scrollIntoView());
      return true;
    };

    // A single URL, no whitespace, on one line.
    const asSoleUrl = s => {
      const t = (s || '').trim();
      if (!t || /\s/.test(t)) return null;
      return /^(https?:\/\/|mailto:|\/)/i.test(t) ? t : null;
    };

    return [
      new Plugin({
        props: {
          handlePaste: (view, event) => {
            const dt = event.clipboardData;
            if (!dt) return false;

            // 1. Image files → let the host upload and insert a figure.
            const files = Array.from(dt.files || []);
            const images = files.filter(f => f.type && f.type.startsWith('image/'));
            if (images.length > 0) {
              if (!host) return false;
              event.preventDefault();
              (async () => {
                for (const file of images) await host.uploadAndInsertImage(file);
              })();
              return true;
            }

            const { state } = view;
            const { selection } = state;
            const text = dt.getData('text/plain');
            const html = dt.getData('text/html');
            const uriList = dt.getData('text/uri-list');

            // 2. URL pasted over a non-empty selection → link the selection.
            //    Prefer an explicit uri-list; fall back to a bare URL in the
            //    plain text, which is what copying from a URL bar usually gives.
            const url = asSoleUrl(uriList ? uriList.split(/\r?\n/)[0] : '') || asSoleUrl(text);
            if (url && !selection.empty) {
              const { from, to } = selection;
              const linkMark = state.schema.marks.link;
              const chain = state.tr;
              if (linkMark) {
                chain.removeMark(from, to, linkMark).addMark(
                  from,
                  to,
                  linkMark.create({ href: url })
                );
              }
              chain.insertText(url, to);
              view.dispatch(chain.scrollIntoView());
              return true;
            }

            // 3. Rich HTML → a schema-filtered slice (conservative allow-list:
            //    only what the schema knows survives, so foreign markup is
            //    dropped rather than smuggled in). This covers both our own
            //    component markup and any other page. Prefer it over the plain
            //    text when present — a real browser copy carries BOTH, and the
            //    HTML is the richer signal. A pasted <p> is treated as a block,
            //    while text/plain that reduces to a lone paragraph stays inline
            //    (see allowSingleParagraph in insertBlocks).
            if (html) {
              const isOwnComponent = OWN_COMPONENT_TAGS.some(t => html.includes(`<${t}`));
              try {
                const slice = sliceFromHtml(view, html);
                // allowSingleParagraph: a pasted <p> is a real block, unlike a
                // plain word that happens to parse to one.
                if (slice && slice.content.childCount > 0 && insertBlocks(view, slice, true)) {
                  return true;
                }
                // Our own component that did NOT come through as blocks means
                // the schema didn't recognise it; fall through rather than
                // silently dropping it.
                if (isOwnComponent) return false;
              } catch (_) {
                /* fall through */
              }
            }

            // 4. Markdown / plain text → structured blocks; a lone paragraph
            //    falls through to the default handler so pasting an ordinary
            //    word still lands at the caret.
            if (!text) return false;
            let slice;
            try {
              slice = sliceFromMarkdown(view, text);
            } catch (_) {
              return false;
            }
            if (!slice || slice.content.childCount === 0) return false;
            return insertBlocks(view, slice);
          },
        },
      }),
    ];
  },
});

// --- Main Blog Editor Lit Component ---

export class BlogEditor extends LitElement {
  static properties = {
    posts: { type: Array },
    selectedPath: { type: String },
    liveUrl: { type: String },
    frontmatter: { type: Object },
    status: { type: String },
    isDirty: { type: Boolean },
    loading: { type: Boolean },
    errorMessage: { type: String },
    mode: { type: String }, // 'visual' | 'markdown'
    rawMarkdownContent: { type: String },
    isEditingLink: { type: Boolean },
    linkUrl: { type: String },
    autosaveEnabled: { type: Boolean },
  };

  createRenderRoot() {
    return this; // Light DOM for full blog CSS styling
  }

  constructor() {
    super();
    this.posts = [];
    this.selectedPath = '';
    this.liveUrl = '';
    this.frontmatter = {
      title: '',
      date: '',
      tags: [],
      draft: true,
      type: 'entry',
    };
    this.status = 'Initializing...';
    this.isDirty = false;
    this.loading = false;
    this.errorMessage = '';
    this.editor = null;
    this._editorWindowHandlers = null;
    this.mode = 'visual';
    this.rawMarkdownContent = '';
    this.isEditingLink = false;
    this.linkUrl = '';
    this.isBubbleDismissed = false;
    this.lastSelFrom = null;
    this.lastSelTo = null;
    this.autosaveTimer = null;
    this.autosaveDelayMs = 2000;
    const savedAuto = localStorage.getItem('easy-blog-oven-autosave');
    this.autosaveEnabled = savedAuto !== null ? savedAuto === 'true' : true;
  }

  async firstUpdated() {
    try {
      this.initEditor();
    } catch (err) {
      console.error('Editor init failed:', err);
      this.errorMessage = `Editor Init Error: ${err.message}`;
    }

    try {
      await this.fetchPosts();
    } catch (err) {
      console.error('Fetch posts failed:', err);
      this.errorMessage = `Fetch Error: ${err.message}`;
    }

    this.setupLiveReload();

    window.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        this.savePost();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        this.openLinkEdit();
      }
      if (e.key === 'Escape') {
        const bubble = this.querySelector('#bubble-menu');
        if (bubble && bubble.style.display !== 'none') {
          e.preventDefault();
          this.dismissBubbleMenu();
        }
      }
    });

    // Capture-phase link click interceptor on document to strictly prevent browser navigation
    document.addEventListener(
      'click',
      e => {
        const link = e.target.closest('a');
        if (link && !link.closest('.editor-header') && link.target !== '_blank') {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );

    window.addEventListener('beforeunload', e => {
      if (this.isDirty) {
        // Only write on the way out when the writer has autosave ON. With it
        // OFF, a manual save is the contract — don't force one behind their
        // back (that silently persisted edits the toggle said were unsaved).
        if (this.autosaveEnabled && this.selectedPath) this.savePost(true);
        e.preventDefault();
        e.returnValue = '';
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (
        document.visibilityState === 'hidden' &&
        this.isDirty &&
        this.selectedPath &&
        this.autosaveEnabled
      ) {
        this.savePost(true);
      }
    });

    window.addEventListener('scroll', () => this.updateBubbleMenu(), { passive: true });
    window.addEventListener('resize', () => this.updateBubbleMenu(), { passive: true });
    window.addEventListener('mousedown', e => {
      const bubble = this.querySelector('#bubble-menu');
      const target = this.querySelector('#editor-target');
      if (bubble && !bubble.contains(e.target) && target && !target.contains(e.target)) {
        this.isEditingLink = false;
        bubble.style.display = 'none';
      }
    });
  }

  updated() {
    // #71: after a mode switch Lit may have mounted a fresh #editor-target.
    // A ProseMirror instance cannot be rebound to a new element, so remount
    // when the visual canvas is live but no instance is attached to it.
    if (this.mode === 'visual' && !this.editor) {
      this.mountEditor();
      // Seed the freshly-mounted instance from the raw buffer (round-trip back
      // from Raw Markdown mode, or any remount).
      if (this.editor && this.rawMarkdownContent) {
        this.parseAndSetContent(this.rawMarkdownContent);
      }
    } else if (this.mode === 'markdown' && this.editor) {
      // Canvas was replaced by the raw textarea; drop the orphaned instance.
      this.destroyEditor();
    }
    this.updateBubbleMenu();
  }

  initEditor() {
    this.mountEditor();
  }

  mountEditor() {
    const container = this.querySelector('#editor-target');
    if (!container) return;
    if (this.editor) return; // already mounted

    this.editor = new Editor({
      element: container,
      editorProps: {
        attributes: {
          class: 'content content-grid post post-type-entry',
        },
        handleDOMEvents: {
          click: (view, event) => {
            const link = event.target.closest('a');
            if (link) {
              event.preventDefault();
            }
            return false;
          },
        },
      },
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3, 4] },
        }),
        Link.configure({
          openOnClick: false,
          enableClickSelection: true,
          HTMLAttributes: {
            class: 'post-link',
            onclick: 'return false;',
          },
        }),
        Markdown.configure({
          html: true,
          transformPastedText: true,
          transformCopiedText: true,
        }),
        FoldBlock,
        CodeFigureBlock,
        ImageFigureBlock,
        RawHtmlBlock,
        // Give the clipboard router a handle on the host component so the image
        // branch can reuse uploadAndInsertImage().
        BlockPasteHandler.configure({ host: this }),
      ],
      content: '',
      onUpdate: () => {
        // Ignore programmatic content seeding (e.g. parseAndSetContent on
        // remount) so a mode round-trip doesn't spuriously mark the doc dirty.
        if (this._seeding) return;
        this.isDirty = true;
        this.status = 'Unsaved changes';
        this.requestUpdate();
        this.scheduleAutosave();
      },
      onSelectionUpdate: () => {
        if (this.editor) {
          const sel = this.editor.state.selection;
          if (sel.from !== this.lastSelFrom || sel.to !== this.lastSelTo) {
            this.isBubbleDismissed = false;
            this.lastSelFrom = sel.from;
            this.lastSelTo = sel.to;
          }
          if (this.editor.isActive('link')) {
            this.linkUrl = this.editor.getAttributes('link').href || '';
          }
        }
        this.requestUpdate();
        setTimeout(() => this.updateBubbleMenu(), 10);
      },
    });

    // Also trigger bubble update on mouseup and keyup within the editor
    container.addEventListener('mouseup', () => {
      setTimeout(() => this.updateBubbleMenu(), 20);
    });
    container.addEventListener('keyup', () => {
      setTimeout(() => this.updateBubbleMenu(), 20);
    });

    // Drag-and-drop image upload (registered on window; tracked so destroyEditor can remove them)
    const onDragOver = e => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
        const canvas = this.querySelector('.editor-canvas');
        if (canvas) canvas.classList.add('dragover');
      }
    };

    const onDragLeave = e => {
      if (!e.relatedTarget || e.relatedTarget === document.documentElement) {
        const canvas = this.querySelector('.editor-canvas');
        if (canvas) canvas.classList.remove('dragover');
      }
    };

    const onDrop = async e => {
      const canvas = this.querySelector('.editor-canvas');
      if (canvas) canvas.classList.remove('dragover');

      const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
      if (files.length > 0) {
        e.preventDefault();
        for (const file of files) {
          await this.uploadAndInsertImage(file);
        }
      }
    };

    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    this._editorWindowHandlers = { onDragOver, onDragLeave, onDrop };

    this.status = 'Ready';
  }

  destroyEditor() {
    if (this._editorWindowHandlers) {
      window.removeEventListener('dragover', this._editorWindowHandlers.onDragOver);
      window.removeEventListener('dragleave', this._editorWindowHandlers.onDragLeave);
      window.removeEventListener('drop', this._editorWindowHandlers.onDrop);
      this._editorWindowHandlers = null;
    }
    if (this.editor) {
      this.editor.destroy();
      this.editor = null;
    }
    this.isEditingLink = false;
    this.isBubbleDismissed = false;
    const bubble = this.querySelector('#bubble-menu');
    if (bubble) bubble.style.display = 'none';
  }

  async uploadAndInsertImage(file) {
    if (!this.selectedPath) {
      alert('Please select or load a post before uploading images.');
      return;
    }

    this.status = `Uploading ${file.name}...`;
    this.errorMessage = '';
    try {
      const formData = new FormData();
      formData.append('path', this.selectedPath);
      formData.append('file', file);

      const res = await fetch('/__api/upload', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}: Upload failed`);
      const result = await res.json();

      const defaultAlt = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');

      if (this.editor) {
        this.editor
          .chain()
          .focus()
          .insertContent({
            type: 'imageFigure',
            attrs: {
              src: result.src,
              alt: defaultAlt,
              caption: '',
              wide: false,
            },
          })
          .run();
      }

      this.isDirty = true;
      this.status = `Uploaded ${result.filename} (${result.bytes} bytes)`;
      this.scheduleAutosave();
    } catch (err) {
      console.error('Image upload failed:', err);
      this.errorMessage = `Upload Error: ${err.message}`;
      this.status = 'Upload failed';
    }
  }

  updateBubbleMenu() {
    const bubble = this.querySelector('#bubble-menu');
    if (!bubble || !this.editor || this.mode !== 'visual') return;

    if (this.isBubbleDismissed) {
      bubble.style.display = 'none';
      return;
    }

    const { from, to, empty } = this.editor.state.selection;

    // Show menu if text is selected, or currently editing a link
    const shouldShow = !empty || this.isEditingLink;

    if (!shouldShow) {
      bubble.style.display = 'none';
      return;
    }

    // Determine target bounding rectangle from selection
    let rect = null;
    const domSel = window.getSelection();
    if (domSel && domSel.rangeCount > 0 && !domSel.getRangeAt(0).collapsed) {
      rect = domSel.getRangeAt(0).getBoundingClientRect();
    }

    if (!rect || (rect.width === 0 && rect.height === 0)) {
      try {
        const coords = this.editor.view.coordsAtPos(from);
        rect = new DOMRect(coords.left, coords.top, 1, coords.bottom - coords.top);
      } catch (e) {
        // Fallback
      }
    }

    if (!rect || (!rect.top && !rect.bottom)) {
      bubble.style.display = 'none';
      return;
    }

    bubble.style.display = 'flex';
    const bubbleWidth = bubble.offsetWidth || 260;
    const bubbleHeight = bubble.offsetHeight || 38;

    // Center horizontally on the selection, clamp to window margins
    let left = rect.left + rect.width / 2 - bubbleWidth / 2;
    left = Math.max(16, Math.min(left, window.innerWidth - bubbleWidth - 16));

    // Place 10px above selection; flip below if too close to sticky header
    let top = rect.top - bubbleHeight - 10;
    if (top < 70) {
      top = rect.bottom + 10;
    }

    bubble.style.left = `${Math.round(left)}px`;
    bubble.style.top = `${Math.round(top)}px`;
  }

  async fetchPosts() {
    this.status = 'Loading posts index...';
    const res = await fetch('/__api/posts');
    if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to load posts`);
    const data = await res.json();
    this.posts = Array.isArray(data) ? data : [];
    console.log(`Loaded ${this.posts.length} posts.`);

    const urlParams = new URLSearchParams(window.location.search);
    const queryPath = urlParams.get('path') || urlParams.get('post');
    if (queryPath) {
      this.selectedPath = queryPath;
      await this.loadPost(queryPath);
    } else if (this.posts.length > 0) {
      this.selectedPath = this.posts[0].path;
      await this.loadPost(this.selectedPath);
    } else {
      this.status = 'No posts found';
    }
  }

  async refreshPostsIndex() {
    try {
      const res = await fetch('/__api/posts');
      if (res.ok) {
        const data = await res.json();
        this.posts = Array.isArray(data) ? data : [];
      }
    } catch (_) {}
  }

  setupLiveReload() {
    try {
      const es = new EventSource('/__reload');
      es.addEventListener('reload', async () => {
        console.log('[editor-live-reload] Server change detected');
        await this.refreshPostsIndex();

        if (!this.selectedPath) return;

        try {
          const res = await fetch(`/__api/post?path=${encodeURIComponent(this.selectedPath)}`);
          if (!res.ok) return;
          const data = await res.json();

          // If the file content on disk matches what we already have, ignore (e.g. from our own save)
          if (!data.content || data.content === this.rawMarkdownContent) {
            return;
          }

          if (this.isDirty) {
            console.warn('[editor-live-reload] File changed on disk, but editor has unsaved changes.');
            this.status = '⚠️ External changes on disk (click to reload)';
            this.requestUpdate();
            return;
          }

          console.log(`[editor-live-reload] Auto-refreshing clean post from disk: ${this.selectedPath}`);
          this.rawMarkdownContent = data.content;
          this.parseAndSetContent(data.content);
          this.selectedPath = data.path || this.selectedPath;
          this.liveUrl = data.url || this.liveUrl;
          this.isDirty = false;
          this.status = 'Updated from disk';
          this.requestUpdate();
        } catch (err) {
          console.error('[editor-live-reload] Failed to update post:', err);
        }
      });
      es.addEventListener('error', () => {
        // SSE handles auto-reconnect
      });
    } catch (err) {
      console.error('[editor-live-reload] EventSource initialization failed:', err);
    }
  }

  toggleAutosave(enabled) {
    this.autosaveEnabled = !!enabled;
    localStorage.setItem('easy-blog-oven-autosave', String(this.autosaveEnabled));
    if (!this.autosaveEnabled && this.autosaveTimer) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    } else if (this.autosaveEnabled && this.isDirty) {
      this.scheduleAutosave();
    }
    this.requestUpdate();
  }

  scheduleAutosave() {
    if (!this.autosaveEnabled) return;
    if (this.autosaveTimer) {
      clearTimeout(this.autosaveTimer);
    }
    this.autosaveTimer = setTimeout(() => {
      if (this.isDirty && !this.loading && this.selectedPath && this.autosaveEnabled) {
        this.savePost(true);
      }
    }, this.autosaveDelayMs);
  }

  async loadPost(path) {
    if (this.autosaveTimer) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
    if (!path) return;
    this.loading = true;
    this.status = `Loading...`;
    this.errorMessage = '';

    try {
      const res = await fetch(`/__api/post?path=${encodeURIComponent(path)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} when reading post`);
      const data = await res.json();

      this.rawMarkdownContent = data.content || '';
      this.parseAndSetContent(data.content);
      this.selectedPath = data.path || path;
      this.liveUrl = data.url || '';
      this.isDirty = false;
      this.status = 'Loaded';
    } catch (err) {
      console.error('Load post failed:', err);
      this.errorMessage = `Load Failed: ${err.message}`;
      this.status = 'Error';
    } finally {
      this.loading = false;
    }
  }

  getEffectiveLiveUrl() {
    if (this.liveUrl) return this.liveUrl;
    const p = this.posts.find(item => item.path === this.selectedPath);
    if (p && p.url) return p.url;

    let clean = (this.selectedPath || '')
      .replace(/^content\/posts\//, '')
      .replace(/\/index\.md$/, '')
      .replace(/\.md$/, '')
      .replace(/^archives\//, '');

    const m = clean.match(/^(\d{4})\/(\d{4})-(\d{2})-(\d{2})-(.*)$/);
    if (m) {
      return `/${m[1]}/${m[3]}/${m[4]}/${m[5]}/`;
    }
    const m2 = clean.match(/^(\d{4})-(\d{2})-(\d{2})-(.*)$/);
    if (m2) {
      return `/${m2[1]}/${m2[2]}/${m2[3]}/${m2[4]}/`;
    }
    return `/${clean}/`;
  }

  parseAndSetContent(rawText) {
    let body = rawText;
    let fm = {};

    const match = rawText.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    if (match) {
      try {
        fm = yaml.load(match[1]) || {};
      } catch (e) {
        console.warn('Failed to parse YAML frontmatter:', e);
      }
      body = match[2];
    }

    this.rawFrontmatter = fm || {};

    let formDate = '';
    if (fm.date) {
      if (typeof fm.date === 'string' && fm.date.length >= 16) {
        // e.g. "2026-11-17 14:30:00 -0800" -> "2026-11-17T14:30"
        formDate = fm.date.slice(0, 10) + 'T' + fm.date.slice(11, 16);
      } else {
        try {
          formDate = new Date(fm.date).toISOString().slice(0, 16);
        } catch (_) {
          formDate = String(fm.date);
        }
      }
    }

    this.frontmatter = {
      title: fm.title || '',
      date: formDate,
      tags: Array.isArray(fm.tags) ? fm.tags : [],
      draft: typeof fm.draft === 'boolean' ? fm.draft : true,
      type: fm.type || 'entry',
    };

    if (this.editor) {
      this._seeding = true;
      try {
        this.editor.commands.setContent(body, false);
      } finally {
        this._seeding = false;
      }
    }
  }

  serializePost() {
    if (this.mode === 'markdown') {
      return this.rawMarkdownContent;
    }

    const bodyMarkdown = this.editor.storage.markdown.getMarkdown();

    // Preserve original date string if not modified by user in datetime-local input
    let outDate = this.frontmatter.date;
    if (this.rawFrontmatter && this.rawFrontmatter.date) {
      const origDateStr = String(this.rawFrontmatter.date);
      const origNormalized = origDateStr.slice(0, 10) + 'T' + origDateStr.slice(11, 16);
      if (this.frontmatter.date === origNormalized || this.frontmatter.date === origDateStr) {
        outDate = this.rawFrontmatter.date;
      }
    }

    const fmObj = {
      ...(this.rawFrontmatter || {}),
      title: this.frontmatter.title,
      date: outDate,
      tags: this.frontmatter.tags,
      type: this.frontmatter.type,
      draft: this.frontmatter.draft,
    };

    const yamlStr = yaml.dump(fmObj, { lineWidth: -1 }).trim();
    return `---\n${yamlStr}\n---\n\n${bodyMarkdown.trim()}\n`;
  }

  setMode(newMode) {
    if (this.mode === newMode) return;
    if (newMode === 'markdown') {
      // Snapshot the visual editor into raw markdown before its DOM is unmounted.
      if (this.editor) {
        this.rawMarkdownContent = this.serializePost();
      }
    }
    // The upcoming render swaps the canvas; updated() tears the old instance
    // down (markdown) or rebuilds + reseeds it (visual). See #71.
    this.mode = newMode;
    this.requestUpdate();
  }

  openLinkEdit() {
    if (!this.editor) return;
    this.isBubbleDismissed = false;
    if (this.editor.isActive('link')) {
      this.editor.chain().focus().extendMarkRange('link').run();
      this.linkUrl = this.editor.getAttributes('link').href || '';
    } else {
      this.linkUrl = '';
    }
    this.isEditingLink = true;
    this.requestUpdate();
    setTimeout(() => {
      this.updateBubbleMenu();
      const input = this.querySelector('.bubble-link-input');
      if (input) {
        input.focus();
        input.select();
      }
    }, 30);
  }

  dismissBubbleMenu() {
    this.isBubbleDismissed = true;
    this.isEditingLink = false;
    const bubble = this.querySelector('#bubble-menu');
    if (bubble) bubble.style.display = 'none';
    if (this.editor) this.editor.commands.focus();
    this.requestUpdate();
  }

  cancelLinkEdit() {
    this.dismissBubbleMenu();
  }

  setLink() {
    const url = (this.linkUrl || '').trim();
    if (url) {
      this.editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    } else {
      this.editor.chain().focus().extendMarkRange('link').unsetLink().run();
    }
    this.isEditingLink = false;
    this.requestUpdate();
    setTimeout(() => this.updateBubbleMenu(), 10);
  }

  unsetLink() {
    this.editor.chain().focus().extendMarkRange('link').unsetLink().run();
    this.isEditingLink = false;
    this.linkUrl = '';
    this.requestUpdate();
    setTimeout(() => this.updateBubbleMenu(), 10);
  }

  async savePost(isAuto = false) {
    if (this.autosaveTimer) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
    if (!this.selectedPath) return;
    this.status = isAuto ? 'Autosaving...' : 'Saving...';
    this.errorMessage = '';

    try {
      const fullContent = this.serializePost();
      const res = await fetch('/__api/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: this.selectedPath,
          content: fullContent,
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}: Save failed`);
      const result = await res.json();
      this.rawMarkdownContent = fullContent;
      this.isDirty = false;
      this.status = isAuto ? 'Autosaved' : `Saved (${result.bytes} bytes)`;
      this.requestUpdate();
    } catch (err) {
      console.error('Save failed:', err);
      this.errorMessage = `Save Error: ${err.message}`;
      this.status = 'Save error';
      this.requestUpdate();
    }
  }

  _onPostSelect(e) {
    const path = e.target.value;
    if (path && path !== this.selectedPath) {
      if (this.isDirty && !confirm('You have unsaved changes. Discard and switch?')) {
        e.target.value = this.selectedPath;
        return;
      }
      this.loadPost(path);
    }
  }

  _onFMChange(field, val) {
    this.frontmatter = { ...this.frontmatter, [field]: val };
    this.isDirty = true;
    this.status = 'Unsaved changes';
    this.scheduleAutosave();
  }

  _onRawMarkdownInput(e) {
    this.rawMarkdownContent = e.target.value;
    this.isDirty = true;
    this.status = 'Unsaved changes';
    this.scheduleAutosave();
  }

  render() {
    return html`
      <div class="editor-shell">
        <!-- Floating TipTap Bubble Menu -->
        <div id="bubble-menu" class="bubble-menu">
          ${this.isEditingLink
            ? html`
                <div class="bubble-link-panel">
                  <input
                    type="text"
                    class="bubble-link-input"
                    .value=${this.linkUrl}
                    @input=${e => (this.linkUrl = e.target.value)}
                    @keydown=${e => {
                      if (e.key === 'Enter') this.setLink();
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        this.dismissBubbleMenu();
                      }
                    }}
                    placeholder="https://..."
                  />
                  <button class="bubble-btn" @click=${this.setLink} title="Apply Link">✓</button>
                  <button class="bubble-btn" @click=${this.unsetLink} title="Remove Link">✕</button>
                  ${this.linkUrl
                    ? html`
                        <a
                          class="bubble-btn"
                          href="${this.linkUrl}"
                          target="_blank"
                          rel="noopener"
                          title="Open link in new tab"
                        >
                          ↗
                        </a>
                      `
                    : ''}
                </div>
              `
            : html`
                <button
                  class="bubble-btn ${this.editor?.isActive('bold') ? 'is-active' : ''}"
                  @click=${() => this.editor.chain().focus().toggleBold().run()}
                  title="Bold (Cmd+B)"
                >
                  <strong>B</strong>
                </button>
                <button
                  class="bubble-btn ${this.editor?.isActive('italic') ? 'is-active' : ''}"
                  @click=${() => this.editor.chain().focus().toggleItalic().run()}
                  title="Italic (Cmd+I)"
                >
                  <em>I</em>
                </button>
                <button
                  class="bubble-btn ${this.editor?.isActive('strike') ? 'is-active' : ''}"
                  @click=${() => this.editor.chain().focus().toggleStrike().run()}
                  title="Strikethrough"
                >
                  <s>S</s>
                </button>
                <button
                  class="bubble-btn ${this.editor?.isActive('code') ? 'is-active' : ''}"
                  @click=${() => this.editor.chain().focus().toggleCode().run()}
                  title="Inline Code"
                >
                  &lt;&gt;
                </button>
                <div class="bubble-divider"></div>
                <button
                  class="bubble-btn ${this.editor?.isActive('link') ? 'is-active' : ''}"
                  @click=${this.openLinkEdit}
                  title="Link (Cmd+K)"
                >
                  🔗
                </button>
                <div class="bubble-divider"></div>
                <button
                  class="bubble-btn"
                  @click=${() => this.editor.chain().focus().unsetAllMarks().clearNodes().run()}
                  title="Clear Formatting"
                >
                  ✕
                </button>
              `}
        </div>

        <!-- Top Sticky Header -->
        <header class="editor-header">
          <div class="editor-header-left">
            <span class="editor-title-badge">Easy-Blog Oven</span>
            <select class="post-select" @change=${this._onPostSelect}>
              ${this.posts.length === 0
                ? html`<option value="">Loading posts...</option>`
                : this.posts.map(
                    p => html`
                      <option value=${p.path} ?selected=${p.path === this.selectedPath}>
                        ${p.draft ? '[DRAFT] ' : ''}${p.title || p.slug || p.path}
                      </option>
                    `
                  )}
            </select>

            <!-- Mode Toggle -->
            <div class="mode-toggle">
              <button
                class="mode-btn ${this.mode === 'visual' ? 'active' : ''}"
                @click=${() => this.setMode('visual')}
              >
                Visual
              </button>
              <button
                class="mode-btn ${this.mode === 'markdown' ? 'active' : ''}"
                @click=${() => this.setMode('markdown')}
              >
                Raw Markdown
              </button>
            </div>
          </div>

          <div class="editor-header-right">
            <span
              class="status-indicator ${this.isDirty ? 'dirty' : 'saved'}"
              style="cursor: pointer;"
              title="Click to reload post from disk"
              @click=${() => {
                if (this.selectedPath) {
                  if (!this.isDirty || confirm('Discard local edits and reload post from disk?')) {
                    this.loadPost(this.selectedPath);
                  }
                }
              }}
            >${this.status}</span>
            <label
              class="btn btn-secondary"
              style="cursor: pointer; display: inline-flex; align-items: center; gap: 0.35rem;"
              title="Upload image to current post bundle"
            >
              <span>🖼️ Add Image</span>
              <input
                type="file"
                accept="image/*"
                style="display: none;"
                @change=${e => {
                  const file = e.target.files?.[0];
                  if (file) {
                    this.uploadAndInsertImage(file);
                    e.target.value = '';
                  }
                }}
              />
            </label>
            <!-- Combined Autosave Toggle / Manual Save -->
            <div class="save-control-group">
              <label
                class="autosave-pill ${this.autosaveEnabled ? 'active' : ''}"
                title="${this.autosaveEnabled
                  ? 'Autosave is ON (saves 2s after typing). Click to turn off.'
                  : 'Autosave is OFF. Click to turn on.'}"
              >
                <input
                  type="checkbox"
                  style="display: none;"
                  .checked=${this.autosaveEnabled}
                  @change=${e => this.toggleAutosave(e.target.checked)}
                />
                <span>${this.autosaveEnabled ? '⚡ Autosave' : 'Autosave Off'}</span>
              </label>
              ${!this.autosaveEnabled
                ? html`
                    <button
                      class="btn ${this.isDirty ? 'btn-save-dirty' : ''}"
                      @click=${() => this.savePost(false)}
                      ?disabled=${this.loading}
                      title="Save changes to disk (Cmd+S)"
                    >
                      Save (Cmd+S)
                    </button>
                  `
                : ''}
            </div>
            ${this.selectedPath
              ? html`
                  <a
                    class="btn btn-secondary"
                    href="${this.getEffectiveLiveUrl()}"
                    target="_blank"
                  >
                    View Live Post ↗
                  </a>
                `
              : ''}
          </div>
        </header>

        ${this.errorMessage
          ? html`
              <div style="background: #f87171; color: #7f1d1d; padding: 0.75rem 1.5rem; font-weight: bold; border-bottom: 1px solid #b91c1c;">
                ${this.errorMessage}
              </div>
            `
          : ''}

        <!-- Main Editing Canvas -->
        <section class="main editor-container">
          ${this.mode === 'markdown'
            ? html`
                <div class="raw-markdown-container">
                  <textarea
                    class="raw-markdown-textarea"
                    .value=${this.rawMarkdownContent}
                    @input=${this._onRawMarkdownInput}
                    placeholder="Enter raw markdown here..."
                  ></textarea>
                </div>
              `
            : html`
                <div class="editor-canvas">
                  <!-- Authentic Post Header directly in the post grid -->
                  <header class="editor-post-header content-grid">
                    <div class="header-time-row">
                      <input
                        type="datetime-local"
                        class="header-date-input"
                        .value=${this.frontmatter.date}
                        @input=${e => this._onFMChange('date', e.target.value)}
                        title="Click to change publication date/time"
                      />
                      <label class="header-draft-badge ${this.frontmatter.draft ? 'is-draft' : ''}">
                        <input
                          type="checkbox"
                          style="display: none;"
                          .checked=${this.frontmatter.draft}
                          @change=${e => this._onFMChange('draft', e.target.checked)}
                        />
                        ${this.frontmatter.draft ? '● Draft' : '✓ Published'}
                      </label>
                    </div>

                    <h1
                      class="title editor-title-field"
                      contenteditable="true"
                      @blur=${e => this._onFMChange('title', e.target.innerText.trim())}
                      @keydown=${e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.target.blur();
                        }
                      }}
                      title="Click to edit post title"
                    >
                      ${this.frontmatter.title || 'Untitled Post'}
                    </h1>

                    <div class="editor-tags-field">
                      <span style="opacity: 0.6; font-size: 0.85em;"></span>
                      <input
                        type="text"
                        class="editor-tags-input"
                        .value=${this.frontmatter.tags.join(', ')}
                        @input=${e =>
                          this._onFMChange(
                            'tags',
                            e.target.value
                              .split(',')
                              .map(t => t.trim())
                              .filter(Boolean)
                          )}
                        placeholder="add tags (comma separated)..."
                      />
                    </div>
                  </header>

                  <!-- ProseMirror / TipTap Document Root -->
                  <div class="tiptap-wrapper">
                    <div id="editor-target"></div>
                  </div>
                </div>
              `}
        </section>
      </div>
    `;
  }
}

customElements.define('blog-editor', BlogEditor);
