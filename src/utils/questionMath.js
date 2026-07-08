import katex from "katex";

const SUBSCRIPT_DIGITS = {
  "\u2080": "0",
  "\u2081": "1",
  "\u2082": "2",
  "\u2083": "3",
  "\u2084": "4",
  "\u2085": "5",
  "\u2086": "6",
  "\u2087": "7",
  "\u2088": "8",
  "\u2089": "9",
};

const SUPERSCRIPT_DIGITS = {
  "\u2070": "0",
  "\u2071": "1",
  "\u00B2": "2",
  "\u00B3": "3",
  "\u2074": "4",
  "\u2075": "5",
  "\u2076": "6",
  "\u2077": "7",
  "\u2078": "8",
  "\u2079": "9",
};

const UNICODE_TO_LATEX = {
  "\u03B8": "\\theta",
  "\u03C0": "\\pi",
  "\u222B": "\\int",
  "\u2202": "\\partial",
  "\u221A": "\\sqrt",
  "\u03B2": "\\beta",
  "\u0393": "\\Gamma",
  "\u221E": "\\infty",
  "\u00B1": "\\pm",
  "\u00B7": "\\cdot",
  "\u00D7": "\\times",
  "\u2264": "\\leq",
  "\u2265": "\\geq",
  "\u2260": "\\neq",
  "\u1AB2": "\\infty",
  "\u02E3": "^x",
  "\u02B8": "^y",
  "\u207F": "^n",
  "\u1D43": "^a",
  "\u1D47": "^b",
  "\u1D49": "^e",
  "\u207B": "^{-}",
  "\u1D62": "_i",
  "\u1D63": "_r",
};

const TRIG_FUNCS = ["sin", "cos", "tan", "sec", "csc", "cot", "log", "ln", "exp"];

const LATEX_COMMAND =
  /\\(?:int|frac|sin|cos|tan|sec|csc|cot|log|ln|exp|sqrt|partial|theta|pi|beta|Gamma|infty|cdot|times|pm|leq|geq|neq|left|right)\b/;

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function mapDigitRun(chars, table) {
  return [...chars].map((char) => table[char] ?? char).join("");
}

function replaceUnicodeFractionExponents(text) {
  const supChars = Object.keys(SUPERSCRIPT_DIGITS).join("");
  const pattern = new RegExp(`([${supChars}]+)/([${supChars}]+)`, "g");
  return text.replace(pattern, (_, numerator, denominator) => {
    const num = mapDigitRun(numerator, SUPERSCRIPT_DIGITS);
    const den = mapDigitRun(denominator, SUPERSCRIPT_DIGITS);
    return `^{${num}/${den}}`;
  });
}

function replaceUnicodeIntegralLimits(text) {
  const subChars = Object.keys(SUBSCRIPT_DIGITS).join("");
  const supChars = Object.keys(SUPERSCRIPT_DIGITS).join("");
  const infinity = "\u221E\u1AB2";
  const pattern = new RegExp(`\u222B([${subChars}]+)([${supChars}${infinity}]+)?`, "g");

  return text.replace(pattern, (_, lowerRaw, upperRaw) => {
    const lower = mapDigitRun(lowerRaw, SUBSCRIPT_DIGITS);
    if (!upperRaw) return `\\int_{${lower}}`;

    const upper =
      upperRaw === "\u1AB2" || upperRaw === "\u221E"
        ? "\\infty"
        : mapDigitRun(upperRaw, SUPERSCRIPT_DIGITS);
    return `\\int_{${lower}}^{${upper}}`;
  });
}

function replaceUnicodeExponential(text) {
  const supChars = Object.keys(SUPERSCRIPT_DIGITS).join("");
  const supLetters = "\u02E3\u02B8\u207F\u1D43\u1D47\u1D49";
  const pattern = new RegExp(`e\u207B([${supChars}${supLetters}]+)`, "g");
  return text.replace(pattern, (_, exponentRaw) => {
    let exponent = exponentRaw;
    for (const [symbol, digit] of Object.entries(SUPERSCRIPT_DIGITS)) {
      exponent = exponent.split(symbol).join(digit);
    }
    for (const [symbol, latex] of Object.entries(UNICODE_TO_LATEX)) {
      if (latex.startsWith("^")) {
        exponent = exponent.split(symbol).join(latex.slice(1));
      }
    }
    return `e^{-${exponent}}`;
  });
}

