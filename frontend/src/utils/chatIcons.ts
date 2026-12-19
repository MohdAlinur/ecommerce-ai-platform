export type ChatIconName =
  | 'globe'
  | 'check'
  | 'x'
  | 'alert'
  | 'package'
  | 'truck'
  | 'card'
  | 'phone'
  | 'smartphone'
  | 'laptop'
  | 'headphones'
  | 'star'
  | 'flame'
  | 'lightbulb'
  | 'search'
  | 'shield'
  | 'thumbs-up'
  | 'bot'
  | 'cart'
  | 'tag'
  | 'zap'
  | 'battery'
  | 'camera'
  | 'monitor'
  | 'lock'
  | 'award';

export type ChatTokenPart =
  | { type: 'text'; value: string }
  | { type: 'icon'; name: ChatIconName };

const KNOWN_ICON_NAMES = new Set<ChatIconName>([
  'globe',
  'check',
  'x',
  'alert',
  'package',
  'truck',
  'card',
  'phone',
  'smartphone',
  'laptop',
  'headphones',
  'star',
  'flame',
  'lightbulb',
  'search',
  'shield',
  'thumbs-up',
  'bot',
  'cart',
  'tag',
  'zap',
  'battery',
  'camera',
  'monitor',
  'lock',
  'award',
]);

const EMOJI_TO_ICON: Record<string, ChatIconName> = {
  '🌐': 'globe',
  '🌍': 'globe',
  '🌎': 'globe',
  '🌏': 'globe',
  '✅': 'check',
  '✔': 'check',
  '✔️': 'check',
  '☑': 'check',
  '☑️': 'check',
  '❌': 'x',
  '✖': 'x',
  '✖️': 'x',
  '⚠️': 'alert',
  '⚠': 'alert',
  '📦': 'package',
  '🚚': 'truck',
  '💳': 'card',
  '📞': 'phone',
  '☎️': 'phone',
  '☎': 'phone',
  '📱': 'smartphone',
  '💻': 'laptop',
  '🎧': 'headphones',
  '⭐': 'star',
  '🌟': 'star',
  '🔥': 'flame',
  '💡': 'lightbulb',
  '🔍': 'search',
  '🔎': 'search',
  '🛡️': 'shield',
  '🛡': 'shield',
  '👍': 'thumbs-up',
  '🤖': 'bot',
  '🛒': 'cart',
  '🛍️': 'cart',
  '🛍': 'cart',
  '🏷️': 'tag',
  '🏷': 'tag',
  '⚡': 'zap',
  '🔋': 'battery',
  '📷': 'camera',
  '📸': 'camera',
  '🖥️': 'monitor',
  '🖥': 'monitor',
  '🔒': 'lock',
  '🏆': 'award',
  '✨': 'award',
  '🎉': 'award',
};

// Matches [icon:name] markers OR Unicode Extended_Pictographic sequences with optional skin-tone modifiers/ZWJ
const TOKEN_REGEX =
  /(\[icon:([a-z-]+)\]|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*)/gu;

const PRESERVED_TEXT_SYMBOLS = new Set(['©', '®', '™']);

function pushText(out: ChatTokenPart[], text: string) {
  if (!text) return;
  const prev = out[out.length - 1];
  if (prev && prev.type === 'text') {
    prev.value += text;
  } else {
    out.push({ type: 'text', value: text });
  }
}

export function tokenizeChatIcons(input: string): ChatTokenPart[] {
  const source = String(input || '');
  if (!source) return [];

  const parts: ChatTokenPart[] = [];
  let lastIndex = 0;

  for (const match of source.matchAll(TOKEN_REGEX)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      pushText(parts, source.slice(lastIndex, idx));
    }

    const full = match[0];
    const markerName = match[2] as ChatIconName | undefined;

    if (markerName) {
      if (KNOWN_ICON_NAMES.has(markerName)) {
        parts.push({ type: 'icon', name: markerName });
      }
    } else {
      if (PRESERVED_TEXT_SYMBOLS.has(full)) {
        pushText(parts, full);
      } else {
        const normalized = full.replace(/\uFE0F/g, '').replace(/\p{Emoji_Modifier}/gu, '');
        const mapped = EMOJI_TO_ICON[full] || EMOJI_TO_ICON[normalized];
        if (mapped) {
          parts.push({ type: 'icon', name: mapped });
        }
        // Unmapped pictographs are intentionally stripped so raw emojis never appear in chat UI.
      }
    }

    lastIndex = idx + full.length;
  }

  if (lastIndex < source.length) {
    pushText(parts, source.slice(lastIndex));
  }

  return parts;
}
