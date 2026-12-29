// Plain functions with no Cloudflare parts, so they are easy to unit test.

const SIGNALS = [
  ["Out of memory", /out of memory|oom-?kill|oomkilled|exit code 137/i],
  ["Crash or restart loop", /crashloopbackoff|back-off restarting|segfault|panic:|core dumped/i],
  ["Disk full", /no space left on device|disk pressure|quota exceeded/i],
  ["Connection failure", /connection (refused|reset|timed out)|no route to host|broken pipe|ECONNREFUSED|ETIMEDOUT/i],
  ["DNS failure", /name or service not known|temporary failure in name resolution|NXDOMAIN|SERVFAIL|no such host/i],
  ["TLS or certificate problem", /certificate (has )?expired|x509|tls handshake|ssl_error/i],
  ["Permission denied", /permission denied|access denied|forbidden|unauthori[sz]ed/i],
  ["Image pull failure", /imagepullbackoff|errimagepull|manifest unknown/i],
  ["Upstream error or timeout", /\b50[0234]\b|upstream timed out|bad gateway|gateway time-?out/i],
  ["Too many open files or sockets", /too many open files|cannot assign requested address|EMFILE/i],
];

const LOG_LINE =
  /^\s*(\d{4}-\d\d-\d\d|\w{3}\s+\d{1,2}\s\d\d:|\[|\d{1,3}(\.\d{1,3}){3}\s)|\b(ERROR|WARN(ING)?|FATAL|CRITICAL|INFO|Warning|Killed)\b/;

/** Three or more lines, with at least two shaped like log lines, count as a log. */
export function looksLikeLogs(text) {
  const lines = text.split("\n").filter((l) => l.trim());
  return lines.length >= 3 && lines.filter((l) => LOG_LINE.test(l)).length >= 2;
}

/** Hide common secrets before anything is stored or sent to the model. */
export function redact(text) {
  return text
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[PRIVATE KEY]")
    .replace(/\b(AKIA|ASIA)[A-Z0-9]{16}\b/g, "[AWS KEY]")
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[JWT]")
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, "$1 [SECRET]")
    .replace(/:\/\/[^\s:/@]+:[^\s@]+@/g, "://[CREDENTIALS]@")
    .replace(/\b([\w-]*(?:password|passwd|secret|token|api[_-]?key))(["']?\s*[=:]\s*["']?)[^\s"',;&]+/gi, "$1$2[SECRET]")
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, "[EMAIL]");
}

/** Fixed rules find known failure patterns, so the model starts from facts. */
export function extractSignals(log) {
  const lines = log.split("\n");
  const found = [];
  for (const [name, pattern] of SIGNALS) {
    const hits = lines.map((text, i) => ({ line: i + 1, text: text.trim() })).filter((l) => pattern.test(l.text));
    if (hits.length) found.push({ name, count: hits.length, firstLine: hits[0].line, examples: hits.slice(0, 3) });
  }
  return found.sort((a, b) => a.firstLine - b.firstLine);
}

/** Keep the model input small: every signal line with its neighbours, plus the end of the log. */
export function selectLines(log, signals, max = 120) {
  const lines = log.split("\n");
  if (lines.length <= max) return log;
  const keep = new Set();
  for (const s of signals)
    for (const e of s.examples)
      for (let i = e.line - 3; i <= e.line + 1; i++) if (i >= 0 && i < lines.length) keep.add(i);
  for (let i = lines.length - 1; i >= 0 && keep.size < max; i--) keep.add(i);
  return [...keep].sort((a, b) => a - b).slice(0, max).map((i) => lines[i]).join("\n");
}

const squash = (s) => String(s).replace(/\s+/g, " ").trim().toLowerCase();

/**
 * The model must quote the log. Any quote that is not really in the log is
 * removed, and a cause left with no evidence is reported as unsupported.
 */
export function checkEvidence(result, log) {
  const haystack = squash(log);
  const supported = [];
  const unsupported = [];
  for (const c of Array.isArray(result?.causes) ? result.causes : []) {
    const evidence = (Array.isArray(c.evidence) ? c.evidence : []).filter(
      (q) => squash(q).length >= 8 && haystack.includes(squash(q)),
    );
    if (evidence.length) supported.push({ ...c, evidence });
    else unsupported.push(String(c.cause));
  }
  const rank = { high: 0, medium: 1, low: 2 };
  supported.sort((a, b) => (rank[a.confidence] ?? 3) - (rank[b.confidence] ?? 3));
  // The summary was written before the check, so drop it if any cause failed.
  return { summary: unsupported.length ? "" : String(result?.summary ?? ""), causes: supported, unsupported };
}