function replaceUnicodeMath(text) {
  let out = text;
  for (const [symbol, latex] of Object.entries(UNICODE_TO_LATEX)) {
    out = out.split(symbol).join(latex);
  }

  for (const [symbol, digit] of Object.entries(SUBSCRIPT_DIGITS)) {
    out = out.split(symbol).join(`_${digit}`);
  }

  for (const [symbol, digit] of Object.entries(SUPERSCRIPT_DIGITS)) {
    if (symbol === "\u00B2" || symbol === "\u00B3") continue;
    out = out.split(symbol).join(`^${digit}`);
  }

  return out;
}

function isMostlyLatex(text) {
  return LATEX_COMMAND.test(text);
}

function repairMalformedLatex(text) {
  let latex = text;

  latex = latex.replace(/\\\\(?=[a-zA-Z])/g, "\\");
  latex = latex.replace(/\\(sin|cos|tan|sec|csc|cot)\^\{\{-1\}\}/g, "\\$1^{-1}");
  latex = latex.replace(
    /e\^\{\(a\s+\\sin\^{-1\}\}+\s*x\)\}/g,
    "e^{a\\sin^{-1} x}",
  );
  latex = latex.replace(/\{\{+/g, "{");
  latex = latex.replace(/\^\{\{(\d+)\}\}/g, "^{$1}");
  latex = latex.replace(/\\int_(\d+)\^\{(\d+)\}\}/g, "\\int_$1^{$2}");
  latex = latex.replace(/\^\{([^}]*)\/\}\^\{(\d+)\}/g, "^{$1/$2}");
  latex = latex.replace(/\^\{([^}]*)\/\}\^(\d+)/g, "^{$1/$2}");
  latex = latex.replace(/\^\{\(([^()\\]+)\)\}/g, "^{$1}");
  latex = latex.replace(/\^{-?\}\^\{(\d+)\}\^\{([^}]+)\}/g, "^{-$1$2}");
  latex = latex.replace(/\^{-?\}\^\{(\d+)\}\^([A-Za-z0-9]+)/g, "^{-$1$2}");
  latex = latex.replace(/\^{-([^}]+)\}\^\{(\d+)\}\^\{([^}]+)\}/g, "^{$1$2$3}");
  latex = latex.replace(/\\int_\{(\d+)\}\^\{\\infty\}/g, "\\int_$1^{\\infty}");
  latex = latex.replace(/\\int_\{(\d+)\}\^\\infty/g, "\\int_$1^{\\infty}");
  latex = latex.replace(/\\int_\{(\d+)\}\^\{(\d+)\}/g, "\\int_$1^{$2}");
  latex = latex.replace(/\\int_(\d+)\^\{(\d+)\}/g, "\\int_$1^{$2}");
  latex = latex.replace(/\\int_(\d+)\^(\d+)/g, "\\int_$1^{$2}");
  latex = latex.replace(/\\int_\{(\d+)\}\^\{\(([^()\\]+)\)\}/g, "\\int_$1^{$2}");
  latex = latex.replace(/\\int_(\d+)\^\{\(([^()\\]+)\)\}/g, "\\int_$1^{$2}");
  latex = latex.replace(/\\int_(\d+)\^\(([^()\\]+)\)/g, "\\int_$1^{$2}");
  latex = latex.replace(/\\cos\^(\{[^}]+\}|[^\s]+)\s+([a-zA-Z0-9]+)/g, "\\cos^{$1} $2");
  latex = latex.replace(/\\sin\^(\{[^}]+\}|[^\s]+)\s+([a-zA-Z0-9]+)/g, "\\sin^{$1} $2");
  latex = latex.replace(/\\frac\{d(\^\{?\d+\}?)y\}\{dx\^\}\{(\d+)\}/g, "\\frac{d$1y}{dx^{$2}}");
  latex = latex.replace(/\\sqrt\{\(([^()\\]+)\)\}/g, "\\sqrt{$1}");
  // Gemini sometimes emits ^{\(\sqrt{expr}}) without the closing `}`.
  latex = latex.replace(
    /\^\{\(\\sqrt\{((?:[^{}]|\{[^{}]*\})*)\}\)(?=\s|[,.]|$)/g,
    "^{\\sqrt{$1}}",
  );
  latex = latex.replace(/\\int_\{(\d+)\}/g, "\\int_$1");
  for (const fn of TRIG_FUNCS) {
    latex = latex.replace(new RegExp(`\\\\${fn}\\^{-1\\}\\}`, "g"), `\\${fn}^{-1}`);
  }

  return latex.replace(/\s+/g, " ").trim();
}

