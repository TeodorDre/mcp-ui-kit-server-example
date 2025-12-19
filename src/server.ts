/**
 * MCP Vue UI Kit Server
 *
 * MCP сервер для предоставления документации Vue UI компонентов.
 * Позволяет AI-агентам получать информацию о компонентах, их props, events, slots.
 *
 * GitHub: https://github.com/your-username/mcp-vue-ui-kit
 * License: MIT
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as url from 'node:url';

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type TextContent,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';

// ============================================================================
// Конфигурация
// ============================================================================

const __filename = url.fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Путь к данным (можно переопределить через env)
const DATA_DIR = process.env.UIKIT_DATA_DIR || path.resolve(__dirname, '..', 'data');

// ============================================================================
// Типы
// ============================================================================

interface ComponentIndexEntry {
  name: string;
  package: string;
  category: string;
  isIcon: boolean;
  description: string;
  propsCount: number;
  eventsCount: number;
  slotsCount: number;
}

interface ComponentIndex {
  generatedAt: string;
  packages: {
    name: string;
    alias: string;
    componentsCount: number;
    iconsCount: number;
  }[];
  components: ComponentIndexEntry[];
}

interface PropDescriptor {
  name: string;
  type?: { name: string };
  description?: string;
  required?: boolean;
  defaultValue?: { value: string };
  values?: string[];
}

interface EventDescriptor {
  name: string;
  description?: string;
  type?: { names: string[] };
}

interface SlotDescriptor {
  name: string;
  description?: string;
  bindings?: { name: string; description?: string }[];
}

interface ComponentDoc {
  displayName?: string;
  exportName?: string;
  description?: string;
  package: string;
  packageAlias: string;
  relativePath: string;
  absolutePath: string;
  category: string;
  isIcon: boolean;
  generatedAt: string;
  props?: PropDescriptor[];
  events?: EventDescriptor[];
  slots?: SlotDescriptor[];
  methods?: { name: string; description?: string }[];
  expose?: { name: string; description?: string }[];
}

// ============================================================================
// Кэш данных
// ============================================================================

let indexCache: ComponentIndex | null = null;
const componentCache: Map<string, ComponentDoc> = new Map();

function loadIndex(): ComponentIndex {
  if (indexCache) return indexCache;

  const indexPath = path.join(DATA_DIR, 'index.json');

  if (!fs.existsSync(indexPath)) {
    throw new Error(`Индекс не найден: ${indexPath}\n` + "Запустите 'npm run generate' для генерации документации.");
  }

  const content = fs.readFileSync(indexPath, 'utf-8');
  indexCache = JSON.parse(content) as ComponentIndex;
  return indexCache;
}

function loadComponent(packageName: string, componentName: string): ComponentDoc | null {
  const cacheKey = `${packageName}/${componentName}`;

  if (componentCache.has(cacheKey)) {
    return componentCache.get(cacheKey)!;
  }

  const filePath = path.join(DATA_DIR, packageName, `${componentName}.json`);

  if (!fs.existsSync(filePath)) {
    return null;
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const doc = JSON.parse(content) as ComponentDoc;
  componentCache.set(cacheKey, doc);
  return doc;
}

function findComponentByName(name: string): { package: string; component: ComponentIndexEntry } | null {
  const index = loadIndex();
  const lowerName = name.toLowerCase();

  for (const comp of index.components) {
    if (comp.name.toLowerCase() === lowerName) {
      return { package: comp.package, component: comp };
    }
  }

  return null;
}

// ============================================================================
// Форматирование вывода
// ============================================================================

function formatProps(props: PropDescriptor[] | undefined): string {
  if (!props || props.length === 0) return '  Нет props';

  return props
    .map((p) => {
      const req = p.required ? '*' : '';
      const type = p.type?.name || 'any';
      const defaultVal = p.defaultValue ? ` = ${p.defaultValue.value}` : '';
      const desc = p.description ? `\n      ${p.description}` : '';
      return `  ${req}${p.name}: ${type}${defaultVal}${desc}`;
    })
    .join('\n');
}

function formatEvents(events: EventDescriptor[] | undefined): string {
  if (!events || events.length === 0) return '  Нет events';

  return events
    .map((e) => {
      const type = e.type?.names?.join(' | ') || '';
      const typeStr = type ? `: ${type}` : '';
      const desc = e.description ? `\n      ${e.description}` : '';
      return `  @${e.name}${typeStr}${desc}`;
    })
    .join('\n');
}

function formatSlots(slots: SlotDescriptor[] | undefined): string {
  if (!slots || slots.length === 0) return '  Нет slots';

  return slots
    .map((s) => {
      const bindings = s.bindings?.map((b) => `${b.name}${b.description ? `: ${b.description}` : ''}`).join(', ') || '';
      const bindingsStr = bindings ? ` (${bindings})` : '';
      const desc = s.description ? `\n      ${s.description}` : '';
      return `  #${s.name}${bindingsStr}${desc}`;
    })
    .join('\n');
}

function formatComponentDoc(doc: ComponentDoc): string {
  const name = doc.displayName || doc.exportName || 'Unknown';
  const lines: string[] = [];

  lines.push(`## 📦 ${name}`);
  lines.push('');

  if (doc.description) {
    lines.push(doc.description);
    lines.push('');
  }

  lines.push(`**Пакет:** ${doc.packageAlias}`);
  lines.push(`**Путь:** ${doc.relativePath}`);
  lines.push(`**Категория:** ${doc.category}`);
  lines.push('');

  lines.push('### 📥 Props');
  lines.push('```');
  lines.push(formatProps(doc.props));
  lines.push('```');
  lines.push('');

  lines.push('### 📤 Events');
  lines.push('```');
  lines.push(formatEvents(doc.events));
  lines.push('```');
  lines.push('');

  lines.push('### 🎰 Slots');
  lines.push('```');
  lines.push(formatSlots(doc.slots));
  lines.push('```');

  if (doc.expose && doc.expose.length > 0) {
    lines.push('');
    lines.push('### 🔧 Expose');
    lines.push('```');
    doc.expose.forEach((e) => {
      const desc = e.description ? ` — ${e.description}` : '';
      lines.push(`  ${e.name}${desc}`);
    });
    lines.push('```');
  }

  return lines.join('\n');
}

// ============================================================================
// Tool Handlers
// ============================================================================

function handleListComponents(args: { package?: string; category?: string; include_icons?: boolean }): TextContent[] {
  const index = loadIndex();

  let components = index.components;

  if (args.package) {
    components = components.filter((c) => c.package === args.package || c.package.includes(args.package!));
  }

  if (args.category) {
    components = components.filter((c) => c.category.toLowerCase() === args.category!.toLowerCase());
  }

  if (!args.include_icons) {
    components = components.filter((c) => !c.isIcon);
  }

  const byCategory: Record<string, ComponentIndexEntry[]> = {};

  for (const comp of components) {
    const key = `${comp.package}/${comp.category}`;
    if (!byCategory[key]) byCategory[key] = [];
    byCategory[key].push(comp);
  }

  const lines: string[] = [];
  lines.push(`📋 **Компоненты UI Kit** (${components.length})`);
  lines.push('');

  for (const [key, comps] of Object.entries(byCategory).sort()) {
    lines.push(`### 📁 ${key}`);
    for (const comp of comps.sort((a, b) => a.name.localeCompare(b.name))) {
      const props = comp.propsCount > 0 ? `${comp.propsCount}p` : '';
      const events = comp.eventsCount > 0 ? `${comp.eventsCount}e` : '';
      const slots = comp.slotsCount > 0 ? `${comp.slotsCount}s` : '';
      const stats = [props, events, slots].filter(Boolean).join('/');
      const statsStr = stats ? ` (${stats})` : '';
      const desc = comp.description
        ? ` — ${comp.description.slice(0, 50)}${comp.description.length > 50 ? '...' : ''}`
        : '';
      lines.push(`  • **${comp.name}**${statsStr}${desc}`);
    }
    lines.push('');
  }

  return [{ type: 'text', text: lines.join('\n') }];
}

function handleGetComponent(args: { name: string }): TextContent[] {
  if (!args.name) {
    return [{ type: 'text', text: '❌ Укажите имя компонента (name)' }];
  }

  const found = findComponentByName(args.name);

  if (!found) {
    const index = loadIndex();
    const similar = index.components.filter((c) => c.name.toLowerCase().includes(args.name.toLowerCase())).slice(0, 5);

    if (similar.length > 0) {
      const suggestions = similar.map((c) => `  • ${c.name} (${c.package})`).join('\n');
      return [{ type: 'text', text: `❌ Компонент "${args.name}" не найден.\n\nПохожие:\n${suggestions}` }];
    }

    return [{ type: 'text', text: `❌ Компонент "${args.name}" не найден` }];
  }

  const doc = loadComponent(found.package, found.component.name);

  if (!doc) {
    return [{ type: 'text', text: `❌ Документация для "${args.name}" не найдена` }];
  }

  return [{ type: 'text', text: formatComponentDoc(doc) }];
}

function handleSearch(args: { query: string }): TextContent[] {
  if (!args.query) {
    return [{ type: 'text', text: '❌ Укажите поисковый запрос (query)' }];
  }

  const index = loadIndex();
  const query = args.query.toLowerCase();

  const results: ComponentIndexEntry[] = [];

  for (const comp of index.components) {
    if (comp.name.toLowerCase().includes(query)) {
      results.push(comp);
      continue;
    }
    if (comp.description.toLowerCase().includes(query)) {
      results.push(comp);
      continue;
    }
    if (comp.category.toLowerCase().includes(query)) {
      results.push(comp);
      continue;
    }
  }

  if (results.length === 0) {
    return [{ type: 'text', text: `🔍 По запросу "${args.query}" ничего не найдено` }];
  }

  const lines: string[] = [];
  lines.push(`🔍 **Результаты поиска:** "${args.query}" (${results.length})`);
  lines.push('');

  const icons = results.filter((c) => c.isIcon);
  const components = results.filter((c) => !c.isIcon);

  if (components.length > 0) {
    lines.push('### 📦 Компоненты');
    for (const comp of components.slice(0, 20)) {
      const desc = comp.description ? ` — ${comp.description.slice(0, 40)}...` : '';
      lines.push(`  • **${comp.name}** (${comp.package}/${comp.category})${desc}`);
    }
    if (components.length > 20) {
      lines.push(`  ... и ещё ${components.length - 20}`);
    }
    lines.push('');
  }

  if (icons.length > 0) {
    lines.push('### 🎨 Иконки');
    for (const icon of icons.slice(0, 10)) {
      lines.push(`  • **${icon.name}** (${icon.package})`);
    }
    if (icons.length > 10) {
      lines.push(`  ... и ещё ${icons.length - 10}`);
    }
  }

  return [{ type: 'text', text: lines.join('\n') }];
}

function handleGenerateUsage(args: { name: string; framework?: 'vue' | 'nuxt' }): TextContent[] {
  if (!args.name) {
    return [{ type: 'text', text: '❌ Укажите имя компонента (name)' }];
  }

  const found = findComponentByName(args.name);

  if (!found) {
    return [{ type: 'text', text: `❌ Компонент "${args.name}" не найден` }];
  }

  const doc = loadComponent(found.package, found.component.name);

  if (!doc) {
    return [{ type: 'text', text: `❌ Документация для "${args.name}" не найдена` }];
  }

  const name = doc.displayName || doc.exportName || 'Component';
  const packageAlias = doc.packageAlias;

  const lines: string[] = [];
  lines.push(`## 💡 Пример использования: ${name}`);
  lines.push('');

  lines.push('### Import');
  lines.push('```typescript');
  lines.push(`import ${name} from '${packageAlias}/${doc.relativePath.replace('.vue', '')}';`);
  lines.push('```');
  lines.push('');

  lines.push('### Template');
  lines.push('```vue');
  lines.push('<template>');

  let propsStr = '';
  const requiredProps = doc.props?.filter((p) => p.required) || [];

  for (const prop of requiredProps) {
    const exampleValue = generateExampleValue(prop);
    propsStr += `\n    :${prop.name}="${exampleValue}"`;
  }

  const events = doc.events?.slice(0, 2) || [];
  for (const event of events) {
    propsStr += `\n    @${event.name}="handle${capitalize(event.name)}"`;
  }

  const hasDefaultSlot = doc.slots?.some((s) => s.name === 'default');

  if (hasDefaultSlot) {
    lines.push(`  <${name}${propsStr}>`);
    lines.push('    <!-- Содержимое слота -->');
    lines.push(`  </${name}>`);
  } else {
    lines.push(`  <${name}${propsStr} />`);
  }

  lines.push('</template>');
  lines.push('```');

  return [{ type: 'text', text: lines.join('\n') }];
}

function generateExampleValue(prop: PropDescriptor): string {
  const typeName = prop.type?.name?.toLowerCase() || 'any';

  if (prop.defaultValue?.value) {
    return prop.defaultValue.value;
  }

  if (prop.values && prop.values.length > 0) {
    return `'${prop.values[0]}'`;
  }

  switch (typeName) {
    case 'string':
      return "'example'";
    case 'number':
      return '0';
    case 'boolean':
      return 'true';
    case 'array':
      return '[]';
    case 'object':
      return '{}';
    default:
      return 'undefined';
  }
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function handleStats(): TextContent[] {
  const index = loadIndex();

  const lines: string[] = [];
  lines.push('📊 **Статистика UI Kit**');
  lines.push('');
  lines.push(`Сгенерировано: ${index.generatedAt}`);
  lines.push('');

  lines.push('### Пакеты');
  for (const pkg of index.packages) {
    lines.push(`  • **${pkg.alias}** — ${pkg.componentsCount} компонентов, ${pkg.iconsCount} иконок`);
  }
  lines.push('');

  const totalComponents = index.components.filter((c) => !c.isIcon).length;
  const totalIcons = index.components.filter((c) => c.isIcon).length;

  lines.push('### Итого');
  lines.push(`  • Компонентов: ${totalComponents}`);
  lines.push(`  • Иконок: ${totalIcons}`);
  lines.push(`  • Всего: ${index.components.length}`);

  return [{ type: 'text', text: lines.join('\n') }];
}

// ============================================================================
// MCP Server Setup
// ============================================================================

const server = new Server({ name: 'mcp-vue-ui-kit', version: '1.0.0' }, { capabilities: { tools: {} } });

const tools: Tool[] = [
  {
    name: 'uikit_list_components',
    description: 'Получить список UI компонентов с фильтрацией по пакету и категории',
    inputSchema: {
      type: 'object',
      properties: {
        package: { type: 'string', description: 'Фильтр по пакету' },
        category: {
          type: 'string',
          description: 'Фильтр по категории (form, element, overlay, и т.д.)',
        },
        include_icons: {
          type: 'boolean',
          description: 'Включить иконки в список',
          default: false,
        },
      },
      required: [],
    },
  },
  {
    name: 'uikit_get_component',
    description: 'Получить детальную информацию о компоненте (props, events, slots)',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Имя компонента (например: AppButton)' },
      },
      required: ['name'],
    },
  },
  {
    name: 'uikit_search',
    description: 'Поиск компонентов по имени, описанию или категории',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Поисковый запрос' },
      },
      required: ['query'],
    },
  },
  {
    name: 'uikit_generate_usage',
    description: 'Сгенерировать пример использования компонента',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Имя компонента' },
        framework: {
          type: 'string',
          enum: ['vue', 'nuxt'],
          description: 'Целевой фреймворк',
          default: 'vue',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'uikit_stats',
    description: 'Получить статистику документации UI Kit',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
];

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    let result: TextContent[];

    switch (name) {
      case 'uikit_list_components':
        result = handleListComponents(args as any);
        break;
      case 'uikit_get_component':
        result = handleGetComponent(args as any);
        break;
      case 'uikit_search':
        result = handleSearch(args as any);
        break;
      case 'uikit_generate_usage':
        result = handleGenerateUsage(args as any);
        break;
      case 'uikit_stats':
        result = handleStats();
        break;
      default:
        result = [{ type: 'text', text: `❌ Неизвестный инструмент: ${name}` }];
    }

    return { content: result };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { content: [{ type: 'text', text: `❌ Ошибка: ${errorMessage}` }] };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('🚀 MCP Vue UI Kit Server запущен');
}

main().catch((error) => {
  console.error('💥 Ошибка запуска сервера:', error);
  process.exit(1);
});
