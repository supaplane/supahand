// Match complete phrases. Never turn unrecognised dictation into an action.
const aliases = {
  light: /^(?:switch to |use |enable )?light (?:mode|theme)$/,
  dark: /^(?:switch to |use |enable )?dark (?:mode|theme)$/,
  fold: /^(?:minimi[sz]e|fold|hide)(?: guide| supahand| the bar)?$/,
  options: /^(?:open |show )?(?:options|settings|menu)$/,
  voice: /^(?:open |show )?(?:voice|microphone|mic)(?: settings| setup)?$/,
  help: /^(?:help|commands|show commands|what can you do)$/,
  mute: /^(?:mute|disable|turn off)(?: the)? (?:clap|sound|clap sound)$/,
  unmute: /^(?:unmute|enable|turn on)(?: the)? (?:clap|sound|clap sound)$/,
} as const;
export function parseCommand(raw: string) {
  const input = raw
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ")
    .replace(/^please /, "");
  for (const [name, pattern] of Object.entries(aliases)) {
    if (pattern.test(input)) return { kind: name as keyof typeof aliases };
  }
  if (input === "practice")
    return { kind: "ink" as const, text: "Circle Save" };
  if (/^(clear|undo)( ink)?$/.test(input))
    return { kind: "ink" as const, text: input.split(" ")[0] };
  const match =
    /^(circle|box|highlight|label|arrow|step|path|show) (?:the )?(save|search)(?: button)?$/.exec(
      input,
    );
  return match
    ? { kind: "ink" as const, text: match[1] + " " + match[2] }
    : null;
}