const LEAD_IN_EQUATION =
  /^(Show that|Prove that|Prove|Obtain that|Verify that|Show|Evaluate|Solve)\s*:?\s*(.+?)([.?!]?\s*)$/i;

const IF_THEN_PROVE =
  /^If\s+(.+?),?\s+then prove that\s+(.+?)([.?!]?\s*)$/i;

const IF_FIND =
  /^If\s+(.+?),\s*find\s+(.+?)([.?!]?\s*)$/i;

function stripQuestionLabel(text) {
  return String(text).trim().replace(/^[a-z]\.\s+/i, "");
}

function splitStatementBlock(text) {
  const trimmed = stripQuestionLabel(text);

  const ifProveMatch = trimmed.match(IF_THEN_PROVE);
  if (ifProveMatch) {
    const condition = ifProveMatch[1].trim();
    const equation = ifProveMatch[2].trim();
    if (!looksLikeMath(condition) && !looksLikeMath(equation)) return null;

    return {
      type: "if-prove",
      condition,
      equation,
      trailing: ifProveMatch[3] ?? "",
    };
  }

  const ifFindMatch = trimmed.match(IF_FIND);
  if (ifFindMatch) {
    const assignments = ifFindMatch[1].trim();
    const target = ifFindMatch[2].trim();
    if (!looksLikeMath(assignments) && !looksLikeMath(target)) return null;

    return {
      type: "if-find",
      assignments,
      target,
      trailing: ifFindMatch[3] ?? "",
    };
  }

  const leadMatch = trimmed.match(LEAD_IN_EQUATION);
  if (!leadMatch) return null;

  const equation = leadMatch[2].trim();
  if (!looksLikeMath(equation)) return null;

  return {
    type: "lead-in",
    leadIn: leadMatch[1],
    equation,
    trailing: leadMatch[3] ?? "",
  };
}

function leadInLabel(leadIn) {
  if (/^evaluate$/i.test(leadIn)) return "\\text{Evaluate: }";
  if (/^solve$/i.test(leadIn)) return "\\text{Solve: }";
  return `\\text{${leadIn}} `;
}

function prepareStatementLatex(block) {
  if (block.type === "lead-in") {
    const equation = prepareEquationLatex(block.equation);
    return `${leadInLabel(block.leadIn)}${equation}`;
  }

  if (block.type === "if-prove") {
    const condition = prepareEquationLatex(block.condition);
    const equation = prepareEquationLatex(block.equation);
    return `\\text{If } ${condition} \\text{ then prove that } ${equation}`;
  }

  if (block.type === "if-find") {
    const assignments = prepareEquationLatex(block.assignments);
    const target = prepareEquationLatex(block.target);
    return `\\text{If } ${assignments} \\text{, find } ${target}`;
  }

  return null;
}

function wrapStatementHtml(mathHtml, trailing = "") {
  return `<span class="question-math-line">${mathHtml}${escapeHtml(trailing)}</span>`;
}

function replaceDerivativeFractions(text) {
  let latex = text;

  latex = latex.replace(/\bd\^\{(\d+)\}y\s*\/\s*dx\^\{(\d+)\}/gi, "\\frac{d^{$1}y}{dx^{$2}}");
  latex = latex.replace(/\bd\^(\d+)y\s*\/\s*dx\^(\d+)/gi, "\\frac{d^$1y}{dx^$2}");
  latex = latex.replace(/\bd\^\{(\d+)\}([a-zA-Z])\s*\/\s*d([a-zA-Z])\^\{(\d+)\}/gi, "\\frac{d^{$1}$2}{d$3^{$4}}");
  latex = latex.replace(/\bd\^(\d+)([a-zA-Z])\s*\/\s*d([a-zA-Z])\^(\d+)/gi, "\\frac{d^$1$2}{d$3^$4}");
  latex = latex.replace(/\bdy\s*\/\s*dx\b/gi, "\\frac{dy}{dx}");
  latex = latex.replace(/\bd([a-zA-Z])\s*\/\s*dx\b/gi, "\\frac{d$1}{dx}");

  return latex;
}

function prepareEquationLatex(equation) {
  return normalizeExamNotationToLatex(equation.replace(/\s+/g, " ").trim());
}

