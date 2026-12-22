/**
 * Minimal, dependency-free HTML highlighter for the read-only code view.
 * Output is escaped HTML where comments, tags, attributes, attribute values and
 * CSS/JS keywords each get their own span class.
 */

const JS_KEYWORDS =
  /\b(?:const|let|var|function|return|if|else|for|while|new|class|await|async|try|catch|finally|typeof|this|true|false|null|undefined)\b/g;

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const wrap = (className: string, value: string): string =>
  `<span class="tok-${className}">${escapeHtml(value)}</span>`;

function highlightScript(source: string): string {
  let out = '';
  let cursor = 0;
  const tokenPattern = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(source)) !== null) {
    out += highlightKeywords(source.slice(cursor, match.index));
    const token = match[0];
    out += token.startsWith('//') || token.startsWith('/*')
      ? wrap('comment', token)
      : wrap('string', token);
    cursor = match.index + token.length;
  }
  return out + highlightKeywords(source.slice(cursor));
}

function highlightKeywords(source: string): string {
  return escapeHtml(source).replace(JS_KEYWORDS, (word) => `<span class="tok-keyword">${word}</span>`);
}

function highlightCss(source: string): string {
  let out = '';
  let cursor = 0;
  const tokenPattern = /(\/\*[\s\S]*?\*\/)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(source)) !== null) {
    out += escapeHtml(source.slice(cursor, match.index));
    out += wrap('comment', match[0]);
    cursor = match.index + match[0].length;
  }
  return out + escapeHtml(source.slice(cursor));
}

function highlightTag(tag: string): string {
  const match = tag.match(/^<(\/?)([a-zA-Z][\w:-]*)([\s\S]*?)(\/?)>$/);
  if (!match) return escapeHtml(tag);

  const [, slash, name, attrs, selfClose] = match;
  const attrPattern = /([\w:-]+)(\s*=\s*)("[^"]*"|'[^']*')?/g;
  let attrHtml = '';
  let cursor = 0;
  let attrMatch: RegExpExecArray | null;

  while ((attrMatch = attrPattern.exec(attrs)) !== null) {
    attrHtml += escapeHtml(attrs.slice(cursor, attrMatch.index));
    const [full, attrName, eq, value] = attrMatch;
    attrHtml += wrap('attr', attrName);
    if (value) {
      attrHtml += escapeHtml(eq) + wrap('string', value);
    } else if (eq) {
      attrHtml += escapeHtml(eq);
    }
    cursor = attrMatch.index + full.length;
  }
  attrHtml += escapeHtml(attrs.slice(cursor));

  return `${wrap('punct', `<${slash}`)}${wrap('tag', name)}${attrHtml}${wrap('punct', `${selfClose}>`)}`;
}

function highlightMarkup(source: string): string {
  const pattern = /(<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/?[a-zA-Z][^>]*>)/g;
  return source
    .split(pattern)
    .map((segment) => {
      if (!segment) return '';
      if (segment.startsWith('<!--')) return wrap('comment', segment);
      if (/^<!DOCTYPE/i.test(segment)) return wrap('doctype', segment);
      if (segment.startsWith('<')) return highlightTag(segment);
      return escapeHtml(segment);
    })
    .join('');
}

export function highlightSource(path: string, content: string): string {
  if (/\.(jsx?|json)$/.test(path)) return highlightScript(content);
  if (path.endsWith('.css')) return highlightCss(content);
  return highlightHtml(content);
}

export function highlightHtml(source: string): string {
  if (!source) return '';

  return source
    .split(/(<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>)/gi)
    .map((part) => {
      const block = part.match(/^<(style|script)([^>]*)>([\s\S]*)<\/\1>$/i);
      if (block) {
        const [full, tagName, , inner] = block;
        const open = full.slice(0, full.indexOf('>') + 1);
        const close = `</${tagName}>`;
        const body = tagName.toLowerCase() === 'style' ? highlightCss(inner) : highlightScript(inner);
        return highlightTag(open) + body + wrap('tag', close);
      }
      return highlightMarkup(part);
    })
    .join('');
}