function normalizeExamNotationToLatex(text) {
  let latex = text.trim();

  if (!isMostlyLatex(latex)) {
    latex = replaceUnicodeFractionExponents(latex);
    latex = replaceUnicodeExponential(latex);
    latex = replaceUnicodeIntegralLimits(latex);
    latex = replaceUnicodeMath(latex);
  }

  for (const fn of TRIG_FUNCS) {
    latex = latex.replace(new RegExp(`\\b${fn}\\^-1\\b`, "g"), `\\${fn}^{-1}`);
    latex = latex.replace(new RegExp(`\\b${fn}\\^(\\{[^}]+\\}|[^\\s]+)`, "g"), `\\${fn}^{$1}`);
    latex = latex.replace(new RegExp(`\\b${fn}\\b(?=[\\s\\d(])`, "g"), `\\${fn}`);
  }

  latex = replaceDerivativeFractions(latex);

  latex = latex.replace(/\^(\([^)]+\))/g, "^{$1}");
  latex = latex.replace(/\^(\{[^}]+\})/g, (match) => match);
  latex = latex.replace(/(?<!\^)\^(\d+|[A-Za-z])(?![A-Za-z0-9])/g, "^{$1}");
  latex = latex.replace(/_(\([^)]+\))/g, "_{$1}");
  latex = latex.replace(/_(\{[^}]+\})/g, (match) => match);
  latex = latex.replace(/(?<!\\[a-zA-Z])_(?!\{)([A-Za-z0-9+\-/]+)/g, "_{$1}");
  latex = latex.replace(/\\int_(\{[^}]+\}|[^\\s^]+)\^\(([^)]+)\)/g, "\\int_$1^{$2}");
  latex = latex.replace(
    /\(\\partial\s+([^/]+?)\s*\/\s*\\partial\s+([^)]+?)\)/g,
    "\\left(\\frac{\\partial $1}{\\partial $2}\\right)",
  );
  latex = latex.replace(
    /\\partial\s+([^/]+?)\s*\/\s*\\partial\s+([A-Za-z0-9]+)/g,
    "\\frac{\\partial $1}{\\partial $2}",
  );
  latex = latex.replace(/\\partial(?=[A-Za-z])/g, "\\partial ");
  latex = latex.replace(/\blog\s+u\b/g, "\\log u");
  latex = latex.replace(
    /\bJ\s*\(\s*\(([^)]+)\)\s*\/\s*\(([^)]+)\)\s*\)/gi,
    "J\\left(\\frac{$1}{$2}\\right)",
  );
  latex = latex.replace(
    /\bJ\s*\(\s*([^/()]+?)\s*\/\s*([^)]+)\s*\)/gi,
    "J\\left(\\frac{$1}{$2}\\right)",
  );
  latex = latex.replace(/\b(\d+)\s*\/\s*\(([^)]+)\)/g, "\\frac{$1}{$2}");
  latex = latex.replace(/\\sqrt(\([^)]+\))/g, "\\sqrt{$1}");
  latex = latex.replace(/\\sqrt\s+([A-Za-z0-9+\-]+)/g, "\\sqrt{$1}");
  latex = latex.replace(/\s+dy\s+dx(?=\s|[,.]|$)/gi, " \\, dy \\, dx");
  latex = latex.replace(/\s+dx\s+dy\s+dz(?=\s|[,.]|$)/gi, " \\, dx \\, dy \\, dz");

  return repairMalformedLatex(latex);
}

function renderLatex(latex, displayMode = false) {
  const options = { throwOnError: false, displayMode, strict: "ignore" };

  const tryRender = (input) => {
    try {
      const html = katex.renderToString(input, options);
      return html.includes("katex-error") ? null : html;
    } catch {
      return null;
    }
  };

  return (
    tryRender(latex) ??
    tryRender(repairMalformedLatex(latex)) ??
    escapeHtml(latex)
  );
}

function looksLikeMath(text) {
  return (
    LATEX_COMMAND.test(text) ||
    /[\^_]|∫|∂|θ|π|√|β|Γ|dy\/dx|\(D[\^²³\d]|\d+\/\(|[a-zA-Z]\s*\+\s*ib\b|=/.test(text)
  );
}

const PROSE_AFTER_MATH =
  /\s+(?:at|where|and also|then prove that|then|for|when|if|such that|represent them|on an|and find|also find|where n is)\b/i;

const MATH_PATTERNS = [
  /\\int[^.]+?\s+dy\s+dx/gi,
  /\\int[^.]+?\s+dx\s+dy\s+dz/gi,
  /\\int[^.]+?\s+d[xxyz]\b/gi,
  /∫[^,.;?]+?(?:\s+dy\s+dx|\s+d[xxyz]\b)/gi,
  /\d+\/\([^)]+\)(?:\s*[+\-]\s*\d+\/\([^)]+\))*/g,
  /a\s*\+\s*ib(?:\s*,\s*\d+\/\([^)]+\)(?:\s*[+\-]\s*\d+\/\([^)]+\))*)?/gi,
  /(?:\([^)]+\)\^[\w{]+(?:\s*[+\-]\s*)+)+\s*=\s*[^.?!]+/g,
  /\(D[\^²³\d][^)]*\)\s*y\s*=\s*[^,.?]+/gi,
  /\bdy\/dx\b[^,.?]*/gi,
  /\bd[\d\u00B2\u00B3]*y\/dx[\d\u00B2\u00B3]*\b[^,.?]*/gi,
  /\be\^\([^)]+\)/gi,
  /\([^)]+\)\^[^,\s;.]+(?:\s*[+\-]\s*\([^)]+\)\^[^,\s;.]+)*/g,
  /\([^)]+\)_[\{][^}]+\}(?:\s*[+\-]\s*\([^)]+\)_[\{][^}]+\})*/g,
  /(?<![\\a-zA-Z])[a-zA-Z]\^\([^)]+\)/g,
  /(?<![\\a-zA-Z])[a-zA-Z]\^[\w{]+/g,
  /(?<![\\a-zA-Z])[a-zA-Z]_[\{][^}]+\}/g,
  /(?<![\\a-zA-Z])[a-zA-Z]\s*=\s*(?:\([^)]*\)|[^,.;?]+?)(?=\s+(?:at|where|and|then|for|when|if|on|or|which|and also|such that)\b|[,.;?]|$)/gi,
  /[\u03B8\u03C0]\s*=\s*[^,.;?]+/g,
  /(?:\([^)]+\)|[a-zA-Z0-9]+)(?:\^[\w({]+|_[\w({]+|[+\-]\s*)+[^.?,]*=\s*[^,.?]+/g,
  /J\([^)]+\)/g,
  /I_[a-zA-Z]\s*=\s*[^.?,]+/g,
  /β\([^)]+\)\s*=\s*[^.?,]+/gi,
  /Γ\([^)]+\)[^,.?]+/g,
  /x\s*\/\s*\([^)]+\)/g,
];

function findMathSpans(text) {
  const spans = [];

  for (const pattern of MATH_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags);
    let match;
    while ((match = regex.exec(text)) !== null) {
      let value = match[0].trim();
      if (!value || !looksLikeMath(value)) continue;

      const proseBreak = value.search(PROSE_AFTER_MATH);
      if (proseBreak > 0) {
        value = value.slice(0, proseBreak).trim();
      }

      spans.push({
        start: match.index,
        end: match.index + value.length,
        value,
      });
    }
  }

  if (spans.length === 0) return [];

  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const span of spans) {
    const prev = merged[merged.length - 1];
    if (!prev) {
      merged.push(span);
      continue;
    }
    if (span.start >= prev.end) {
      merged.push(span);
      continue;
    }
    if (span.end <= prev.end) continue;
    if (span.start < prev.end) {
      merged.push({ ...span, start: prev.end, value: text.slice(prev.end, span.end).trim() });
    }
  }

  return merged.filter((span) => span.value && looksLikeMath(span.value));
}

export function renderQuestionMathHtml(text) {
  if (!text) return "";

  const raw = String(text);
  if (!looksLikeMath(raw)) {
    return escapeHtml(raw).replace(/\n/g, "<br />");
  }

  const statement = splitStatementBlock(raw);
  if (statement) {
    const latex = prepareStatementLatex(statement);
    const mathHtml = renderLatex(latex, false);
    if (mathHtml.includes('class="katex"')) {
      return wrapStatementHtml(mathHtml, statement.trailing);
    }
  }

  const spans = findMathSpans(raw);
  if (spans.length === 0) {
    return escapeHtml(raw).replace(/\n/g, "<br />");
  }

  let html = "";
  let cursor = 0;

  for (const span of spans) {
    if (span.start > cursor) {
      html += escapeHtml(raw.slice(cursor, span.start)).replace(/\n/g, "<br />");
    }

    const latex = normalizeExamNotationToLatex(span.value);
    html += renderLatex(latex, false);
    cursor = span.end;
  }

  if (cursor < raw.length) {
    html += escapeHtml(raw.slice(cursor)).replace(/\n/g, "<br />");
  }

  return html;
}

export function questionTextHasMath(text) {
  return looksLikeMath(text ?? "");
}
